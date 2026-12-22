if('ResizeObserver' in window){let resizeFrame=0,lastSize='';new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{const w=el('chart').clientWidth,h=el('chart').clientHeight,key=w+'x'+h;if(!w||!h){lastSize='';return}if(current&&key!==lastSize){lastSize=key;draw(current)}})}).observe(el('chart'));}
;
(()=>{const stage=el('chartRatioStage'),surface=el('chartTouch');let pending=0;const toggle=el('toggleOverview'),prefKey='hackathonOverviewOptInV1';let shown=readChartPref(prefKey,'false')==='true';const aspectButton=el('chartAspectToggle');let fixedRatio=readChartPref('fixedChartRatioV24','false')==='true';/* Auto by default; reset previous fixed-ratio preference once. */aspectButton.setAttribute('aria-pressed',String(fixedRatio));aspectButton.onclick=()=>{endGesture();fixedRatio=!fixedRatio;saveChartPref('fixedChartRatioV24',String(fixedRatio));aspectButton.setAttribute('aria-pressed',String(fixedRatio));schedule()};function syncOverview(){document.body.classList.toggle('overview-disabled',!shown);toggle.checked=shown;schedule()}toggle.onchange=()=>{endGesture();window.microHistory?.cancelNavigation?.();window.dispatchEvent(new Event('overviewvisibilitychange'));shown=toggle.checked;saveChartPref(prefKey,String(shown));syncOverview()};function size(){if(document.body.dataset.view!=='chartSection')return;const w=stage.clientWidth,h=stage.clientHeight;if(w<=0||h<=0)return;const group=el('chartFitGroup'),map=el('microHistory'),overview=el('microHistoryMap'),vol=el('chartVolume'),immersive=document.body.classList.contains('chart-immersive'),a=16/9,gap=5;const showVolume = window.chartVolume?.shown() ?? false;
const showOverview = shown && !immersive;
const stackOverview = showVolume || !!window.sonarChart?.enabled;
const side = showOverview && !stackOverview && w > h * 1.7 && w >= 520;
const compactBelow = showOverview && stackOverview && w > h * 1.7;
const labelH = side ? 14 : compactBelow ? 12 : 26;
const below = showOverview && !side;
const overviewH = below ? (compactBelow ? Math.min(64, Math.max(32, Math.round(h * .18))) : Math.min(100, Math.round(h * .20))) : 0;
const volH = showVolume ? Math.min(96, Math.round(h * .25)) : 0;
const ow = side ? Math.round((w-gap)*.25) : below ? w : 0;
const maxW = Math.max(1,side?w-gap-ow:w);
const maxH = Math.max(1,h-(showVolume?volH+gap:0)-(below?overviewH+gap:0));
const width = fixedRatio ? Math.min(maxW,maxH*16/9) : maxW;
const height = fixedRatio ? width*9/16 : Math.min(maxH,width*2/3);
group.dataset.mapplacement=side?'side':'below';
group.dataset.compactOverview=String(compactBelow);
group.style.display='grid';
group.style.width=(side?width+gap+ow:width)+'px';stage.closest('.chartCanvas')?.style.setProperty('--chart-group-w',width+'px');
group.style.height=(side?Math.max(height+(showVolume?volH+gap:0),fixedRatio?Math.min(h,height+(showVolume?volH+gap:0)):h):height+(showVolume?volH+gap:0)+(below?overviewH+gap:0))+'px';
group.style.gridTemplateColumns=side?width+'px '+ow+'px':width+'px';
group.style.gridTemplateRows=[height+'px',...(showVolume?[volH+'px']:[]),...(below?[overviewH+'px']:[])].join(' ');
group.style.alignItems='stretch';
surface.style.width=width+'px';surface.style.height=height+'px';surface.style.gridColumn='1';surface.style.gridRow='1';
vol.toggleAttribute('hidden',!showVolume);vol.style.width=width+'px';vol.style.height=volH+'px';vol.style.gridColumn='1';vol.style.gridRow='2';
map.style.width=(below?width:ow)+'px';map.style.height=(side?height+(showVolume?volH+gap:0):overviewH)+'px';map.style.gridColumn=side?'2':'1';map.style.gridRow=side?'1 / -1':String(showVolume?3:2);
overview.style.height=Math.max(0,(side?height+(showVolume?volH+gap:0):overviewH)-labelH-2)+'px';
if(showOverview)window.microHistory?.render?.();window.chartVolume?.draw()}function schedule(){cancelAnimationFrame(pending);pending=requestAnimationFrame(size)}if('ResizeObserver' in window)new ResizeObserver(schedule).observe(stage);new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['data-view','class']});window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.addEventListener('chartvolumetoggle',schedule);window.addEventListener('sonarvisibilitychange',schedule);syncOverview()})();
;
(()=>{const enter=el('immersiveChart'),exit=el('exitImmersive');function immersive(on){endGesture();document.body.classList.toggle('chart-immersive',on);enter.setAttribute('aria-pressed',String(on));exit.hidden=!on;if(on)window.chartTools?.setIndicators(false);requestAnimationFrame(()=>{if(current)draw(current)})}enter.onclick=()=>immersive(true);exit.onclick=()=>immersive(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('chart-immersive'))immersive(false)});new MutationObserver(()=>{if(document.body.dataset.view!=='chartSection'&&document.body.classList.contains('chart-immersive'))immersive(false)}).observe(document.body,{attributes:true,attributeFilter:['data-view']})})();
;
(()=>{const turbo=el('turboNav');function speed(){turbo.setAttribute('aria-pressed',String(navTurbo));turbo.textContent=navTurbo?'⚡ Turbo':'⚡ Normal'}turbo.onclick=()=>{endGesture();navTurbo=!navTurbo;saveChartPref('turboDefault',String(navTurbo));speed()};speed()})();
;
(()=>{const map=el('microHistoryMap'),label=el('microHistoryLabel');let drag=null,geometry=null,baseData=null,baseSize='',windowGroup=null,mapPinch=null,sonarGroup=null,drawingGroup=null,sonarKey='';const mapPointers=new Map();const date=t=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'2-digit'});
function render(){const g=chartGeometry,all=Number.isInteger(window.sonarChart?.replayEnd)?current?.candles.slice(0,g?.end):current?.candles;if(!all?.length||!g){map.replaceChildren();baseData=null;windowGroup=null;sonarGroup=null;drawingGroup=null;sonarKey='';geometry=null;label.textContent='History unavailable';map.setAttribute('aria-disabled','true');return}const W=map.clientWidth,H=map.clientHeight;if(W<10||H<10)return;const p=7,right=Math.max(p+1,W-(W>210?50:34)),span=right-p,top=10,bottom=Math.max(top+1,H-20),n=all.length,lo=Math.min(...all.map(c=>c[3])),hi=Math.max(...all.map(c=>c[2])),pad=(hi-lo||hi*.01)*.07,x=i=>p+span*i/n,y=v=>bottom-(bottom-top)*(v-lo+pad)/Math.max(hi-lo+2*pad,1e-12),step=span/n,add=(tag,attrs,text,parent=map)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);if(text!==undefined)node.textContent=text;parent.append(node);return node};
geometry={p,right,span,W,H,top,bottom,y,x,step,priceAt:py=>lo-pad+(bottom-py)*(hi-lo+2*pad)/(bottom-top)};map.setAttribute('viewBox','0 0 '+W+' '+H);map.setAttribute('preserveAspectRatio','xMidYMid meet');map.setAttribute('aria-disabled','false');map.setAttribute('aria-valuenow',String(Math.round(100*g.end/n)));map.setAttribute('aria-valuetext',date(all[g.start][0])+' to '+date(all[g.end-1][0]));
if(baseData!==all||baseSize!==W+'x'+H||!windowGroup){map.replaceChildren();baseData=all;baseSize=W+'x'+H;sonarKey='';for(let i=0;i<3;i++){const v=lo+(hi-lo)*i/2;add('line',{x1:p,x2:right,y1:y(v),y2:y(v),stroke:'#20331c','stroke-dasharray':'3 4'});add('text',{x:right+3,y:y(v)+3,fill:'#96ba8e','font-size':W>210?10:8},axisPrice(v,(hi-lo)/2))}
const defs=add('defs',{}),clip=add('clipPath',{id:'overviewPlotClip'},undefined,defs);add('rect',{x:p,y:top,width:span,height:bottom-top},undefined,clip);sonarGroup=add('g',{'clip-path':'url(#overviewPlotClip)','pointer-events':'none'});for(let i=0;i<n;i++){const c=all[i],xx=x(i+.5),color=c[4]>=c[1]?'#00e5ff':'#ff36c7',edge=c[4]>=c[1]?'#2456dc':'#c61048';add('line',{x1:xx,x2:xx,y1:y(c[2]),y2:y(c[3]),stroke:color,'stroke-width':Math.min(1,step*.7)});add('rect',{x:xx-step*.33,y:Math.min(y(c[1]),y(c[4])),width:step*.66,height:Math.max(1,Math.abs(y(c[1])-y(c[4]))),fill:color,stroke:edge,'stroke-width':Math.min(1,step*.17)})}
add('text',{x:p,y:H-4,fill:'#96ba8e','font-size':W>210?9:7},date(all[0][0]));add('text',{x:right,y:H-4,fill:'#96ba8e','font-size':W>210?9:7,'text-anchor':'end'},date(all[n-1][0]));drawingGroup=add('g',{'clip-path':'url(#overviewPlotClip)','pointer-events':'none'});windowGroup=add('g',{'pointer-events':'none'});add('rect',{y:3,height:H-18,fill:'#80ff00','fill-opacity':.065,stroke:'#80ff00','stroke-width':1,rx:2},undefined,windowGroup);for(let i=0;i<2;i++)add('line',{y1:H-17,y2:H-4,stroke:'#80ff00','stroke-width':3,'stroke-linecap':'round'},undefined,windowGroup)}
const sonarEnd=window.sonarChart?.playing?g.end:n,nextSonarKey=window.sonarChart?.enabled?'on:'+sonarEnd:'off';if(sonarGroup&&sonarKey!==nextSonarKey){sonarGroup.replaceChildren();sonarKey=nextSonarKey;if(window.sonarChart?.enabled)window.sonarChart.paint(all,sonarEnd,sonarEnd,step,y,(tag,attrs)=>add(tag,attrs,undefined,sonarGroup),p)}renderDrawings();const [box,left,rightEdge]=windowGroup.children;box.setAttribute('x',x(g.start));box.setAttribute('width',Math.max(1,x(g.end)-x(g.start)));for(const [node,i] of [[left,g.start],[rightEdge,g.end]]){node.setAttribute('x1',x(i));node.setAttribute('x2',x(i))}label.textContent='Overview · '+(g.end-g.start)+'/'+n;label.title=(g.end-g.start)+' visible candles of '+n+' loaded';label.setAttribute('aria-label',label.title)}
function renderDrawings(){if(!drawingGroup||!geometry||!current?.candles)return;drawingGroup.replaceChildren();const state=window.chartTools?.drawingState();if(!state)return;const all=current.candles,g=geometry,coords=p=>{const i=all.findIndex(c=>c[0]===p.time);return i<0?null:{x:g.x(i+.5),y:g.y(p.price)}};const add=(tag,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);drawingGroup.append(n)};function line(a,b,preview=false){const p=coords(a),q=coords(b);if(!p||!q)return;add('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#bc8cff','stroke-width':1.5,'stroke-dasharray':preview?'4 3':'none'});for(const c of [p,q])add('circle',{cx:c.x,cy:c.y,r:2,fill:'#00e5ff'})}for(const [a,b] of state.lines)line(a,b);if(state.measurement){const [a,b]=state.measurement,p=coords(a),q=coords(b),color=b.price>=a.price?'#00e5ff':'#ff36c7';if(p&&q)add('rect',{x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),width:Math.max(1,Math.abs(p.x-q.x)),height:Math.max(1,Math.abs(p.y-q.y)),fill:color,'fill-opacity':.12,stroke:color,'stroke-dasharray':'4 3'})}if(state.anchor){if(state.cursor)line(state.anchor,state.cursor,true);else{const p=coords(state.anchor);if(p)add('circle',{cx:p.x,cy:p.y,r:2,fill:'#00e5ff'})}}}
function overviewDrawingPoint(e){if(!geometry||!current)return null;const m=map.getScreenCTM();if(!m)return null;const p=map.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse()),g=geometry;if(q.x<g.p||q.x>g.right||q.y<g.top||q.y>g.bottom)return null;const i=clampNav(Math.floor((q.x-g.p)/g.step),0,current.candles.length-1);return {time:current.candles[i][0],price:g.priceAt(q.y)}}
function indexAt(e){const r=map.getBoundingClientRect(),q=geometry;return clampNav((e.clientX-r.left-q.p)/q.span,0,1)*current.candles.length}
function apply(start,end){if(window.sonarChart?.playing)window.sonarChart.stop();const n=current.candles.length,min=Math.min(8,n);start=clampNav(Math.round(start),0,n-min);end=clampNav(Math.round(end),start+min,n);manualView=true;viewCount=end-start;viewOffset=n-end;draw(current,!!drag||!!mapPinch)}
function jump(e){const n=current.candles.length,count=Math.min(n,viewCount),start=clampNav(indexAt(e)-count/2,0,n-count);apply(start,start+count)}
function mapPinchMetrics(){const [a,b]=[...mapPointers.values()];return {distance:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2}}
function startMapPinch(){endGesture();drag=null;const p=mapPinchMetrics(),g=chartGeometry,n=current.candles.length,count=g.end-g.start,anchor=indexAt({clientX:p.x}),fraction=clampNav((anchor-g.start)/count,0,1);mapPinch={distance:p.distance,x:p.x,count,anchor:clampNav(anchor,g.start,g.end),fraction,data:current};manualView=true}
function updateMapPinch(){if(!mapPinch||mapPointers.size!==2||current!==mapPinch.data)return;const p=mapPinchMetrics(),n=current.candles.length,count=clampNav(Math.round(mapPinch.count*mapPinch.distance/p.distance),Math.min(8,n),n),shift=(p.x-mapPinch.x)*n/Math.max(1,geometry.span),start=clampNav(Math.round(mapPinch.anchor-count*mapPinch.fraction+shift),0,n-count);if(count!==viewCount||n-start-count!==viewOffset)apply(start,start+count)}
map.addEventListener('pointerdown',e=>{if(!current?.candles?.length||!chartGeometry||!geometry||e.button!==0||mapPointers.size>=2||mapPinch)return;if(window.chartTools?.overviewPoint(overviewDrawingPoint(e),true)){e.preventDefault();return}e.preventDefault();mapPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});map.setPointerCapture(e.pointerId);if(mapPointers.size===2){startMapPinch();return}endGesture();const n=current.candles.length,g=chartGeometry,i=indexAt(e),r=map.getBoundingClientRect(),tol=10*n/geometry.span;let mode=navigationMode==='joystick'?'joystick':'direct';if(e.clientY-r.top>=geometry.H-20){if(Math.abs(i-g.start)<=tol&&Math.abs(i-g.start)<=Math.abs(i-g.end))mode='left';else if(Math.abs(i-g.end)<=tol)mode='right'}drag={id:e.pointerId,mode,start:g.start,end:g.end,anchor:i,x:e.clientX,y:e.clientY,moved:false,data:current};if(mode==='joystick'){beginSingle(e);gesture.overview=true}});
map.addEventListener('pointermove',e=>{if(!mapPointers.has(e.pointerId)){window.chartTools?.overviewPoint(overviewDrawingPoint(e),false);return}mapPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(mapPinch){updateMapPinch();return}if(drag?.id!==e.pointerId||!current||drag.data!==current)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>8)drag.moved=true;if(drag.mode==='joystick'){if(gesture?.id===e.pointerId){gesture.dx=dx;gesture.dy=dy;if(drag.moved)gesture.moved=true}return}const n=current.candles.length,min=Math.min(8,n),delta=indexAt(e)-drag.anchor;if(drag.mode==='direct'){if(drag.moved){const count=drag.end-drag.start,start=clampNav(drag.start+delta,0,n-count);apply(start,start+count)}return}if(drag.mode==='left')apply(clampNav(drag.start+delta,0,drag.end-min),drag.end);else apply(drag.start,clampNav(drag.end+delta,drag.start+min,n))});
for(const event of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(event,e=>{if(!mapPointers.has(e.pointerId))return;mapPointers.delete(e.pointerId);if(mapPinch){if(!mapPointers.size){const data=mapPinch.data;mapPinch=null;drag=null;if(current===data)draw(current)}return}if(drag?.id!==e.pointerId)return;const d=drag;drag=null;const tap=event==='pointerup'&&['joystick','direct'].includes(d.mode)&&!d.moved&&current===d.data&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<=8;endGesture();if(tap&&geometry)jump(e);else if(d.mode!=='joystick'&&current===d.data)draw(current)});
window.addEventListener('blur',()=>{mapPointers.clear();mapPinch=null;drag=null});
map.addEventListener('keydown',e=>{if(!current||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();const n=current.candles.length;if(e.key==='ArrowUp'||e.key==='ArrowDown'){const center=n-viewOffset-viewCount/2,count=clampNav(Math.round(viewCount*(e.key==='ArrowUp'?.8:1.25)),Math.min(8,n),n),start=clampNav(center-count/2,0,n-count);apply(start,start+count)}else jumpHistory(e.key==='Home'?n-viewCount:e.key==='End'?0:viewOffset+(e.key==='ArrowLeft'?1:-1)*Math.max(1,Math.round(viewCount*.15)))});
window.microHistory={render,renderDrawings,cancelNavigation(){drag=null;mapPinch=null;mapPointers.clear()}};if('ResizeObserver' in window)new ResizeObserver(render).observe(map);render()})();
;
(()=>{const select=el('navigationMode'),joy=el('chartCrosshair'),pinchTool=el('chartPinch'),tilt=el('chartTilt'),status=el('chartToolStatus'),originalJoy=joy.onclick;
const N=window.ChartNavigation,defaultMode=()=>window.matchMedia('(pointer:coarse)').matches?'touch':'desktop';
let activeTilt=false,pending=false,token=0,raf=0,timeout=0,base=null,raw=null,velocity=null,lastSensor=0,lastFrame=0,screenAngle=0,rotationUntil=0,previousMode=defaultMode();
const stats={version:'QA79',permission:'not-requested',state:'off',samples:0,frames:0,calibrations:0,staleStops:0,deadzoneDeg:N.TILT_DEADZONE,fullTiltDeg:N.TILT_FULL,speedCap:N.TILT_CAP,attackMs:N.TILT_ATTACK*1000,glideDecayMs:N.TILT_RELEASE*1000,glideFrames:0};
window.mfTiltReport=()=>({...stats,active:activeTilt,mode:navigationMode,screenAngle,velocityX:velocity?.x??0,velocityY:velocity?.y??0});
const angle=()=>((screen.orientation?.angle??window.orientation??0)+360)%360;
const inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
function sync(){document.body.dataset.navigation=navigationMode;select.value=navigationMode;const pan=window.chartTools?.mode()==='pan';joy.setAttribute('aria-pressed',String(pan&&navigationMode==='joystick'));tilt.setAttribute('aria-pressed',String(pan&&navigationMode==='tilt'));pinchTool.setAttribute('aria-pressed',String(pan&&['touch','desktop'].includes(navigationMode)));el('chartHint').textContent=navigationHint();if(pan)status.textContent=navigationHint()}
function say(msg){status.textContent=msg;el('chartHint').textContent=msg}
function resetSample(){base=raw=velocity=null;lastFrame=lastSensor=0;cancelAnimationFrame(raf);raf=0}
function rotationChanged(){
 if(!activeTilt)return;
 const a=angle();if(a===screenAngle)return;
 screenAngle=a;resetSample();rotationUntil=performance.now()+250;stats.state='rotating';say('Hold your phone comfortably to recalibrate…');
}
screen.orientation?.addEventListener?.('change',rotationChanged);
window.addEventListener('orientationchange',rotationChanged);
window.addEventListener('resize',rotationChanged);
function detach(){++token;activeTilt=pending=false;clearTimeout(timeout);window.removeEventListener('deviceorientation',sample);resetSample()}
function stop(message){if(!activeTilt&&!pending&&navigationMode!=='tilt')return;detach();stats.state='off';navigationMode=previousMode;endGesture();sync();if(message)say(message)}
function choose(mode){if(mode==='tilt'){start();return}detach();stats.state='off';endGesture();navigationMode=mode;saveChartPref('navigationMode',mode);originalJoy();sync()}
function eligible(){return activeTilt&&inChart()&&navigationMode==='tilt'&&!!current?.candles?.length&&window.chartTools?.mode()==='pan'&&!window.sonarChart?.playing&&!gesture&&!pinch&&!fingers.size&&!document.querySelector('dialog[open],#navPreferences[open],#chartToolsPanel:not([hidden])')}
function sample(e){
 if(!activeTilt)return;
 if(!eligible()){resetSample();return}
 const a=angle();if(a!==screenAngle)rotationChanged();
 if(performance.now()<rotationUntil)return;
 const v=N.tiltAngles(e.beta,e.gamma,a);
 if(!v){resetSample();return}
 const now=performance.now();stats.samples++;
 if(!base||a!==screenAngle||now-lastSensor>400){base=v;screenAngle=a;velocity={x:0,y:0};stats.calibrations++;stats.state='calibrated';clearTimeout(timeout);say(navigationHint());}
 lastSensor=now;raw={x:N.tiltDelta(v.roll,base.roll),y:N.tiltDelta(base.pitch,v.pitch)};
 // Avoid a jump if the device is turned over or orientation becomes ambiguous.
 if(Math.abs(raw.x)>80||Math.abs(raw.y)>80){resetSample();return}
 if(!raf&&(N.tiltRate(raw.x)||N.tiltRate(raw.y)||velocity?.x||velocity?.y)){lastFrame=now;raf=requestAnimationFrame(step)}
}
function step(t){raf=0;if(angle()!==screenAngle){rotationChanged();return}if(!eligible()||!raw||!base){resetSample();return}
 if(t-lastSensor>400){stats.staleStops++;resetSample();stats.state='waiting';return}
 const dt=Math.max(0,Math.min(.05,(t-lastFrame)/1000));lastFrame=t;
 const tx=N.tiltRate(raw.x)*(reversePan?-1:1),ty=N.tiltRate(raw.y)*(reverseZoom?-1:1);
 if(!dt){if(tx||ty||velocity?.x||velocity?.y)raf=requestAnimationFrame(step);return}
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const mx=N.tiltMotion(velocity.x,tx,dt,reduced),my=N.tiltMotion(velocity.y,ty,dt,reduced);
 velocity={x:mx.velocity,y:my.velocity};
 const vx=mx.rate,vy=my.rate;
 if(!tx&&!ty&&(vx||vy))stats.glideFrames++;
 if(vx||vy){stopGlide();const w=N.tiltWindow(viewOffset,viewCount,current.candles.length,vx,vy,dt,navTurbo);if(w&&(w.count!==viewCount||w.offset!==viewOffset)){manualView=true;viewCount=w.count;viewOffset=w.offset;draw(current,true);stats.frames++}}
 if(tx||ty||velocity.x||velocity.y)raf=requestAnimationFrame(step);
}
async function start(){
 if(activeTilt||pending){stop('Tilt stopped.');return}
 if(!inChart())return;
 const E=window.DeviceOrientationEvent;if(!E){stats.permission='unsupported';say('Tilt unavailable on this device. Use Joystick or Pinch.');select.value=navigationMode;return}
 previousMode=navigationMode;pending=true;const own=++token;stats.state='requesting';
 try{if(typeof E.requestPermission==='function'){const p=await E.requestPermission();if(own!==token)return;stats.permission=p;if(p!=='granted'){stop('Motion permission denied. Use Joystick or Pinch.');return}}else stats.permission='not-required'}catch{if(own===token){stats.permission='error';stop('Motion permission unavailable. Use Joystick or Pinch.')}return}
 if(own!==token||!inChart()){detach();return}
 pending=false;endGesture();navigationMode='tilt';originalJoy();activeTilt=true;screenAngle=angle();rotationUntil=0;stats.state='waiting';sync();say('Hold your phone comfortably to calibrate…');
 window.addEventListener('deviceorientation',sample,{passive:true});
 timeout=setTimeout(()=>{if(activeTilt&&!base){stats.permission='no-samples';stop('No motion data received. Check browser motion permission or use Joystick.')}},2500);
}
joy.onclick=()=>choose('joystick');pinchTool.onclick=()=>choose(defaultMode());tilt.onclick=()=>start();select.onchange=()=>choose(select.value);
window.addEventListener('pagehide',()=>stop());window.addEventListener('blur',()=>stop());document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
new MutationObserver(()=>{if(!inChart())stop()}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeTilt&&window.chartTools?.mode()==='pan')stop('Tilt stopped.')});
sync()})();
;
(()=>{const stage=el('chartSection'),main=el('chartTouch'),overview=el('microHistoryMap'),points=new Map();
let cross=null,ending=false;
const capture={capture:true,passive:false};
const interactive='button,input,select,textarea,label,a,summary,[contenteditable],#chartToolsPanel,#navPreferences';
function activeChart(){return document.body.dataset.view==='chartSection'&&!stage.hidden&&!!current?.candles?.length&&window.chartTools?.mode()==='pan'}
function distance(){const [a,b]=[...points.values()];return Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))}
function block(e){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
function finish(){if(ending)return;ending=true;const d=cross?.data;cross=null;points.clear();if(d){endGesture();window.microHistory?.cancelNavigation?.();if(current===d)draw(current)}ending=false}
document.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch'||!activeChart()||navigationMode==='joystick'||!stage.contains(e.target)||e.target.closest?.(interactive))return;
 if(cross){block(e);return}
 if(points.size>=2)return;
 points.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(points.size!==2)return;
 endGesture();window.microHistory?.cancelNavigation?.();
 const n=current.candles.length,count=Math.min(n,viewCount);
 cross={data:current,distance:distance(),count,center:n-viewOffset-count/2};manualView=true;
 try{stage.setPointerCapture(e.pointerId)}catch{}
 block(e)
},capture);
document.addEventListener('pointermove',e=>{
 if(!points.has(e.pointerId))return;
 const p=points.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
 if(!cross)return;
 block(e);
 if(points.size!==2||current!==cross.data||!activeChart())return;
 const n=current.candles.length,count=clampNav(Math.round(cross.count*cross.distance/distance()),Math.min(8,n),n),offset=window.ChartNavigation.offsetFor(n-cross.center-count/2,count,n);
 if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;draw(current,true)}
},capture);
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
 if(!points.has(e.pointerId))return;
 points.delete(e.pointerId);
 if(!cross)return;
 block(e);if(!points.size)finish()
},capture);
for(const type of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(type,e=>{if(activeChart()&&navigationMode!=='joystick'&&!e.target.closest?.(interactive)&&e.cancelable)e.preventDefault()},{passive:false});
window.addEventListener('blur',finish);window.addEventListener('overviewvisibilitychange',finish);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finish()});
new MutationObserver(()=>{if(!activeChart())finish()}).observe(document.body,{attributes:true,attributeFilter:['data-view','data-navigation']});
})();
;
(()=>{const dlg=el('radarInfoDialog'),contents=el('radarInfoContents'),selected=document.querySelector('.selected'),extra=el('radarExtra'),compact=window.matchMedia('(max-width:900px), (orientation:landscape) and (max-height:650px)');function sync(){const useDialog=compact.matches||document.body.dataset.view==='radarCard';if(useDialog){if(selected.parentElement!==contents)contents.append(selected,extra)}else{if(dlg.open)dlg.close();if(selected.parentElement===contents){document.querySelector('.dashboardGrid').prepend(selected);el('radarCard').insertBefore(extra,dlg)}}}const frame=el('radarFrame'),metrics=el('radarInfoMetrics'),title=el('radarInfoTitle'),status=el('radarInfoStatus'),motion=el('radarInfoMotion');const post=type=>frame.contentWindow?.postMessage({type},location.origin);window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==frame.contentWindow)return;const m=e.data;if(!dlg.open||m?.type!=='mf:info'||!Array.isArray(m.tiles)||!['24H','7D','30D'].includes(m.period)||!assets.some(a=>a[0]===m.symbol))return;title.textContent=m.symbol+' · '+m.period+' market details';status.textContent=typeof m.status==='string'?m.status.slice(0,300):'';metrics.replaceChildren();for(const t of m.tiles.slice(0,10)){if(!t||typeof t.label!=='string'||typeof t.value!=='string')continue;const box=document.createElement('div'),label=document.createElement('small'),value=document.createElement('b');box.className='radarInfoTile';label.textContent=t.label.slice(0,100);value.textContent=t.value.slice(0,100);if(['cyan','pink'].includes(t.tone))value.className=t.tone;box.append(label,value);if(typeof t.note==='string'&&t.note){const note=document.createElement('small');note.textContent=t.note.slice(0,250);box.append(note)}metrics.append(box)}motion.textContent=m.paused?'Resume motion':'Pause motion'});el('radarInfoButton').onclick=()=>{if(!dlg.open)dlg.showModal();post('mf:request-info')};el('closeRadarInfo').onclick=()=>dlg.close();dlg.addEventListener("close",()=>post("mf:close-info"));el('radarInfoRefresh').onclick=()=>post('mf:refresh-info');motion.onclick=()=>post('mf:toggle-motion');compact.addEventListener?.('change',sync);new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-view']});sync()})();
;

(()=>{const panel=document.getElementById('navPreferences'),summary=panel.querySelector('summary'),closeButton=document.getElementById('closeNavPreferences'),mode=document.getElementById('navigationMode');
const dismiss=(restoreFocus=false)=>{if(!panel.open)return;panel.open=false;if(restoreFocus)summary.focus({preventScroll:true})};
closeButton.addEventListener('click',()=>dismiss(true));
document.addEventListener('pointerdown',e=>{if(panel.open&&!panel.contains(e.target))dismiss()},true);
mode.addEventListener('change',()=>dismiss());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open){dismiss(true);e.preventDefault();e.stopImmediatePropagation()}},true);
new MutationObserver(()=>{if(document.body.dataset.view!=='chartSection'||document.body.classList.contains('chart-immersive'))dismiss()}).observe(document.body,{attributes:true,attributeFilter:['data-view','class']});
})();
