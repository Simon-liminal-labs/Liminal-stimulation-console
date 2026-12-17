'use strict';
// Public presentation-only simulator. No transport or hardware access.
function runBrowserBasic(){
  if(running){finishBrowserBasic('Sonication stopped');return;}
  if(basicIssue())return;
  activeSettings=basicSettings();
  activeCalc={...acousticCalculation(activeSettings),demoRise:demoTemperature(activeSettings)};
  timelineRun=null;
  resetMonitor();
  running=true;
  basicElapsed=0;
  basicStartedAt=performance.now();
  record('Start simulated single sonication');
  render();
  $('.basic-run')?.focus();
  timer=setInterval(()=>{
    if(basicElapsedSeconds(activeSettings.sd)>=activeSettings.sd){finishBrowserBasic('Sonication completed');return;}
    updateBasicClock(activeSettings.sd);
    drawSonication();
  },50);
}

function finishBrowserBasic(status){
  stopUiRun();
  if(status==='Sonication completed')basicElapsed=activeSettings.sd;
  basicRunState=status;
  record(status);
  render();
  $('.basic-run')?.focus();
}


function demoPlaybackRate(stim){return stim>0?Math.min(1,stim/5):1;}

function protocolTickMinutes(){
  const {plan,total,playbackRate}=timelineRun;
  const position=(elapsed+1e-8)%plan.cycle;
  const phaseEnd=phase===0?plan.baseline:phase===1?plan.baseline+plan.stim:plan.cycle;
  const nextBoundary=phaseEnd-position+1e-8;
  // Give each sonication several visible steps on the accelerated demo clock.
  const sonication=activeSettings.sd, interval=activeSettings.isi;
  const inTrain=phase===1&&sonication>0;
  let trainSlice=Infinity;
  if(inTrain){
    const seconds=((position-plan.baseline)*60+1e-7)%(sonication+interval);
    trainSlice=seconds<sonication?Math.min(sonication/10,sonication-seconds+1e-7)/60:
      Math.min(sonication/10,sonication+interval-seconds+1e-7)/60;
  }
  return Math.min(.1*playbackRate,trainSlice,nextBoundary,total-elapsed);
}
function startBrowserProtocol(){if(warning||running||!checkEvkDepth())return;const plan=timelinePlan();const total=plan.total;if(total<=0){toast('Set a positive protocol duration.');return;}running=true;paused=false;elapsed=0;phase=plan.baseline>0?0:plan.stim>0?1:2;activeSettings=structuredClone(data);activeCalc={...calcCurrent(),demoRise:currentTemperature()};resetMonitor(plan.stim);timelineRun={plan,total,elapsed:0,status:'Running',playbackRate:demoPlaybackRate(plan.stim)};record('Start demo protocol');render();timer=setInterval(()=>{if(paused)return;const dt=protocolTickMinutes();advanceMonitor(dt);elapsed+=dt;const cycle=plan.baseline+plan.stim+plan.post;if(elapsed>=total-1e-8){stopUiRun();record('Demo protocol complete');render();toast('Demo protocol completed.');return;}const pos=(elapsed+1e-8)%cycle,next=pos<plan.baseline?0:pos<plan.baseline+plan.stim?1:2;if(next!==phase){phase=next;render();}else {drawMonitoring();drawTimeline();}updateFooter();},100);}
