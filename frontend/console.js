
'use strict';
const $=s=>document.querySelector(s), art=$('#art'), controls=$('#controls'), stage=$('#stage'), viewport=$('#viewport');
const EVK_ONE='EVK · 1 chip', EVK_FOUR='EVK · 4 chips', SINGLE_CHIP_MAX_DEPTH=15, BASIC_TISSUE='Generic soft tissue', BASIC_PRF=1;
const initial={tissue:'Skin to vagus nerve',tissueCustomized:false,motherboard:EVK_ONE,pressure:1,pressureUnit:'MPa',voltage:70,device:39,deviceUnit:'°C',target:1,targetUnit:'°C rise',prf:1,duty:20,sd:3,isi:4.5,baseline:3,stim:3,post:3,reps:3,waterSpeed:1480,waterDensity:998,waterAtt:0.0022,targetSpeed:1540,targetDensity:1050,targetAtt:.58,control:'Pressure',frequency:4,pathMM:12,apertureMM:5,absorption:.3,heatCapacity:3600,conductivity:.5,focus:0,foci:[[0,0,10],[0,0,15],[0,0,15]],sweep:[[0,1,0],[0,1,0],[5,1,5]]};
let data=structuredClone(initial), mode='login', user='', warning=false, advancedSeen=false, running=false, paused=false, elapsed=0, phase=-1, timer=null, dirty=false, toastTimer, lastEstimate=335, session='Session Demo';
const events=[];
const tissueNames=[BASIC_TISSUE,'Skin to vagus nerve','Brain','Skin to spleen','Water'];
const tissueKeys=['waterSpeed','waterDensity','waterAtt','targetSpeed','targetDensity','targetAtt','pathMM','absorption','heatCapacity','conductivity'];
let activeCalc=null,activeSettings=null;
let timelineRun=null;
let monitor={samples:[],started:false,total:0,t:0,temp:0,wavePhase:0};
function currentTemperature(){if(localDevice&&mode!=='login'){const c=calcCurrent();if(c.source==='python_model')return c.demoRise;}return demoTemperature(data,mode==='advanced'&&data.control==='Voltage');}
function resetMonitor(total=null){const started=total!==null;monitor={samples:started&&activeCalc?.demoRise!==null&&activeCalc?.demoRise!==undefined?[[0,0]]:[],started,total:started?Math.max(0,total):0,t:0,temp:0,wavePhase:0,cycle:-1};}
function advanceMonitor(dt){monitor.wavePhase=(monitor.wavePhase+dt*9)%(2*Math.PI);const p=timelineRun?.plan;if(!p||p.stim<=0)return;const end=elapsed+dt;const previous=monitor.t;monitor.t=Math.min(p.stim,end);if(monitor.t<=previous+1e-10)return;if(activeCalc?.demoRise===null||activeCalc?.demoRise===undefined)return;const ramp=3*timelineRun.playbackRate;monitor.temp=activeCalc.demoRise*Math.min(1,monitor.t/ramp);monitor.samples.push([monitor.t,monitor.temp]);if(monitor.samples.length>1600)monitor.samples=monitor.samples.filter((_,i,a)=>i===0||i===a.length-1||i%2===0);}
function sonicationPanel(a){mountSonicationPanel(div(10,a?879:789,1385,220,'sonication-panel'));}
function mountSonicationPanel(el){el.innerHTML='<header><strong>Sonication Monitoring</strong><span>'+(localDevice?'Python mock telemetry · no hardware':'Programmed acoustic output · simulation')+'</span><span class="sonication-state"></span></header><div class="sonication-body"><section class="sonication-pattern"><div class="sonication-subhead"><strong>Acoustic pressure envelope</strong><span data-son="chartWindow"></span></div><svg class="pulse-pattern" viewBox="0 0 760 125" role="img" aria-label="Individual pulse timing and sonication progress on separate time axes"></svg><div class="pulse-timing"><span>Pulse duration <b data-son="onTime"></b></span><span>Time between pulses <b data-son="offTime"></b></span><span>Period <b data-son="period"></b></span></div></section><section class="sonication-metrics"><article><div class="sonication-metric-label">Achieved pressure on anatomical target</div><div class="sonication-metric-value"><strong data-son="pressure"></strong><small>MPa</small></div><div class="sonication-metric-note" data-son="source">Model estimate · not measured</div><div class="sonication-metric-note" data-son="tissue"></div><div class="sonication-metric-note" data-son="water"></div></article><article><div class="sonication-metric-label">Duty cycle</div><div class="sonication-metric-value"><strong data-son="duty"></strong><small>%</small></div><div class="sonication-duty-track"><i></i></div><div class="sonication-metric-note" data-son="prf"></div></article></section></div>';drawSonication();}

function protocolSonicationSeconds(settings){
  if(localDevice)return running?localSnapshot?.simulated_telemetry?.sonication_elapsed_s??null:null;
  const plan=timelineRun?.plan;
  if(!running||phase!==1||!plan||settings.sd<=0)return null;
  const cycle=plan.baseline+plan.stim+plan.post;
  const seconds=Math.max(0,((elapsed+1e-8)%cycle-plan.baseline)*60);
  return seconds%(settings.sd+settings.isi);
}

function drawSonication(){
  const basic=mode==='basic';
  const root=basic?$('#basic-shell .sonication-panel'):controls.querySelector('.sonication-panel');
  if(!root)return;
  const settings=running&&activeSettings?activeSettings:basic?basicSettings():data;
  const calc=running&&activeCalc?activeCalc:calcCurrent();
  const elapsedInTrain=basic?basicElapsedSeconds(settings.sd):protocolSonicationSeconds(settings);
  const windowSeconds=Math.min(settings.sd,SONICATION_CHART_MAX_SECONDS);
  const duty=Math.max(0,Math.min(100,settings.duty));
  const periodMs=settings.prf>0?1/settings.prf:0;
  const amplitude=calc.pt===null?null:Math.max(0,calc.pt/1000);
  const active=localDevice?running&&!localError&&!!localSnapshot?.simulated_telemetry?.acoustic_output_active:running&&!paused&&elapsedInTrain!==null
    &&elapsedInTrain<settings.sd&&duty>0&&periodMs>0;
  const set=(key,value)=>{root.querySelector('[data-son="'+key+'"]').textContent=value;};
  const timeText=ms=>ms<1?Number((ms*1000).toFixed(2))+' µs':Number(ms.toFixed(3))+' ms';

  set('pressure',amplitude===null?'—':amplitude.toFixed(2));
  set('source',localDevice?(localError?'State unavailable · last estimate':calc.source==='python_model'?'Python model · not measured':'Browser preview · not measured'):'Model estimate · not measured');
  set('tissue',settings.tissue+(settings.tissueCustomized?' · modified':''));
  set('water',calc.p===null?'':'Water-equivalent requirement: '+(calc.p/1000).toFixed(2)+' MPa');
  set('duty',String(duty));
  set('prf','PRF '+settings.prf+' kHz');
  set('onTime',periodMs>0?timeText(periodMs*duty/100):'—');
  set('offTime',periodMs>0?timeText(periodMs*(1-duty/100)):'—');
  set('period',periodMs>0?timeText(periodMs):'—');
  set('chartWindow',windowSeconds<=0?'Set a sonication duration':
    'Two time scales · pulse detail and run progress');
  root.querySelector('.sonication-duty-track i').style.width=duty+'%';

  const status=root.querySelector('.sonication-state');
  status.textContent=localDevice&&localError?'State unavailable':paused?'Paused':!running?'Pattern preview':!basic&&phase===0?'Baseline':
    !basic&&phase===2?'Recovery':active?'Stimulation phase':
    elapsedInTrain!==null&&elapsedInTrain>=settings.sd?'Between sonications':'No acoustic output';
  status.dataset.state=active?'active':paused?'paused':'idle';

  const svg=root.querySelector('.pulse-pattern');
  const key=[duty,periodMs,amplitude,settings.sd].join('|');
  if(svg.dataset.patternKey!==key){
    svg.dataset.patternKey=key;
    drawSonicationTimeline(svg,settings.sd,windowSeconds,duty,periodMs,amplitude);
  }
  svg.dataset.active=String(active);
  const clip=svg.querySelector('[data-run-progress]');
  if(clip){
    const fraction=windowSeconds>0?Math.min(1,(elapsedInTrain??0)/windowSeconds):0;
    clip.setAttribute('width',(SONICATION_PLOT_WIDTH*fraction).toFixed(2));
  }
}

const SONICATION_PLOT_WIDTH=681;


function drawSonicationTimeline(svg,duration,windowSeconds,duty,periodMs,amplitude){
  svg.replaceChildren();
  const x0=57, width=SONICATION_PLOT_WIDTH, right=x0+width;
  const pulseTop=19, pulseBase=57;
  const detailMs=Math.min(duration*1000,4*periodMs);
  const text=(x,y,label,extra={})=>svgNode('text',{x,y,fill:'#625e61','font-size':11,...extra},label);
  svg.append(text(x0,12,'Pulse detail'),text(right,12,'Time within pulse train (ms)',{'text-anchor':'end'}));
  svg.append(svgNode('line',{x1:x0,x2:right,y1:pulseBase,y2:pulseBase,stroke:'#d6d6dc'}));

  if(detailMs>0){
    for(let i=0;i<=4;i++){
      const x=x0+i*width/4;
      svg.append(svgNode('line',{x1:x,x2:x,y1:pulseTop,y2:pulseBase,stroke:'#e8e8ed','stroke-width':.8}),
        text(x,73,fmt(i*detailMs/4,5),{'text-anchor':i===4?'end':i===0?'start':'middle'}));
    }
    if(duty>0&&amplitude!==0){
      const onMs=periodMs*duty/100;
      for(let index=0;index<4&&index*periodMs<detailMs;index++){
        const startMs=index*periodMs;
        const endMs=Math.min(detailMs,startMs+onMs);
        svg.append(svgNode('rect',{x:x0+width*startMs/detailMs,y:pulseTop,
          width:width*(endMs-startMs)/detailMs,height:pulseBase-pulseTop,'data-pulse':'1'}));
      }
    }
    svg.append(text(x0-8,pulseTop+7,amplitude===null?'On':fmt(amplitude,4)+' MPa',{'text-anchor':'end','font-size':10}),
      text(x0-8,pulseBase+3,amplitude===null?'Off':'0',{'text-anchor':'end','font-size':10}));
  }

  const shown=windowSeconds<duration?'First '+fmt(windowSeconds,6)+' s of '+fmt(duration,6)+' s':fmt(windowSeconds,6)+' s';
  svg.append(text(x0,92,'Sonication progress'),text(right,92,shown,{'text-anchor':'end'}),
    svgNode('rect',{x:x0,y:100,width,height:9,rx:4,fill:'#eee9eb'}),
    svgNode('rect',{x:x0,y:100,width:0,height:9,rx:4,fill:'#6a1b1a','data-run-progress':'1'}),
    text(x0,123,'0 s'),text(right,123,fmt(windowSeconds,6)+' s',{'text-anchor':'end'}));
}

function drawMonitoring(){drawSonication();drawThermal();drawTargetTrend();}
function drawTargetTrend(){const root=controls.querySelector('.thermal-panel');const svg=root?.querySelector('.target-trend svg');if(!svg)return;svg.replaceChildren();const t=thermalValues();const max=Math.max(1.2,Math.ceil(t.targetLimit*11)/10);const duration=monitor.started?monitor.total:Math.max(0,data.stim);const x=v=>35+250*v/(duration||1),y=v=>76-60*v/max;for(let i=0;i<=3;i++){const v=max*i/3;svg.append(svgNode('line',{x1:35,x2:285,y1:y(v),y2:y(v),stroke:'#e8e8ed'}),svgNode('text',{x:30,y:y(v)+3,'text-anchor':'end','font-size':9,fill:'#777780'},v.toFixed(1)));}svg.append(svgNode('line',{x1:35,x2:285,y1:y(t.targetLimit),y2:y(t.targetLimit),stroke:'#b66b29','stroke-dasharray':'4 3'}),svgNode('text',{x:284,y:Math.max(9,y(t.targetLimit)-4),'text-anchor':'end','font-size':9,fill:'#9a4a08'},'Limit '+t.targetLimit.toFixed(2)+' °C'));if(monitor.samples.length){const path=monitor.samples.map(([a,b],i)=>(i?'L':'M')+x(a).toFixed(2)+' '+y(b).toFixed(2)).join(' ');const last=monitor.samples[monitor.samples.length-1];svg.append(svgNode('path',{d:path+' L'+x(last[0])+' 76 L35 76 Z',fill:'#6a1b1a',opacity:.07}),svgNode('path',{d:path,stroke:'#6a1b1a','stroke-width':2,'stroke-linejoin':'round',fill:'none'}),svgNode('circle',{cx:x(last[0]),cy:y(last[1]),r:3,fill:'#6a1b1a',stroke:'#fff','stroke-width':1}));}svg.append(svgNode('text',{x:35,y:91,'font-size':9,fill:'#777780'},'0'),svgNode('text',{x:285,y:91,'font-size':9,fill:'#777780','text-anchor':'end'},duration+' min'));}
function thermalValues(){const deviceLimit=data.deviceUnit==='°F'?(data.device-32)/1.8:data.device;const targetLimit=data.targetUnit.startsWith('°F')?data.target/1.8:data.target;const has=monitor.started;const device=localDevice&&localRunId&&localSnapshot?.simulated_telemetry?localSnapshot.simulated_telemetry.device_temperature_c:32+2.2*Math.min(1,Math.max(0,monitor.t/Math.max(.001,Math.min(1,monitor.total/3))));const target=localDevice&&localRunId&&localSnapshot?.simulated_telemetry?localSnapshot.simulated_telemetry.target_temperature_rise_c:has?(monitor.samples.length?monitor.temp:null):currentTemperature();return {deviceLimit,targetLimit,has,device,target};}
function thermalDisplay(v,rise,unit){const isF=unit.startsWith('°F');return (isF?v*1.8+(rise?0:32):v).toFixed(rise?2:1)+' '+(isF?'°F':'°C');}
function thermalPanel(a){const el=div(10,a?1113:1023,1385,194,'thermal-panel');el.innerHTML='<header><strong>Thermal Monitoring</strong><span>Simulated readings · No hardware connected</span><span class="thermal-status"></span></header><div class="thermal-grid"><article class="thermal-device"><div class="thermal-metric"><div class="thermal-label">Device temperature <small>Sensor reading · simulated</small></div><div class="thermal-value"><strong data-v="device"></strong><span data-v="deviceLimit"></span></div><div class="thermal-track"><div data-bar="device"></div></div><div class="thermal-caption" data-v="deviceMargin"></div></div><div class="thermal-mini"><svg viewBox="0 0 300 94" role="img" aria-label="Simulated device temperature history"></svg></div></article><article class="thermal-target"><div class="thermal-metric"><div class="thermal-label">Temperature rise <small>Simulated</small></div><div class="thermal-value"><strong data-v="target"></strong><span data-v="targetLimit"></span></div><div class="thermal-track"><div data-bar="target"></div></div><div class="thermal-caption" data-v="targetMargin"></div></div><div class="target-trend"><svg viewBox="0 0 300 94" role="img" aria-label="Simulated target temperature rise history"></svg></div></article></div>';drawThermal();}
function drawThermal(){const root=controls.querySelector('.thermal-panel');if(!root)return;const t=thermalValues();const values={device:thermalDisplay(t.device,false,data.deviceUnit),deviceLimit:'Limit '+thermalDisplay(t.deviceLimit,false,data.deviceUnit),deviceMargin:thermalDisplay(Math.abs(t.deviceLimit-t.device),true,data.deviceUnit)+(t.deviceLimit>=t.device?' below limit':' above limit'),target:t.target===null?'—':thermalDisplay(t.target,true,data.targetUnit),targetLimit:'Limit '+thermalDisplay(t.targetLimit,true,data.targetUnit),targetMargin:t.target===null?'Pressure unavailable in voltage mode':thermalDisplay(Math.abs(t.targetLimit-t.target),true,data.targetUnit)+(t.targetLimit>=t.target?' below limit':' above limit')};for(const [k,v] of Object.entries(values))root.querySelector('[data-v="'+k+'"]').textContent=v;
const dm=t.deviceLimit-t.device,tm=t.target===null?Infinity:t.targetLimit-t.target,deviceSpan=Math.max(1,t.deviceLimit-28);const ratios=[(t.device-28)/deviceSpan,t.target===null?0:t.targetLimit>0?t.target/t.targetLimit:1];const margins=[dm,tm];const colors=ratios.map((v,i)=>margins[i]<=0?'#b5222a':v>=(i===1?.9:.8)?'#d97716':'#214e35');['device','target'].forEach((k,i)=>{const e=root.querySelector('[data-bar="'+k+'"]');e.style.width=Math.max(0,Math.min(100,ratios[i]*100))+'%';e.style.background=colors[i];});const exceed=dm<=0||tm<=0,near=ratios.some((v,i)=>v>=(i===1?.9:.8));const status=root.querySelector('.thermal-status');status.textContent=localDevice&&localError?'State unavailable · last values':exceed?'Demo limit reached':t.target===null?'Target estimate unavailable':near?'Approaching configured limit':'Demo below configured limits';status.dataset.state=exceed?'limit':near?'near':'ok';const margin=root.querySelector('[data-v="targetMargin"]');margin.style.color=t.target===null?'#686870':tm<=0?'#b5222a':ratios[1]>=.9?'#9a4a08':'#214e35';margin.style.fontWeight='600';
const svg=root.querySelector('svg');const ns='http://www.w3.org/2000/svg';svg.replaceChildren();function add(tag,attrs,txt){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(txt!==undefined)el.textContent=txt;svg.append(el);}const min=Math.min(30,t.deviceLimit-1),max=Math.max(40,t.deviceLimit+1);const xp=v=>34+254*v/(monitor.total||Math.max(1,data.stim));const yp=v=>72-53*(v-min)/(max-min);for(let i=0;i<3;i++){const value=min+(max-min)*i/2,y=yp(value);add('line',{x1:34,x2:288,y1:y,y2:y,stroke:'#e6e1e1'});add('text',{x:29,y:y+3,'text-anchor':'end','font-size':9,fill:'#626268'},thermalDisplay(value,false,data.deviceUnit).split(' ')[0]);}add('text',{x:34,y:9,'font-size':9,fill:'#626268'},'Device trend ('+data.deviceUnit+')');add('line',{x1:34,x2:288,y1:yp(t.deviceLimit),y2:yp(t.deviceLimit),stroke:'#B66B29','stroke-dasharray':'5 3'});add('text',{x:287,y:Math.max(9,yp(t.deviceLimit)-3),'text-anchor':'end','font-size':9,fill:'#9A4A08'},'Limit');if(t.has){const n=Math.max(1,Math.min(120,Math.ceil(monitor.t*10)));const path=localDevice?(monitor.deviceSamples||[]).map(([x,v],i)=>(i?'L':'M')+xp(x).toFixed(2)+','+yp(v).toFixed(2)).join(' '):Array.from({length:n+1},(_,i)=>{const x=monitor.t*i/n;return(i?'L':'M')+xp(x).toFixed(2)+','+yp(32+2.2*Math.min(1,x/Math.max(.001,Math.min(1,monitor.total/3)))).toFixed(2);}).join(' ');add('path',{d:path,stroke:'#6A1B1A','stroke-width':1.7,fill:'none'});}add('text',{x:34,y:89,'font-size':9,fill:'#626268'},'0');add('text',{x:288,y:89,'text-anchor':'end','font-size':9,fill:'#626268'},(t.has?monitor.total:data.stim)+' min');}
function record(action){events.push({time:new Date().toISOString(),action,mode});}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3500);}
function layoutY(y){if(mode==='login'||y<162)return y;const a=mode==='advanced';return y+(y>=(a?879:789)?90:y>=(a?567:552)?80:70);}
let controlSection='';
function place(el,x,y,w,h,cls=''){el.dataset.section=controlSection;el.dataset.originalY=y;if(mode!=='login'){x+=10;y=layoutY(y);}el.className=`placed ${cls}`;Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});controls.append(el);return el;}
function div(x,y,w,h,cls,text=''){const e=document.createElement('div');e.textContent=text;return place(e,x,y,w,h,cls);}
function btn(x,y,w,h,label,cls,action,disabled=false,title=''){const e=document.createElement('button');e.type='button';buttonContent(e,label);e.disabled=disabled;e.title=title||label;e.addEventListener('click',action);return place(e,x,y,w,h,'btn '+cls);}
function inp(x,y,w,h,key,label,opts={}){const e=document.createElement('input');e.type='number';e.step=opts.step||'any';e.setAttribute('aria-label',label);e.title=label;e.value=opts.get?opts.get():data[key];if(opts.min!==undefined)e.min=opts.min;if(opts.max!==undefined)e.max=opts.max;e.readOnly=!!opts.readOnly||running;if(opts.font)e.style.fontSize=opts.font+'px';e.addEventListener('input',()=>{if(e.value!==''&&e.validity.valid){let v=Number(e.value);if(opts.set)opts.set(v);else data[key]=v;if(tissueKeys.includes(key))data.tissueCustomized=true;dirty=true;if(key==='stim'&&!monitor.samples.length)drawMonitoring();if(['baseline','stim','post','reps'].includes(key)&&!running){timelineRun=null;drawTimeline();}if(opts.onInput)opts.onInput();refreshCalculations();drawMonitoring();updateFooter();}});e.addEventListener('change',()=>{if(e.value===''||!e.validity.valid)e.value=opts.get?opts.get():data[key];});return place(e,x,y,w,h,'field');}
function select(x,y,w,h,key,label,options,change){const e=document.createElement('select');e.setAttribute('aria-label',label);for(const v of options){const o=document.createElement('option');o.textContent=v;o.value=v;e.append(o);}e.value=data[key];e.disabled=running;e.onchange=()=>{const old=data[key];data[key]=e.value;change?.(old,e.value);dirty=true;updateFooter();};return place(e,x,y,w,h,'select');}
function seg(x,y,w,h,labels,active,click,disabled=false){const e=div(x,y,w,h,'seg');labels.forEach((s,i)=>{const b=document.createElement('button');b.textContent=s;b.className=i===active?'active':'';b.setAttribute('aria-pressed',String(i===active));b.disabled=disabled;b.onclick=()=>click(i);e.append(b);});return e;}
const compactConsole=window.matchMedia('(max-width: 980px)');
function consoleScale(){return Math.max(.15,Math.min(2.1,document.documentElement.clientWidth/1425));}
function resize(){
  const shell=$('#basic-shell'),compact=compactConsole.matches;
  if(mode==='basic'){
    shell.style.width=compact?'100%':'1425px';
    shell.style.zoom=compact?'1':String(consoleScale());
    return;
  }
  if(mode!=='login'&&compact){
    viewport.style.width=viewport.style.height='';
    stage.style.width=stage.style.height=stage.style.transform='';
    return;
  }
  const login=mode==='login',width=login?1408:1425,height=login?1056:mode==='advanced'?1410:1320;
  let scale=login?Math.max(.15,Math.min(1,document.documentElement.clientWidth/width,(window.innerHeight-35)/height)):consoleScale();
  viewport.style.width=width*scale+'px';
  viewport.style.height=height*scale+'px';
  stage.style.width=width+'px';
  stage.style.height=height+'px';
  stage.style.transform='scale('+scale+')';
}
window.addEventListener('resize',resize);
compactConsole.addEventListener('change',()=>{if(mode==='standard'||mode==='advanced')render();else if(mode==='basic')resize();});
function stopUiRun(){if(running&&mode==='basic'){basicElapsed=basicElapsedSeconds(activeSettings.sd);basicRunState='Sonication stopped';}if(running&&timelineRun){timelineRun.elapsed=Math.min(timelineRun.total,elapsed);timelineRun.status=timelineRun.elapsed>=timelineRun.total-1e-8?'Completed':'Stopped';}clearInterval(timer);timer=null;running=false;paused=false;phase=-1;elapsed=0;}
async function go(next){if(localBusy)return;if(mode!==next&&(running||localError&&localRunId)){if(!await requestStop())return;toast('Demo run stopped before switching mode.');}if(next==='advanced'&&!advancedSeen){if(!localDevice)warning=true;advancedSeen=true;}mode=next;render();}
function updateFooter(){if(localDevice&&(localError||!localReady||localBusy)){$('#state').textContent='Python mock · '+(localError?'State unavailable: '+localError:localBusy?'Waiting for acknowledgement':'Connecting');return;}const state=mode==='login'?'UI preview only':warning?'Power supply warning · PS-104':running?(mode==='basic'?'Sonication running':paused?'Protocol paused':'Protocol running'):'System ready · demo';$('#state').textContent=(localDevice?'Python mock · ':'')+(mode!=='login'&&!running&&!warning&&evkDepthError(mode==='basic'?data.foci[0][2]:selectedDepth())?'Depth exceeds the 1-chip EVK limit · select the 4-chip EVK':state)+(dirty&&mode!=='login'?' · settings changed':'');}
const uiNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs={},txt){const el=document.createElementNS(uiNS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(txt!==undefined)el.textContent=txt;return el;}
function buttonContent(e,label){const icons={'▶':'<path d="M7 4.5 18 12 7 19.5Z" fill="currentColor" stroke="none"/>','■':'<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none"/>','Ⅱ':'<path d="M9 5v14M15 5v14"/>','✓':'<path d="m5 12 4 4 10-10"/>','⟳':'<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>'};const first=label[0];if(!icons[first]){e.textContent=label;return;}e.innerHTML='<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[first]+'</svg><span></span>';e.querySelector('span').textContent=label.slice(1).trim();e.setAttribute('aria-label',label.slice(1).trim());}
function polishLogin(){const g=art.querySelector('#background');if(g){g.querySelector('rect').setAttribute('fill','#f5f5f7');g.querySelectorAll('circle').forEach(e=>e.remove());}const card=art.querySelector('#login-card rect');if(card){card.setAttribute('fill','#fff');card.setAttribute('stroke','#e7e7eb');card.setAttribute('rx','26');}const shadow=art.querySelector('#shadow feDropShadow');if(shadow){shadow.setAttribute('flood-color','#000');shadow.setAttribute('flood-opacity','.065');shadow.setAttribute('dy','10');shadow.setAttribute('stdDeviation','18');}for(const id of ['username','password']){const g=art.querySelector('#'+id);if(!g)continue;for(const e of g.querySelectorAll('rect')){if(+e.getAttribute('width')>70){e.setAttribute('fill','#f5f5f7');e.setAttribute('stroke','#e4e4e8');e.setAttribute('stroke-width','1');}}}}
function polishSvg(a){const svg=art.querySelector('svg');const bg=Array.from(svg.children).find(e=>e.tagName==='rect');if(bg){bg.setAttribute('fill','#f5f5f7');bg.setAttribute('x','-10');bg.setAttribute('width','1425');bg.setAttribute('height',a?1410:1320);}
const header=art.querySelector('#header');header.querySelectorAll('circle').forEach(e=>{if(+e.getAttribute('cy')===22)e.remove();});const logo=header.querySelector('#vector-logo');if(logo)logo.setAttribute('transform','translate(28 9) scale(0.0835)');else{const src=document.querySelector('#tpl-advanced').content.querySelector('#vector-logo');if(src){const copy=src.cloneNode(true);copy.setAttribute('transform','translate(28 9) scale(0.0835)');header.querySelector('#text4')?.remove();header.querySelector('#path4')?.remove();header.append(copy);}}
for(const e of Array.from(header.children)){const x=+e.getAttribute('x'),w=+e.getAttribute('width');if(e.tagName==='rect'&&x>=320&&x<630&&w<=310)e.remove();else if(e.tagName==='text'&&['Standard Mode','Advanced Mode'].includes(e.textContent.trim()))e.remove();else if(e.tagName==='line'&&+e.getAttribute('x1')===293){e.setAttribute('x1','216');e.setAttribute('x2','216');e.setAttribute('stroke','#e5e5e7');}else if(e.tagName==='text'&&e.textContent.includes('Stimulation Console —')){e.setAttribute('x','875');e.setAttribute('font-size','19');e.setAttribute('font-weight','600');}}
const headRect=header.querySelector('rect');headRect.setAttribute('fill','#fff');headRect.setAttribute('x','-10');headRect.setAttribute('width','1425');
const ids=['system-status','stimulation-settings','power-and-safety','focal-location','focal-control','ultrasound-parameters','ultrasound-and-materials','protocol','monitoring'];for(const id of ids){const g=art.querySelector('#'+id);if(!g)continue;const panel=g.querySelector(':scope > rect');if(panel){panel.setAttribute('rx','16');panel.setAttribute('ry','16');panel.setAttribute('stroke','#e5e5e9');panel.setAttribute('fill','#fff');const x=+panel.getAttribute('x'),w=+panel.getAttribute('width'),y=+panel.getAttribute('y'),h=+panel.getAttribute('height');if(id!=='system-status'&&id!=='monitoring'){panel.setAttribute('y',y+1);panel.setAttribute('height',h-2);if(x===10)panel.setAttribute('width',w-2);if(x===607){panel.setAttribute('x',x+2);panel.setAttribute('width',w-2);}}}for(const e of g.querySelectorAll('text')){const size=parseFloat(e.getAttribute('font-size'));if(e.getAttribute('font-weight')==='bold'){e.setAttribute('font-weight',size>=17?'600':'500');}if(size>=18&&size<=19)e.setAttribute('font-size','19');if(size<=11&&e.getAttribute('fill')?.toLowerCase()==='#222222')e.setAttribute('fill','#626268');}for(const e of g.querySelectorAll('line')){const color=e.getAttribute('stroke')?.toLowerCase();if(['#dad8db','#d6c1c1','#dbcfcf','#cfc0c0'].includes(color)){e.setAttribute('stroke','#e9e9ed');}}for(const e of g.querySelectorAll('rect')){if(e===panel)continue;const color=e.getAttribute('fill')?.toLowerCase();if(['#eadede','#f8f3f4','#f7f2f2','#fdfdfd'].includes(color)){e.setAttribute('fill','#f5f5f7');if(e.hasAttribute('stroke')&&e.getAttribute('stroke')!=='none')e.setAttribute('stroke','#ededf0');}if(['#c6c4c8','#dad8db'].includes(e.getAttribute('stroke')?.toLowerCase()))e.setAttribute('stroke','#e5e5e9');}}
const settings=art.querySelector(a?'#power-and-safety':'#stimulation-settings');for(const e of settings.querySelectorAll('rect')){const y=+e.getAttribute('y');if(y===(a?425:377)||y===(a?498:464))e.setAttribute('fill','#f5f5f7');}
const mon=art.querySelector('#monitoring');const paths=mon.querySelectorAll('path');if(paths.length===3){const defs=svg.querySelector('defs')||svg.insertBefore(svgNode('defs'),svg.firstChild);const gradient=svgNode('linearGradient',{id:'monitorFill',x1:'0%',x2:'0%',y1:'0%',y2:'100%'});gradient.append(svgNode('stop',{offset:'0%','stop-color':'#6a1b1a','stop-opacity':'.15'}),svgNode('stop',{offset:'100%','stop-color':'#6a1b1a','stop-opacity':'.015'}));defs.append(gradient);paths[1].setAttribute('fill','url(#monitorFill)');paths[0].setAttribute('stroke-width','1.75');paths[2].setAttribute('stroke-width','2.3');const anchor=Array.from(mon.children).find(e=>e.tagName==='line'&&+e.getAttribute('x1')===104);if(anchor){for(const [left,right] of [[104,658],[790,1350]])for(let i=0;i<5;i++){const y=875+i*26.25;mon.insertBefore(svgNode('line',{x1:left,x2:right,y1:y,y2:y,stroke:'#e4e4e9','stroke-width':'.7'}),anchor);}}for(const e of mon.querySelectorAll('line'))if(e.getAttribute('stroke')?.toLowerCase()==='#737176')e.setAttribute('stroke','#d1d1d7');for(const e of mon.querySelectorAll('text'))if(parseFloat(e.getAttribute('font-size'))<=12)e.setAttribute('fill','#777780');}}
function spaceSvg(a){const header=art.querySelector('#header');const bg=header.querySelector('rect');bg.setAttribute('height','64');for(const e of Array.from(header.children)){if(e===bg)continue;const tr=e.getAttribute('transform');e.setAttribute('transform','translate(0 8)'+(tr?' '+tr:''));}
const oldStatus=art.querySelector('#system-status');if(oldStatus)oldStatus.setAttribute('display','none');
for(const id of ['stimulation-settings','power-and-safety','focal-location','focal-control']){const g=art.querySelector('#'+id);if(g)g.setAttribute('transform','translate(0 70)');}
for(const id of ['ultrasound-parameters','ultrasound-and-materials','protocol']){const g=art.querySelector('#'+id);if(g)g.setAttribute('transform','translate(0 '+(a&&id==='protocol'?95:80)+')');}}
function polishControls(a){for(const el of controls.querySelectorAll('.label-overlay,.note')){if(['#eadede','rgb(234, 222, 222)'].includes(el.style.background)||el.style.backgroundColor==='rgb(234, 222, 222)')el.style.background='#f5f5f7';}
const fields=[...controls.querySelectorAll('input.field,select.select')].filter(e=>!e.classList.contains('session-select'));for(const e of fields){const name=e.getAttribute('aria-label')||'';const origY=Number(e.dataset.originalY);let unit='',end=0;
if(/^[XYZ] position \(mm\)$/.test(name)){unit='mm';end=955;}
else if(/^(Baseline time|Stimulation time|Post-stimulation time) \(min\)$/.test(name)){unit='min';end=955;}
else if(name==='Pulse repetition frequency (kHz)'){unit='kHz';end=315;}
else if(name==='Duty cycle (%)'){unit='%';end=315;}
else if(/^(Sonication duration|Inter-stimulus interval) \(s\)$/.test(name)){unit='s';end=315;}
const x=parseFloat(e.style.left),y=parseFloat(e.style.top),w=parseFloat(e.style.width),oldH=parseFloat(e.style.height);const material=a&&origY>=734&&origY<=829&&x>=460&&x<=480;
const cover=document.createElement('div');cover.className='placed input-underlay';const outerW=unit?end+10-x:w;Object.assign(cover.style,{left:(x-1)+'px',top:(y-1)+'px',width:(outerW+2)+'px',height:(oldH+2)+'px',background:material?'#f5f5f7':'#fff'});controls.prepend(cover);
const compact=/^(Pulse repetition frequency|Duty cycle|Sonication duration|Inter-stimulus interval)/.test(name);const h=material?16:Math.min(oldH,compact&&!a?25:26);const top=y+(oldH-h)/2;
if(unit){const wrap=document.createElement('div');wrap.className='placed value-unit'+(e.readOnly?' read-only':'');wrap.dataset.section=e.dataset.section;Object.assign(wrap.style,{left:x+'px',top:top+'px',width:outerW+'px',height:h+'px'});const u=document.createElement('span');u.className='unit-suffix';u.textContent=unit;controls.insertBefore(wrap,e);e.classList.remove('placed','integrated');e.classList.add('unit-input');e.style.left='';e.style.top='';e.style.width='';e.style.height='';wrap.append(e,u);}
else {e.style.top=top+'px';e.style.height=h+'px';e.classList.toggle('compact-field',material);}
}
}


/* Basic Mode shares the selected EVK and core settings with the console. */
function selectedDepth(){
  return data.focus===3?Math.max(data.sweep[2][0],data.sweep[2][2]):data.foci[data.focus][2];
}

function evkDepthError(depth){
  return data.motherboard===EVK_ONE&&depth>SINGLE_CHIP_MAX_DEPTH
    ? 'The 1-chip EVK supports target depths up to 15 mm. Select the 4-chip EVK to continue.'
    : '';
}

function checkEvkDepth(){
  const issue=evkDepthError(selectedDepth());
  if(issue)toast(issue);
  return !issue;
}

function bindBoardSelector(select, onChange){
  for(const name of [EVK_ONE,EVK_FOUR])select.add(new Option(name,name));
  select.value=data.motherboard;
  select.disabled=running;
  select.onchange=()=>{
    data.motherboard=select.value;
    dirty=true;
    record('EVK selected: '+data.motherboard);
    onChange();
  };
}

function basicSettings(){
  const depth=data.foci[0][2];
  return {
    ...data,...tissuePreset(BASIC_TISSUE,data),tissue:BASIC_TISSUE,tissueCustomized:false,
    focus:0,foci:[[0,0,depth]],control:'Pressure',prf:BASIC_PRF,
    isi:0,baseline:0,stim:data.sd/60,post:0,reps:1
  };
}

const SONICATION_CHART_MAX_SECONDS=10;
let basicStartedAt=0,basicElapsed=0,basicRunState='Ready to simulate';

function basicElapsedSeconds(duration){
  return Math.min(duration,localDevice?basicElapsed:running?(performance.now()-basicStartedAt)/1000:basicElapsed);
}

function sharedConsoleHeader(){
  const header=document.createElement('header');
  header.className='console-header';
  const brand=svgNode('svg',{viewBox:'0 0 202 45',role:'img','aria-label':'Liminal Labs',class:'console-brand'});
  const logo=document.querySelector('#tpl-advanced').content.querySelector('#vector-logo')?.cloneNode(true);
  if(logo){logo.removeAttribute('id');logo.setAttribute('transform','translate(0 1) scale(.0835)');brand.append(logo);}
  const nav=document.createElement('nav');nav.className='console-nav';nav.setAttribute('aria-label','Console mode');
  for(const name of ['basic','standard','advanced']){
    const b=document.createElement('button');b.type='button';b.textContent=name[0].toUpperCase()+name.slice(1);b.dataset.mode=name;b.classList.toggle('active',mode===name);b.setAttribute('aria-pressed',String(mode===name));if(mode===name)b.setAttribute('aria-current','page');b.onclick=()=>go(name);nav.append(b);
  }
  const title=document.createElement('h1');title.textContent=localDevice?'Stimulation Console · Local mock':'Stimulation Console';
  header.append(brand,nav,title,sessionMenu());return header;
}
function renderBasic(){
  const shell=$('#basic-shell');
  shell.innerHTML=`
    <div class="basic-grid">
      <section class="basic-board" aria-label="Hardware selection">
        <strong class="basic-system"></strong>
        <label for="basic-evk">Hardware platform</label>
        <select id="basic-evk" aria-describedby="basic-board-note"></select>
        <small id="basic-board-note"></small>
      </section>
      <section class="basic-card">
        <h2>Stimulation Settings</h2>
        <div class="basic-fields">
          <label for="basic-depth">Target depth</label>
          <div class="basic-field"><input id="basic-depth" type="number" min="0" step="any" required aria-describedby="basic-error"><span>mm</span></div>
          <label for="basic-pressure">Pressure on anatomical target</label>
          <div class="basic-field"><input id="basic-pressure" type="number" min="0" step="any" required><span>MPa</span></div>
          <label for="basic-duty">Duty cycle</label>
          <div class="basic-field"><input id="basic-duty" type="number" min="0" max="100" step="any" required><span>%</span></div>
          <label for="basic-duration">Sonication duration</label>
          <div class="basic-field"><input id="basic-duration" type="number" min="0" step="any" required><span>s</span></div>
        </div>
        <p class="basic-meta">Single focus · Material: Generic soft tissue</p>
        <p id="basic-error" class="basic-error" role="status"></p>
        <button type="button" class="basic-run"></button>
        <div class="basic-progress">
          <label for="basic-progress"><strong>Sonication progress</strong><span class="basic-progress-label"></span></label>
          <progress id="basic-progress" max="1" value="0"></progress>
        </div>
        <output class="basic-run-state" role="status"></output>
      </section>
      <section class="basic-card basic-focus">
        <h2>Focus Preview</h2>
        <svg viewBox="0 0 600 245" role="img" aria-label="Target position in the X–Z plane"></svg>
        <small class="basic-focus-label"></small>
      </section>
      <div class="basic-monitoring">
        <section class="sonication-panel" aria-label="Sonication Monitoring"></section>
        <section class="basic-card">
          <h2>Thermal Monitoring</h2>
          <div class="basic-thermal">
            <div><small>Device temperature · simulated</small><strong class="basic-reading basic-device-reading"></strong><small class="basic-device-limit"></small></div>
            <div><small>Target temperature rise · simulated</small><strong class="basic-reading basic-rise-reading"></strong><small class="basic-rise-limit"></small></div>
          </div>
        </section>
      </div>
    </div>`;
  shell.prepend(sharedConsoleHeader());
  bindBoardSelector($('#basic-evk'),()=>{
    basicElapsed=0;
    basicRunState='Ready to simulate';
    drawBasic();
    updateFooter();
  });
  const fields=[
    ['#basic-depth',data.foci[0][2],value=>{data.foci[0][2]=value;}],
    ['#basic-pressure',data.pressureUnit==='MPa'?data.pressure:data.pressure/1000,value=>{data.pressure=data.pressureUnit==='MPa'?value:value*1000;}],
    ['#basic-duty',data.duty,value=>{data.duty=value;}],
    ['#basic-duration',data.sd,value=>{data.sd=value;}]
  ];
  for(const [selector,start,save] of fields){
    const field=$(selector);
    field.value=start;
    field.readOnly=running;
    field.oninput=()=>{
      if(field.validity.valid&&Number.isFinite(field.valueAsNumber)){
        save(field.valueAsNumber);
        dirty=true;
      }
      basicElapsed=0;
      basicRunState='Ready to simulate';
      drawBasic();
      updateFooter();
    };
  }
  shell.querySelector('.basic-run').onclick=runBasic;
  mountSonicationPanel(shell.querySelector('.sonication-panel'));
  drawBasic();
}

function basicIssue(){
  const depth=$('#basic-depth');
  const limits=evkDepthError(depth.valueAsNumber);
  if(limits)return limits;
  if(!depth.validity.valid||depth.valueAsNumber<=0)return 'Enter a target depth greater than 0 mm.';
  if(!$('#basic-pressure').validity.valid||$('#basic-pressure').valueAsNumber<=0)return 'Enter a pressure greater than 0 MPa.';
  if(!$('#basic-duty').validity.valid||$('#basic-duty').valueAsNumber<=0)return 'Enter a duty cycle above 0% and up to 100%.';
  if(!$('#basic-duration').validity.valid||$('#basic-duration').valueAsNumber<=0)return 'Enter a sonication duration greater than 0 s.';
  if(localBlocked())return localError||'Waiting for local Python mock.';
  if(warning)return 'Clear the simulated power supply warning in the session menu before starting.';
  return '';
}

function drawBasic(){
  const shell=$('#basic-shell'), set=(s,v)=>{shell.querySelector(s).textContent=v;};
  const d=running&&activeSettings?activeSettings:basicSettings();
  const depth=$('#basic-depth').valueAsNumber;
  const depthIssue=evkDepthError(depth);
  const issue=basicIssue();
  set('.basic-system',localDevice&&localError?'● Mock state unavailable':warning?'● System check required':localDevice?'● Python mock ready':'● System ready');
  shell.querySelector('.basic-system').classList.toggle('warning',warning);
  set('#basic-board-note',d.motherboard===EVK_ONE?'Maximum target depth: 15 mm':'For target depths beyond 15 mm');
  set('#basic-error',issue);
  $('#basic-depth').setAttribute('aria-invalid',String(!!depthIssue||!$('#basic-depth').validity.valid||depth<=0));
  const run=shell.querySelector('.basic-run');
  run.disabled=!running&&!!issue;
  run.classList.toggle('stopping',running);
  run.textContent=running?'■ Stop':'▶ Run single sonication · '+fmt(d.sd,8)+' s';
  updateBasicClock(d.sd);
  set('.basic-focus-label',Number.isFinite(depth)&&depth>0?'X 0 · Y 0 · Z '+fmt(depth,6)+' mm':'Enter a target depth');
  drawBasicFocus(shell.querySelector('.basic-focus svg'),depth,!!depthIssue);
  drawSonication();
  const temperature=localDevice&&localRunId&&localSnapshot?.simulated_telemetry?localSnapshot.simulated_telemetry.target_temperature_rise_c:running?activeCalc.demoRise:demoTemperature(d);
  set('.basic-device-reading',thermalDisplay(localDevice&&localRunId&&localSnapshot?.simulated_telemetry?localSnapshot.simulated_telemetry.device_temperature_c:32,false,d.deviceUnit));
  set('.basic-rise-reading',temperature===null?'—':thermalDisplay(temperature,true,d.targetUnit));
  set('.basic-device-limit','Displayed limit '+d.device+' '+d.deviceUnit);
  set('.basic-rise-limit','Displayed limit '+d.target+' '+d.targetUnit);
  if(!running)set('.basic-run-state',issue?'Run unavailable':basicRunState);
}

function drawBasicFocus(svg,depth,blocked){
  svg.replaceChildren();
  const show=Number.isFinite(depth)&&depth>0;
  const step=show?Math.max(5,Math.ceil(depth/20)*5):5, max=step*4;
  const x0=57,x1=566,top=31,bottom=203,center=(x0+x1)/2;
  for(let i=0;i<=4;i++){
    const y=top+(bottom-top)*i/4,x=x0+(x1-x0)*i/4;
    svg.append(svgNode('line',{x1:x0,x2:x1,y1:y,y2:y,stroke:i===0?'#aaa0a4':'#e7e2e5'}),
      svgNode('line',{x1:x,x2:x,y1:top,y2:bottom,stroke:'#e7e2e5'}),
      svgNode('text',{x:x0-8,y:y+4,'text-anchor':'end',fill:'#625e61','font-size':11},fmt(i*step,6)));
  }
  svg.append(svgNode('text',{x:x0+7,y:21,fill:'#625e61','font-size':11},'Skin surface'),
    svgNode('text',{x:10,y:231,fill:'#625e61','font-size':11},'Depth (mm)'),
    svgNode('text',{x:center,y:231,'text-anchor':'middle',fill:'#625e61','font-size':11},'X = 0 mm'));
  if(show){
    const y=top+(bottom-top)*depth/max,color=blocked?'#9a4a17':'#6a1b1a';
    svg.append(svgNode('circle',{cx:center,cy:y,r:12,fill:blocked?'#f4e3d8':'#eadede'}),
      svgNode('circle',{cx:center,cy:y,r:4,fill:color}),
      svgNode('text',{x:center+21,y:y+4,fill:color,'font-size':12,'font-weight':600},'Target · '+fmt(depth,6)+' mm'));
  }
}

function updateBasicClock(duration){
  const done=basicElapsedSeconds(duration), fraction=duration>0?done/duration:0;
  const percent=running?Math.min(99,Math.floor(fraction*100)):Math.floor(fraction*100);
  $('#basic-progress').value=fraction;
  $('.basic-progress-label').textContent=percent+'% · '+done.toFixed(1)+' / '+fmt(duration,8)+' s';
  if(running) $('.basic-run-state').textContent='Simulating';
}

function compactCard(title){
  const card=document.createElement('section');
  card.className='basic-card';
  const heading=document.createElement('h2');
  heading.textContent=title;
  card.append(heading);
  return card;
}

function moveCompactControl(node,parent){
  for(const property of ['left','top','width','height'])node.style.removeProperty(property);
  parent.append(node);
}

function updateCompactFocus(advanced,plot,label){
  const view=controls.querySelector('.compact-focus-preview');
  if(!view||!plot)return;
  const svg=svgNode('svg',{viewBox:advanced?'1090 302 288 139':'1077 312 302 159',
    role:'img','aria-label':'Focus preview in X–Y and X–Z planes',class:'compact-focus-plot'});
  svg.append(plot.cloneNode(true));
  for(const property of ['left','top','width','height'])label.style.removeProperty(property);
  view.replaceChildren(svg,label);
}

function reflowConsole(advanced){
  const original=[...controls.children];
  const inSection=id=>original.filter(node=>node.dataset.section===id);
  const header=inSection('header').find(node=>node.classList.contains('console-header'))||sharedConsoleHeader();
  for(const property of ['left','top','width','height'])header.style.removeProperty(property);
  const content=document.createElement('div');
  content.className='compact-content';
  for(const node of inSection('system'))moveCompactControl(node,content);

  const sections=[
    ['settings',advanced?'Power and Temperature Limits':'Stimulation Settings'],
    ['focus','Focal Control'],
    ['ultrasound',advanced?'Ultrasound and Materials':'Ultrasound Parameters'],
    ['protocol','Protocol']
  ];
  for(const [id,title] of sections){
    const card=compactCard(title), fields=document.createElement('div'), switches=document.createElement('div'), actions=document.createElement('div');
    fields.className='compact-fields';
    switches.className=actions.className='compact-row';
    const nodes=inSection(id);
    for(const node of nodes.filter(node=>node.matches('.seg')))moveCompactControl(node,switches);
    if(switches.childElementCount)card.append(switches);
    for(const node of nodes.filter(node=>node.matches('input,select,.value-unit'))){
      const field=node.matches('.value-unit')?node.querySelector('input'):node;
      const label=document.createElement('label');
      label.textContent=field.getAttribute('aria-label');
      moveCompactControl(node,label);
      fields.append(label);
    }
    if(fields.childElementCount)card.append(fields);
    for(const node of nodes.filter(node=>node.matches('.tissue-library,.protocol-timeline,.status-message,.protocol-hint')))moveCompactControl(node,card);
    if(id==='focus'){
      const preview=document.createElement('div');
      preview.className='compact-focus-preview';
      card.append(preview);
    }
    for(const node of nodes.filter(node=>node.matches('.btn')))moveCompactControl(node,actions);
    if(actions.childElementCount)card.append(actions);
    content.append(card);
  }
  const monitoring=document.createElement('div');
  monitoring.className='basic-monitoring';
  for(const node of original.filter(node=>node.matches('.sonication-panel,.thermal-panel')))moveCompactControl(node,monitoring);
  content.append(monitoring);

  const plot=art.querySelector('[data-focus-plot]');
  const label=controls.querySelector('.preview-label');
  controls.replaceChildren(header,content);
  updateCompactFocus(advanced,plot,label);
}

function render(){const basic=mode==='basic';const compact=!basic&&mode!=='login'&&compactConsole.matches;viewport.classList.toggle('compact-console',compact);$('#basic-shell').hidden=!basic;viewport.hidden=basic;if(basic){art.replaceChildren();controls.replaceChildren();renderBasic();resize();updateFooter();return;}$('#basic-shell').replaceChildren();art.replaceChildren(document.querySelector('#tpl-'+mode).content.cloneNode(true));controls.replaceChildren();if(mode==='login'){polishLogin();login();}else {const a=mode==='advanced';const svg=art.querySelector('svg');const H=a?1410:1320;svg.setAttribute('viewBox','-10 0 1425 '+H);svg.setAttribute('width','1425');svg.setAttribute('height',H);art.querySelector('#monitoring').setAttribute('transform','translate(0 '+(a?354:264)+')');polishSvg(a);spaceSvg(a);art.querySelector('#header').setAttribute('display','none');art.querySelector('#monitoring').setAttribute('display','none');consoleScreen();sonicationPanel(a);thermalPanel(a);drawMonitoring();polishControls(a);if(compact)reflowConsole(a);}resize();updateFooter();}
function login(){const u=document.createElement('input'),p=document.createElement('input');u.type='text';u.placeholder='Username';u.autocomplete='off';u.setAttribute('aria-label','Username');p.type='password';p.placeholder='Password';p.autocomplete='off';p.setAttribute('aria-label','Password');place(u,486,555,539,55,'login-field');place(p,486,647,492,55,'login-field');const eye=btn(981,647,51,55,'Show','ghost',()=>{p.type=p.type==='password'?'text':'password';eye.setAttribute('aria-label',p.type==='password'?'Show password':'Hide password');});eye.setAttribute('aria-label','Show password');const sign=()=>{if(u.value==='liminal'&&p.value==='liminal'){user='liminal';p.value='';record('Demo sign in');go('basic');}else{toast('Incorrect username or password.');p.focus();p.select();}};btn(370,750,669,67,'Sign In','primary login-button',sign);[u,p].forEach(el=>el.addEventListener('keydown',e=>{if(e.key==='Enter')sign();}));}
function status(){const root=div(10,84,1385,132,'system-band');root.innerHTML='<section class="system-card overview-card"><div class="system-card-title">System Status</div><div class="system-overview"><div><div class="overall-state"></div><div class="system-sub">Automatic health check of entire system</div></div><div class="code-area"><span>Status code</span><button type="button" class="system-code"></button><small class="code-hint"></small></div></div><button type="button" class="system-check"></button></section><section class="system-card hardware-card"><div class="system-card-title">Hardware Status</div><div class="hardware-grid"><div class="hardware-item"><span class="hardware-icon power-icon"></span><div><strong>Power Supply</strong><span class="power-state"></span></div></div><div class="hardware-item"><span class="hardware-icon verified-icon"></span><div><strong>Transducer</strong><span>Verified</span></div></div></div></section><section class="system-card config-card"><div class="config-head"><div class="system-card-title">Motherboard</div><span class="board-ready"><i></i>Ready</span></div><label>Selected hardware platform<select aria-label="Select mother board"></select></label></section>';
const readyIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 12 4 4 8-8"/></svg>';const warnIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v9M12 18v.1"/></svg>';
const overall=root.querySelector('.overall-state');overall.textContent=localDevice&&localError?'Mock state unavailable':warning?'System check required':'All systems ready';overall.classList.toggle('has-warning',warning);
const power=root.querySelector('.power-icon');power.innerHTML=warning?warnIcon:readyIcon;power.classList.toggle('has-warning',warning);root.querySelector('.verified-icon').innerHTML=readyIcon;root.querySelector('.power-state').textContent=warning?'Check required':localDevice?'Simulated connection':'Connected';if(localDevice){root.querySelector('.system-sub').textContent='Python mock · no physical device';root.querySelector('.board-ready').lastChild.textContent=localError?'Unavailable':'Mock ready';}
const code=root.querySelector('.system-code');code.textContent=warning?'PS-104':'OK-000';code.classList.add(warning?'fault':'ok');if(warning)code.classList.add('fault-pulse');code.setAttribute('aria-label',(warning?'PS-104':'OK-000')+' — view status details');code.title=warning?'Click to view fault details.':'Simulated checks passed.';code.onclick=showStatusDetails;root.querySelector('.code-hint').textContent=warning?'Click for details':'';
const check=root.querySelector('.system-check');buttonContent(check,'⟳ Check status');check.onclick=async()=>{if(!await setDemoFault(false))return;record('System check: simulated pass');render();toast('All simulated system checks passed.');};
bindBoardSelector(root.querySelector('select'), updateFooter);}
function showStatusDetails(){const d=document.createElement('dialog');d.className='status-dialog';const warn=warning;d.innerHTML='<header><div><span class="dialog-kicker">SYSTEM STATUS · DEMO</span><h2>'+(warn?'Power supply check required':'System checks passed')+'</h2></div><span class="dialog-code '+(warn?'warn':'ok')+'">'+(warn?'PS-104':'OK-000')+'</span></header><dl><dt>Component</dt><dd>'+(warn?'DC power supply':'Power supply, motherboard, transducer')+'</dd><dt>Issue</dt><dd>'+(warn?'Simulated power supply check has not passed. Exact hardware fault mapping is not implemented.':'All simulated checks are ready.')+'</dd><dt>Effect</dt><dd>'+(warn?'Start Protocol is unavailable.':'Demo protocol can be started.')+'</dd><dt>Recommended action</dt><dd>'+(warn?'Check the supply and connections; select Check status to repeat the demo check. Email <a href="mailto:gandhi@liminal-labs.tech">gandhi@liminal-labs.tech</a>.':'No action required.')+'</dd></dl><footer><button class="btn neutral">Close</button></footer>';document.body.append(d);d.querySelector('button').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();}
function convertUnit(key,old,newV,isRise=false){if(old===newV)return;if(old.startsWith('°C')&&newV.startsWith('°F'))data[key]=+(data[key]*1.8+(isRise?0:32)).toFixed(2);else if(old.startsWith('°F')&&newV.startsWith('°C'))data[key]=+((data[key]-(isRise?0:32))/1.8).toFixed(2);render();}
function pressureUnit(old,newV){if(old===newV)return;data.pressure=+(old==='kPa'?data.pressure/1000:data.pressure*1000).toFixed(4);render();}
function sessionMenu(){const sess=document.createElement('select');sess.className='session-select';sess.setAttribute('aria-label','Session menu');for(const s of ['Session Demo','Simulate power supply warning','Clear demo warning','Export session','Reset demo','Sign out']){const o=document.createElement('option');o.value=s;o.textContent=s;sess.append(o);}sess.onchange=async()=>{let v=sess.value;sess.value='Session Demo';if(v==='Simulate power supply warning'){if(!await setDemoFault(true))return;record('Simulated warning');render();toast('PS-104 · simulated power supply warning.');}if(v==='Clear demo warning'){if(!await setDemoFault(false))return;render();}if(v==='Export session')exportSession();if(v==='Reset demo'){if(!await requestStop())return;if(localDevice&&!await setDemoFault(false))return;localRunId=null;data=structuredClone(initial);basicElapsed=0;basicRunState='Ready to simulate';activeCalc=null;activeSettings=null;resetMonitor();timelineRun=null;dirty=false;lastEstimate=335;warning=!localDevice&&mode==='advanced';render();toast('Demo reset.');}if(v==='Sign out'){if(!await requestStop())return;localRunId=null;user='';advancedSeen=false;warning=false;data=structuredClone(initial);basicElapsed=0;basicRunState='Ready to simulate';activeCalc=null;activeSettings=null;resetMonitor();timelineRun=null;dirty=false;lastEstimate=335;events.length=0;go('login');}};return sess;}
function consoleScreen(){const a=mode==='advanced';controlSection='header';place(sharedConsoleHeader(),-10,0,1425,64,'console-header');controlSection='system';status();
controlSection='settings';if(a){seg(303,211,266,27,['Pressure','Voltage'],data.control==='Voltage'?1:0,i=>{data.control=i?'Voltage':'Pressure';dirty=true;render();},running);inp(303,252,123,27,'pressure','Set pressure on anatomical target',{readOnly:data.control==='Voltage',get:()=>data.control==='Voltage'?'':data.pressure,min:0});select(465,252,104,27,'pressureUnit','Pressure unit',['kPa','MPa'],pressureUnit);inp(303,289,123,27,'voltage','Drive voltage',{readOnly:data.control==='Pressure',get:()=>data.control==='Pressure'?'':data.voltage,min:0});inp(303,351,123,27,'device','Device temperature limit',{min:0});select(465,351,104,27,'deviceUnit','Device temperature unit',['°C','°F'],(o,n)=>convertUnit('device',o,n));inp(303,388,123,27,'target','Target temperature rise limit',{min:0});select(465,388,104,27,'targetUnit','Target temperature rise unit',['°C rise','°F rise'],(o,n)=>convertUnit('target',o,n,true));div(49,503,360,29,'label-overlay','Temperature rise').style.cssText+=';background:#eadede;font-weight:bold;font-size:13px';}
else{inp(303,217,122,31,'pressure','Set pressure on anatomical target',{min:0});select(465,217,104,31,'pressureUnit','Pressure unit',['kPa','MPa'],pressureUnit);div(34,299,260,23,'label-overlay','Device temperature limit').style.fontSize='13px';inp(308,293,126,31,'device','Device temperature limit',{min:0});select(469,293,106,31,'deviceUnit','Device temperature unit',['°C','°F'],(o,n)=>convertUnit('device',o,n));inp(308,330,126,31,'target','Target temperature rise limit',{min:0});select(469,330,106,31,'targetUnit','Target temperature rise unit',['°C rise','°F rise'],(o,n)=>convertUnit('target',o,n,true));div(48,475,355,32,'label-overlay','Temperature rise').style.cssText+=';background:#eadede;font-weight:bold;font-size:13px';}
controlSection='focus';focusPanel(a);controlSection='ultrasound';ultrasound(a);controlSection='protocol';protocol(a);controlSection='';}
function focusPanel(a){seg(630,219,a?746:747,a?32:33,['Single Focus','Second Focus','Third Focus','Sweep'],data.focus,i=>{data.focus=i;render();},running);if(a)btn(1250,171,126,25,'Run Check','secondary',()=>{record('Transducer check');toast('Transducer R1C1 verified (simulated).');});let ys=a?[264,298,332]:[270,304,338], bh=a?27:31;
if(data.focus!==3){for(let i=0;i<3;i++){inp(778,ys[i],135,bh,null,['X','Y','Z'][i]+' position (mm)',{get:()=>data.foci[data.focus][i],set:v=>data.foci[data.focus][i]=v,onInput:()=>preview(a)});}}else{div(627,a?255:259,425,a?110:117,'panel-cover');['Start','Step','Stop'].forEach((v,i)=>div(739+96*i,a?260:264,80,20,'mini-label',v));['X','Y','Z'].forEach((v,i)=>{div(638,ys[i]+3,82,24,'mini-label',v+' (mm)');for(let j=0;j<3;j++)inp(729+j*96,ys[i]+18,85,a?22:24,null,v+' '+['start','step','stop'][j],{get:()=>data.sweep[i][j],set:n=>data.sweep[i][j]=n,onInput:()=>{preview(a);syncSweepInputs();}});});}
if(a){for(let i=0;i<3;i++)for(let j=0;j<3;j++)inp(752+i*248+j*39,518,37,25,null,['X','Y','Z'][i]+' sweep '+['start','step','stop'][j],{get:()=>data.sweep[i][j],set:v=>data.sweep[i][j]=v,onInput:()=>{preview(a);syncSweepInputs();},font:10});}
const y=a?370:382,h=a?31:34;
div(627,y-3,435,a?117:145,'panel-cover');
btn(630,y,186,h,'Save Focus','secondary',()=>{record('Saved focus '+(data.focus+1));toast('Focus settings saved in demo session.');},running);
const hint=div(630,y+h+7,410,26,'note protocol-hint','Start Protocol uses the current focus.');
hint.style.fontSize='12px';
preview(a);}
function syncSweepInputs(){for(const e of controls.querySelectorAll('input')){if(e===document.activeElement)continue;const m=(e.getAttribute('aria-label')||'').match(/^([XYZ]) (?:sweep )?(start|step|stop)$/);if(m)e.value=data.sweep['XYZ'.indexOf(m[1])][['start','step','stop'].indexOf(m[2])];}}
function preview(a){const g=art.querySelector(a?'#focal-control':'#focal-location');if(!g)return;const cx=a?1227:1223,cy=a?385:406;for(const e of g.querySelectorAll('circle'))if(+e.getAttribute('cx')===cx&&+e.getAttribute('cy')===cy)e.setAttribute('visibility','hidden');
for(const e of g.querySelectorAll('line'))if((+e.getAttribute('y1')===cy&&+e.getAttribute('y2')===cy)||(+e.getAttribute('x1')===cx&&+e.getAttribute('x2')===cx))e.setAttribute('visibility','hidden');
g.querySelector('[data-focus-plot]')?.remove();const ns='http://www.w3.org/2000/svg';const plot=document.createElementNS(ns,'g');plot.setAttribute('data-focus-plot','1');g.append(plot);
function shape(tag,attrs,t){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(t!==undefined)e.textContent=t;plot.append(e);return e;}
function label(x,y,t,extra={}){return shape('text',{x,y,fill:'#626268','font-size':10,'font-family':'Verdana',...extra},t);}
const f=data.focus===3?data.sweep.map(v=>v[0]):data.foci[data.focus];const fEnd=data.focus===3?data.sweep.map(v=>v[2]):f;const x0=a?1094:1081,top=a?308:319,w=a?132:139,h=a?130:153;const maxXY=Math.max(10,...[f[0],f[1],fEnd[0],fEnd[1]].map(Math.abs));const maxZ=Math.max(16,Math.abs(f[2]),Math.abs(fEnd[2]));const minZ=Math.min(0,f[2],fEnd[2]);
for(let k=0;k<2;k++){const x=x0+k*(w+13),left=x+13,right=x+w-7,up=top+20,bottom=top+h-17,mx=(left+right)/2,my=(up+bottom)/2;const px=v=>mx+v/maxXY*(right-left)/2;const py=v=>k===0?my-v/maxXY*(bottom-up)/2:up+(v-minZ)/(maxZ-minZ)*(bottom-up);label(x+w/2,top+7,k===0?'X–Y plane':'X–Z depth',{'text-anchor':'middle','font-weight':'bold'});shape('rect',{x:left,y:up,width:right-left,height:bottom-up,rx:3,fill:'#fff',stroke:'#e5e5e7'});for(let n=1;n<4;n++){const gx=left+n*(right-left)/4,gy=up+n*(bottom-up)/4;shape('line',{x1:gx,x2:gx,y1:up,y2:bottom,stroke:'#ebebee'});shape('line',{x1:left,x2:right,y1:gy,y2:gy,stroke:'#ebebee'});}
shape('line',{x1:mx,x2:mx,y1:up,y2:bottom,stroke:'#b8b8bf','stroke-dasharray':'3 3'});shape('line',{x1:left,x2:right,y1:py(0),y2:py(0),stroke:'#b8b8bf','stroke-dasharray':'3 3'});label(mx,bottom+13,'X (mm)',{'text-anchor':'middle'});label(left-5,up+8,k===0?'Y':'Z',{'text-anchor':'end'});if(k===1){label(left-3,py(0)+3,'0',{'text-anchor':'end','font-size':8});label(left-3,bottom+3,String(maxZ),{'text-anchor':'end','font-size':8});}const p1=[px(f[0]),py(f[k===0?1:2])],p2=[px(fEnd[0]),py(fEnd[k===0?1:2])];if(data.focus===3){shape('rect',{x:Math.min(p1[0],p2[0]),y:Math.min(p1[1],p2[1]),width:Math.max(1,Math.abs(p2[0]-p1[0])),height:Math.max(1,Math.abs(p2[1]-p1[1])),fill:'#EADEDE',stroke:'#6A1B1A','stroke-dasharray':'3 2'});shape('circle',{cx:p2[0],cy:p2[1],r:3,fill:'#fff',stroke:'#6A1B1A'});}
shape('circle',{cx:p1[0],cy:p1[1],r:9,fill:'#EADEDE',opacity:.65});shape('circle',{cx:p1[0],cy:p1[1],r:4,fill:'#6A1B1A'});}
controls.querySelectorAll('.preview-label').forEach(e=>e.remove());const l=div(a?1094:1080,a?457:499,a?270:284,21,'note',data.focus===3?'Sweep range · illustrative':`X ${f[0]} · Y ${f[1]} · Z ${f[2]} mm`);l.classList.add('preview-label');l.style.background='#f5f5f7';l.style.justifyContent='center';updateCompactFocus(a,plot,l);}
function calcCurrent(){return localModel(mode==='basic'?basicSettings():data,mode);}
function fmt(v,n=3){return v===null||!Number.isFinite(v)?'—':Number(v.toPrecision(n)).toLocaleString('en-US',{maximumFractionDigits:8});}
function valueUnit(v,unit,n=4){return v===null||!Number.isFinite(v)?'—':fmt(v,n)+' '+unit;}
function tissueLibrary(a){const root=div(a?324:323,a?610:596,252,a?106:131,'tissue-library');const title=document.createElement('label');title.textContent='Tissue Library';const dropdown=document.createElement('select');dropdown.setAttribute('aria-label','Tissue Library');for(const n of tissueNames){const op=document.createElement('option');op.value=n;op.textContent=n;dropdown.append(op);}dropdown.value=data.tissue;dropdown.disabled=running;const apply=()=>{Object.assign(data,tissuePreset(dropdown.value,data));data.tissue=dropdown.value;data.tissueCustomized=false;activeCalc=null;activeSettings=null;resetMonitor();dirty=true;record('Tissue preset selected: '+data.tissue);render();};dropdown.onchange=apply;title.append(dropdown);root.append(title);const detail=document.createElement('div');detail.className='tissue-detail';root.append(detail);const reset=document.createElement('button');reset.type='button';reset.className='tissue-reset';reset.textContent='Reset preset';reset.disabled=running;reset.onclick=apply;root.append(reset);updateTissueLabel();}
function updateTissueLabel(){const root=controls.querySelector('.tissue-library');if(!root)return;root.querySelector('.tissue-detail').textContent=data.tissueCustomized?'Modified preset':'Pre-loaded tissue specific acoustic estimates';root.querySelector('.tissue-reset').hidden=!data.tissueCustomized;}
function ultrasound(a){const ys=a?[616,651,686,721]:[598,629,660,691];['prf','duty','sd','isi'].forEach((k,i)=>inp(210,ys[i],66,a?27:31,k,['Pulse repetition frequency (kHz)','Duty cycle (%)','Sonication duration (s)','Inter-stimulus interval (s)'][i],{min:i===0?.001:0,max:i===1?100:undefined}));if(a){['waterSpeed','waterDensity','waterAtt','targetSpeed','targetDensity','targetAtt'].forEach((k,i)=>inp(454,734+i*19,59,18,k,['Water sound speed','Water density','Water attenuation','Target sound speed','Target density','Target attenuation'][i],{min:i===2||i===5?0:1,font:10}));}const y=a?768:731;div(30,y-2,a?282:548,a?82:36,'panel-cover');div(35,y+2,a?278:536,30,'note','✓ Automatically recalculated · analytical model').style.color='#214e35';tissueLibrary(a);const setting=art.querySelector(a?'#power-and-safety':'#stimulation-settings');for(const e of setting.querySelectorAll('text'))if(e.textContent.trim()==='0.42 °C')e.dataset.acoustic='heating';refreshCalculations();}
function calculationPanel(a){const root=div(10,a?879:789,1385,246,'calc-panel');root.innerHTML='<header><strong>Acoustic &amp; Exposure Model</strong><span>Analytical estimates · not calibrated or validated</span><span class="calc-state"></span></header><div class="calc-layout"><section class="calc-inputs"><h3>Model assumptions '+(a?'· editable':'· edit in Advanced Mode')+'</h3><div class="calc-input-grid"></div><p>Water-reference pressure at focus; tissue replaces the stated water path. No interface reflection, steering loss or nonlinear propagation. Absorption is separate from attenuation.</p></section><section><h3>Pulse &amp; protocol</h3><div class="calc-results" data-group="timing"></div></section><section><h3>Acoustic outputs</h3><div class="calc-results" data-group="acoustic"></div></section><section><h3>Physical estimates</h3><div class="calc-results" data-group="physical"></div></section></div><footer>Ideal sinusoidal pressure, rectangular pulses, stationary focus. ISI = off-time. Final train may be truncated. Thermal rise excludes conduction/perfusion and is per stationary stimulation window, not a safety prediction. FWHM* is an ideal circular aperture estimate.</footer>';const fields=[['frequency','Frequency','MHz',.001],['pathMM','Tissue path','mm',0],['apertureMM','Effective aperture','mm',.001],['absorption','Target absorption','dB/cm/MHz',0],['heatCapacity','Specific heat','J/kg/K',1],['conductivity','Thermal conductivity','W/m/K',0]];for(const [key,name,unit,min] of fields){const label=document.createElement('label');label.textContent=name;const row=document.createElement('span');const input=document.createElement('input');input.type='number';input.step='any';input.min=min;input.value=data[key];input.readOnly=!a||running;input.setAttribute('aria-label',name+' ('+unit+')');input.oninput=()=>{if(input.value!==''&&input.validity.valid){data[key]=+input.value;if(tissueKeys.includes(key))data.tissueCustomized=true;dirty=true;refreshCalculations();drawMonitoring();updateFooter();}};input.onchange=()=>{if(input.value===''||!input.validity.valid)input.value=data[key];};const u=document.createElement('small');u.textContent=unit;row.append(input,u);label.append(row);root.querySelector('.calc-input-grid').append(label);}const groups={timing:[['pulseUs','Pulse duration'],['pulses','Pulses / sonication'],['on','Acoustic on / sonication'],['exposureOn','On-time / stimulation'],['totalOn','Total acoustic on-time'],['totalPulses','Total pulses'],['totalTrains','Total sonications'],['totalDuration','Protocol duration']],acoustic:[['p','Peak pressure (water)'],['pt','Peak pressure (target)'],['intensity','ISPPA · target'],['ispta','ISPTA · train'],['mi','MI · in situ est.'],['heating','Adiabatic target rise']],physical:[['isptaCycle','ISPTA · incl. ISI'],['iwater','ISPPA · water'],['lambda','Wavelength · target'],['zw','Water impedance'],['zt','Target impedance'],['lateral','Lateral FWHM*'],['axial','Axial FWHM*'],['diffusivity','Thermal diffusivity']]};for(const [group,items] of Object.entries(groups))for(const [key,name] of items){const row=document.createElement('div');const l=document.createElement('span');l.textContent=name;const v=document.createElement('strong');v.dataset.result=key;row.append(l,v);root.querySelector('[data-group="'+group+'"]').append(row);}root.querySelector('[data-group="physical"]').title='* Ideal circular aperture, paraxial diffraction approximation; not an array beam simulation.';refreshCalculations();}
function refreshCalculations(){if(mode==='login')return;updateTissueLabel();const c=running&&activeCalc?activeCalc:calcCurrent();const vals={p:valueUnit(c.p,'kPa'),pt:valueUnit(c.pt,'kPa'),ispta:valueUnit(c.ispta,'W/cm²'),intensity:valueUnit(c.intensity,'W/cm²'),mi:fmt(c.mi,4),heating:valueUnit(running&&activeCalc?activeCalc.demoRise:currentTemperature(),'°C'),pulseUs:valueUnit(c.pulseUs,'µs'),pulses:fmt(c.pulses,12),on:valueUnit(c.on,'s'),exposureOn:valueUnit(c.exposureOn,'s'),totalOn:valueUnit(c.totalOn,'s'),totalPulses:fmt(c.totalPulses,12),totalTrains:fmt(c.totalTrains,12),totalDuration:valueUnit(c.totalDuration,'min'),isptaCycle:valueUnit(c.isptaCycle,'W/cm²'),iwater:valueUnit(c.iwater,'W/cm²'),lambda:valueUnit(c.lambda,'mm'),zw:valueUnit(c.zw,'MRayl'),zt:valueUnit(c.zt,'MRayl'),lateral:valueUnit(c.lateral,'mm'),axial:valueUnit(c.axial,'mm'),diffusivity:valueUnit(c.diffusivity,'mm²/s')};for(const e of art.querySelectorAll('[data-acoustic]')){e.textContent=vals[e.dataset.acoustic];if(e.dataset.acoustic==='heating')e.setAttribute('font-size','19');}const root=controls.querySelector('.calc-panel');if(root){for(const e of root.querySelectorAll('[data-result]'))e.textContent=vals[e.dataset.result];const st=root.querySelector('.calc-state');st.textContent=c.p===null?'Pressure unavailable in voltage mode':c.heatRate===null?'Check absorption / material inputs':data.focus===3?'Stationary-focus estimate at sweep start':'Model estimates';st.style.color=c.p===null||c.heatRate===null?'#9a4a08':'#626268';}}
function timelinePlan(){const p={baseline:data.baseline,stim:data.stim,post:data.post,reps:Math.max(1,Math.floor(data.reps))};p.cycle=p.baseline+p.stim+p.post;p.total=p.cycle*p.reps;return p;}
function formatDuration(m){const t=Math.max(0,Math.round(m*60));return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');}
function drawTimeline(){const root=controls.querySelector('.protocol-timeline');if(!root)return;const p=timelineRun?.plan||timelinePlan(),total=p.total,done=timelineRun?Math.min(total,running?elapsed:timelineRun.elapsed):0;const state=running?(paused?'Paused':['Baseline','Stimulation','Recovery'][phase]):timelineRun?.status||'Ready';const cycle=p.cycle?Math.min(p.reps,Math.floor((done+1e-8)/p.cycle)+1):1;const frac=total?done/total:0;
const maxVisible=12;const first=p.reps>maxVisible?Math.min(Math.max(0,cycle-1-Math.floor(maxVisible/2)),p.reps-maxVisible):0;const count=Math.min(p.reps,maxVisible);const visibleStart=first*p.cycle,visibleDuration=count*p.cycle;const marker=visibleDuration?Math.max(0,Math.min(1,(done-visibleStart)/visibleDuration)):0;
root.innerHTML='';const head=document.createElement('div');head.className='tl-head';head.innerHTML='<strong>'+state+'</strong><span>Cycle '+cycle+' / '+p.reps+'</span>';root.append(head);const summary=document.createElement('div');summary.className='tl-summary';for(const [name,v] of [['Total',total],['Elapsed',done],['Remaining',total-done]]){const box=document.createElement('div');const a=document.createElement('small');a.textContent=name;const b=document.createElement('strong');b.textContent=formatDuration(v);box.append(a,b);summary.append(box);}root.append(summary);
const track=document.createElement('div');track.className='tl-track';track.setAttribute('role','progressbar');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(Math.round(frac*100)));track.setAttribute('aria-label','Protocol progress');for(let c=0;c<count;c++){const block=document.createElement('div');block.className='tl-cycle';for(const [i,n] of [p.baseline,p.stim,p.post].entries()){if(n<=0)continue;const seg=document.createElement('div');seg.style.flexGrow=String(n);seg.className='tl-segment phase-'+i;seg.title='Cycle '+(first+c+1)+' · '+['Baseline','Stimulation','Recovery'][i]+' · '+formatDuration(n);block.append(seg);}track.append(block);}if(timelineRun){const mark=document.createElement('div');mark.className='tl-marker';mark.style.left=(marker*100)+'%';track.append(mark);}root.append(track);const legend=document.createElement('div');legend.className='tl-legend';legend.innerHTML='<span><i class="phase-0"></i>Baseline</span><span><i class="phase-1"></i>Stimulation</span><span><i class="phase-2"></i>Recovery</span><span>'+Math.round(frac*100)+'%</span>';root.append(legend);}
function protocol(a){const dy=a?15:0;['baseline','stim','post','reps'].forEach((k,i)=>inp(812,599+i*33+dy,105,31,k,['Baseline time (min)','Stimulation time (min)','Post-stimulation time (min)','Repetitions'][i],{min:i===3?1:0,step:i===3?'1':'any',readOnly:running}));div(974,596+dy,407,162,'panel-cover');const tl=div(981,600+dy,394,111,'protocol-timeline');drawTimeline();
const runY=723+dy;
btn(981,runY,116,32,'▶ Start Protocol','green',startProtocol,warning||running||localBlocked(),'Run baseline, stimulation and recovery using the current focus.');
btn(1102,runY,76,32,paused?'▶ Resume':'Ⅱ Pause','neutral',togglePause,!running);
btn(1183,runY,98,32,'■ Stop Protocol','danger',async()=>{if(!await requestStop())return;record('Stop protocol');render();toast('Demo protocol stopped.');},!running);
btn(1286,runY,89,32,'End & Export','neutral',async()=>{if(!await requestStop())return;record('End session');render();exportSession();},false,'End the session and download its log.');
div(981,755+dy,394,18,'note protocol-hint','Runs baseline, stimulation and recovery.');
if(a){div(631,790+dy,740,28,'status-message',warning?'System check required before stimulation can start.':running?'Protocol in progress.':'System ready — demo only.');}}
function exportSession(){const blob=new Blob([JSON.stringify({demo:true,notice:'Temperature rise, device readings and waveform are simulated; no hardware or safety enforcement',session,settings:mode==='basic'?basicSettings():data,calculated:{...calcCurrent(),demoRise:currentTemperature()},runSettings:activeSettings,runCalculated:activeCalc,backend:localDevice?'python-mock':'browser-mock',backendSnapshot:localDevice?localSnapshot:null,simulatedTemperatureSamples:monitor.samples,simulatedDeviceTemperatureSamples:monitor.deviceSamples||[],events},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='liminal-demo-session.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Demo session exported.');}
$('#reset').onclick=async()=>{if(mode==='login'){render();return;}if(!await requestStop())return;if(localDevice&&!await setDemoFault(false))return;localRunId=null;data=structuredClone(initial);basicElapsed=0;basicRunState='Ready to simulate';activeCalc=null;activeSettings=null;resetMonitor();timelineRun=null;warning=!localDevice&&mode==='advanced';dirty=false;lastEstimate=335;render();toast('Demo reset.');};render();initializeLocal();

