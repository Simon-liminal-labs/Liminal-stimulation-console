'use strict';
// Glue for the existing UI. Backend state is authoritative in local mode.
// Never use this mock integration to communicate with a physical device.
const localDevice=selectLocalAdapter();
let localReady=false,localError='',localBusy=false,localRunId=null,localSnapshot=null,localPollTimer=null,localPollEpoch=0;
let estimateKey='',estimatePending='',estimateCache=null,estimateTimer=null,estimateGeneration=0;
function localBlocked(){return !!localDevice&&(!localReady||localBusy||!!localError);}
function localModel(d,uiMode){
  const fallback=acousticCalculation(d,uiMode==='advanced'&&d.control==='Voltage');
  if(!localDevice||!localReady)return fallback;
  const request=makeRunRequest(d,uiMode),key=JSON.stringify(request);
  if(estimateKey===key&&estimateCache)return estimateCache;
  if(estimatePending!==key){
    estimatePending=key;
    const generation=++estimateGeneration;
    clearTimeout(estimateTimer);
    estimateTimer=setTimeout(async()=>{
      try{
        const result=await localDevice.estimate(request);
        if(generation!==estimateGeneration)return;
        estimateKey=key;estimateCache=legacyEstimate(result);
        if(mode!=='login'&&!running){refreshCalculations();drawMonitoring();}
      }catch(err){
        if(generation!==estimateGeneration)return;
        // Invalid preview inputs are not a device fault. Keep the illustrative
        // browser preview and let the validated start request report the error.
        estimateKey='';estimateCache=null;
      }
    },120);
  }
  return {...fallback,source:'browser_preview'};
}
function localStopPolling(){clearInterval(localPollTimer);localPollTimer=null;localPollEpoch++;}
function localFail(err){
  localStopPolling();localError=String(err?.message||err);localReady=false;
  // A communication failure does not prove a stop. Do not start another run.
  toast('Local mock state unavailable: '+localError);if(mode!=='login')render();else updateFooter();
}
async function initializeLocal(){
  if(!localDevice)return;
  try{
    await localDevice.connect();
    const snapshot=await localDevice.snapshot();
    localSnapshot=snapshot;localReady=true;localError='';
    warning=snapshot.status.faults.length>0;
    if(['running','paused'].includes(snapshot.status.state)){
      localRunId=snapshot.status.run_id;localError='An existing mock run is active. Stop it using Check status / Reset demo before starting another run.';
    }
    if(mode!=='login')render();else updateFooter();
  }catch(err){localFail(err);}
}
function applyLocalSnapshot(snapshot,forceRender=false){
  if(snapshot.schema_version!==1||snapshot.capabilities.hardware_connected!==false||!snapshot.simulated_telemetry)throw new Error('Unexpected non-mock snapshot.');
  if(localSnapshot&&snapshot.sequence<localSnapshot.sequence)return;
  localSnapshot=snapshot;
  const st=snapshot.status,t=snapshot.simulated_telemetry;
  if(localRunId&&st.run_id!==localRunId)throw new Error('Run ID changed unexpectedly.');
  const wasRunning=running,oldPhase=phase,wasPaused=paused;
  warning=st.faults.length>0;
  if(!localRunId){if(forceRender)render();else updateFooter();return;}
  const accepted=snapshot.accepted;
  if(!accepted)throw new Error('Accepted configuration missing.');
  if(activeSettings&&snapshot.model_estimated){
    const c=accepted.configuration,p=accepted.protocol;
    Object.assign(activeSettings,{prf:c.prf_hz/1000,duty:c.duty_fraction*100,sd:p.sonication_s,isi:p.isi_s,
      baseline:p.baseline_s/60,stim:p.stimulation_s/60,post:p.recovery_s/60,reps:p.repetitions});
    activeCalc=legacyEstimate(snapshot.model_estimated);
  }
  running=['running','paused'].includes(st.state);paused=st.state==='paused';
  elapsed=t.elapsed_s/60;phase={baseline:0,stimulation:1,recovery:2}[t.phase]??-1;
  if(mode==='basic'){
    basicElapsed=t.elapsed_s;
    basicRunState=st.state==='completed'?'Sonication completed':st.state==='stopped'?'Sonication stopped':'Simulating';
  }else if(timelineRun){
    timelineRun.elapsed=elapsed;
    timelineRun.status=st.state==='completed'?'Completed':st.state==='stopped'?'Stopped':st.state==='paused'?'Paused':'Running';
    monitor.t=Math.min(monitor.total,elapsed);
    monitor.deviceSamples??=[];
    if(!monitor.deviceSamples.length||monitor.deviceSamples.at(-1)[0]!==monitor.t){monitor.deviceSamples.push([monitor.t,t.device_temperature_c]);if(monitor.deviceSamples.length>1600)monitor.deviceSamples=monitor.deviceSamples.filter((_,i,a)=>i===0||i===a.length-1||i%2===0);}
    monitor.temp=t.target_temperature_rise_c;
    if(t.target_temperature_rise_c!==null&&(!monitor.samples.length||monitor.samples.at(-1)[0]!==monitor.t)){
      monitor.samples.push([monitor.t,monitor.temp]);if(monitor.samples.length>1600)monitor.samples=monitor.samples.filter((_,i,a)=>i===0||i===a.length-1||i%2===0);
    }
  }
  if(!running)localStopPolling();
  if(forceRender||wasRunning!==running||oldPhase!==phase||wasPaused!==paused)render();
  else if(mode==='basic'){updateBasicClock(activeSettings.sd);drawSonication();$('.basic-device-reading').textContent=thermalDisplay(t.device_temperature_c,false,activeSettings.deviceUnit);$('.basic-rise-reading').textContent=t.target_temperature_rise_c===null?'—':thermalDisplay(t.target_temperature_rise_c,true,activeSettings.targetUnit);}
  else {drawMonitoring();drawTimeline();}
  updateFooter();
}
function startLocalPolling(){
  localStopPolling();
  const epoch=localPollEpoch;let fetching=false;
  localPollTimer=setInterval(async()=>{
    if(fetching||localBusy)return;fetching=true;
    try{const snapshot=await localDevice.snapshot();if(epoch===localPollEpoch)applyLocalSnapshot(snapshot);}
    catch(err){if(epoch===localPollEpoch)localFail(err);}
    finally{fetching=false;}
  },120);
}
async function startLocalRun(){
  if(localBlocked()||warning||running)return;
  localBusy=true;updateFooter();
  const settings=mode==='basic'?basicSettings():structuredClone(data);
  const requestedMode=mode;
  // Prevent editing settings while waiting for the accepted configuration.
  const fields=[...document.querySelectorAll('#controls input,#controls select,#basic-shell input,#basic-shell select')];
  for(const field of fields){field.dataset.localLock=String(field.disabled);field.disabled=true;}
  try{
    const snapshot=await localDevice.start(makeRunRequest(settings,requestedMode));
    localRunId=snapshot.status.run_id;activeSettings=structuredClone(settings);
    activeCalc=legacyEstimate(snapshot.model_estimated);localError='';
    if(requestedMode==='basic'){timelineRun=null;basicElapsed=0;resetMonitor();}
    else{const p=timelinePlan();timelineRun={plan:p,total:p.total,elapsed:0,status:'Running',playbackRate:1/60};resetMonitor(p.total);}
    record('Start Python mock run');
    localBusy=false;applyLocalSnapshot(snapshot,true);
    if(running)startLocalPolling();
  }catch(err){
    // Reconcile after failed or ambiguous acknowledgement; never auto-retry.
    localBusy=false;
    try{const snapshot=await localDevice.snapshot();localSnapshot=snapshot;
      if(['running','paused'].includes(snapshot.status.state)){localRunId=snapshot.status.run_id;localError='Start acknowledgement uncertain. Stop the existing mock run before retrying.';}
      warning=snapshot.status.faults.length>0;
    }catch{localFail(err);}
    toast(String(err.message||err));render();
  }finally{for(const field of fields){if(field.isConnected){field.disabled=field.dataset.localLock==='true';delete field.dataset.localLock;}}localBusy=false;updateFooter();}
}
async function localCommand(action){
  if(!localRunId||localBusy)return false;
  localBusy=true;updateFooter();
  try{
    const snapshot=await localDevice.command(localRunId,action);
    localReady=true;localError='';localBusy=false;
    applyLocalSnapshot(snapshot,true);record('Python mock '+action);
    if(running&&!localPollTimer)startLocalPolling();
    return true;
  }catch(err){localFail(err);return false;}
  finally{localBusy=false;updateFooter();}
}
async function requestStop(){
  if(localBusy)return false;
  if(localDevice&&(running||localError&&localRunId)){if(!await localCommand('stop'))return false;}
  else stopUiRun();
  return true;
}
async function setDemoFault(enabled){
  if(!localDevice){if(enabled)stopUiRun();warning=enabled;return true;}
  if(localBusy)return false;
  localBusy=true;updateFooter();
  try{const snapshot=await localDevice.setFault(enabled);localReady=true;localError='';localBusy=false;warning=snapshot.status.faults.length>0;
    if(localRunId&&snapshot.status.run_id===localRunId&&activeSettings)applyLocalSnapshot(snapshot,true);
    else{localSnapshot=snapshot;if(['running','paused'].includes(snapshot.status.state)){localRunId=snapshot.status.run_id;localError='Existing mock run is active. Reset demo to stop it.';}else localRunId=null;}
    return true;
  }catch(err){localFail(err);return false;}
  finally{localBusy=false;updateFooter();}
}
function runBasic(){
  if(localDevice){if(running)return localCommand('stop');if(!basicIssue())return startLocalRun();}
  else return runBrowserBasic();
}
function startProtocol(){
  if(localDevice){if(checkEvkDepth())return startLocalRun();}
  else return startBrowserProtocol();
}
async function togglePause(){
  if(!running)return;
  if(localDevice){await localCommand(paused?'resume':'pause');return;}
  paused=!paused;record(paused?'Pause':'Resume');render();
}
