import {extract,fit,predict,smooth,adaptiveSmooth,stableSamples,summarizeSamples,pairedTarget,cameraProfile,nextPeriod,median,quantile,viewportEquivalent} from './laser-eye-core.mjs';
import {advance,arm as initialArm,hitZone,qualify,MAX_GAP_MS,MAX_SAMPLE_AGE_MS} from './laser-eye-guard.mjs';
import {collectNeutral,relativeStep,newRelativeState} from './laser-eye-relative.mjs';
const SDK='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const CAL=[[.5,.5],[.14,.22],[.86,.22],[.14,.78],[.86,.78],[.5,.22],[.14,.5],[.86,.5],[.5,.78],[.31,.35],[.69,.35],[.31,.65],[.69,.65]];
const TEST=[[.25,.29],[.76,.65],[.76,.28],[.25,.68],[.5,.57],[.39,.25],[.62,.74],[.79,.52],[.2,.54],[.55,.36],[.42,.69],[.58,.48]];
const $=id=>document.getElementById(id);
const inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
const viewport=()=>({w:innerWidth,h:innerHeight,dpr:devicePixelRatio,scale:visualViewport?.scale??1});
const env={mobile:matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1,cores:navigator.hardwareConcurrency||0};
let initialized=false,cssReady,stream=null,detector=null,modelJob=null,epoch=0,live=false,starting=false,raf=0,lastTick=0,lastVideo=-1,lastGood=-Infinity,previous=null,filterAt=0,profile=cameraProfile('auto',env),period=profile.period,cal=[],models=null,view=null,session=null,pairs=[],guard=null,commands=[],inference=[],gaps=[],lastStats=0,dropped=0,deviceInfo=null,mode='candidate',expectedCamera=null;
let operation='instant',instantAcquire=false,instantActive=false,systemActive=false,neutral=null,relative=null,instantBase=null,instantView=null,missingAt=null,instantMoves=0,instantStarts=0,instantLosses=0;
const chartNote=msg=>{const node=$('chartToolStatus');if(node)node.textContent=msg};
const status=msg=>{$('leSignal').textContent=msg};
const fresh=()=>live&&performance.now()-lastGood<=MAX_GAP_MS;
const qualified=()=>qualify(pairs,mode,view?.w,view?.h);
function init(){
 if(initialized)return;initialized=true;
 const link=document.createElement('link');link.rel='stylesheet';link.href='/laser-eye.css';cssReady=new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject});document.head.append(link);
 const dlg=document.createElement('dialog');dlg.id='leDialog';dlg.setAttribute('aria-labelledby','leTitle');dlg.innerHTML=`
 <section id="leSetup"><header><h2 id="leTitle">Laser Eye <small style="font-size:12px;color:#fe8ee4">BETA</small></h2><button id="leClose" aria-label="Close Laser Eye settings">×</button></header>
 <p>Choose instant gaze steering, optional precision tracking, or camera-free on-screen controls. Camera modes process images locally and download the free model from jsDelivr and Google.</p>
 <div id="leCameraRow"><video id="leCamera" playsinline muted autoplay></video><div><div id="leSignal" role="status">Camera off</div><p id="leInstruction">Look straight ahead for about one second. No multi-point calibration.</p></div></div>
 <label>Navigation mode <select id="leOperation"><option value="instant">Instant Laser Eye</option><option value="precision">Precision Laser Eye</option><option value="system">Camera-free controls</option></select></label>
 <div id="leInstantSettings"><label>Sensitivity <select id="leSensitivity"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option></select></label><label><span>Reverse horizontal</span><input type="checkbox" id="leReverseX"></label><label><span>Reverse vertical</span><input type="checkbox" id="leReverseY"></label></div>
 <div id="leCameraSettings"><label>Camera profile <select id="leProfile"><option value="auto">Automatic</option><option value="light">Light</option><option value="detail">Detail</option></select></label>
 <label id="lePrecisionModel">Gaze model <select id="leMode"><option value="candidate">Adaptive V3</option><option value="baseline">Original baseline</option></select></label></div>
 <div class="leControls"><button id="leStart" class="lePrimary">Start Instant</button><button id="leStop" disabled>Stop camera</button><button id="leCal" disabled hidden>13-point calibration</button><button id="leTest" disabled hidden>12-point accuracy</button></div>
 <div id="leMetrics">No calibration yet</div><p id="leModeHelp">Look left/right to pan, up/down to zoom. Look straight ahead to stop. Blinks pause movement; tap Eye to re-center.</p>
 <div class="leControls"><button id="leArm" class="lePrimary" disabled hidden>Arm &amp; open chart</button><button id="leSave" disabled>Export test results</button></div>
 </section><section id="leCapture" hidden><header><strong id="leTargetTitle"></strong><button id="leCancel">Cancel</button></header><button id="leTarget" aria-label="Capture gaze target"></button><p id="leCaptureNote" role="status">Look at the dot, then tap it.</p></section>`;
 document.body.append(dlg);
 const hud=document.createElement('div');hud.id='leHud';hud.hidden=true;hud.setAttribute('aria-hidden','true');hud.innerHTML='<span id="leMessage">Look at center</span><button class="leZone" type="button" tabindex="-1" data-zone="left" aria-label="Pan to older candles">‹<small>OLDER</small></button><button class="leZone" type="button" tabindex="-1" data-zone="right" aria-label="Pan to newer candles">›<small>NEWER</small></button><button class="leZone" type="button" tabindex="-1" data-zone="in" aria-label="Zoom in">+<small>ZOOM IN</small></button><button class="leZone" type="button" tabindex="-1" data-zone="out" aria-label="Zoom out">−<small>ZOOM OUT</small></button>';
 for(const z of hud.querySelectorAll('.leZone')){for(const event of ['pointerdown','pointerup','click'])z.addEventListener(event,e=>{if(systemActive)e.stopPropagation()});z.onclick=()=>{if(!systemActive)return;const accepted=window.mfLaserEyeChart?.command(z.dataset.zone)??false;commands.push({action:z.dataset.zone,accepted,mode:'system',elapsedMs:Math.round(performance.now())});$('leMessage').textContent=accepted?'Chart moved':'Chart limit or navigation busy'}}
 const touch=$('chartTouch');if(getComputedStyle(touch).position==='static')touch.style.position='relative';touch.append(hud);
 const cursor=document.createElement('div');cursor.id='leCursor';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');document.body.append(cursor);
 $('leStart').onclick=()=>{if(operation==='system'){openSystem();return}if(operation==='instant'&&live){beginNeutral();return}start()};$('leStop').onclick=()=>stop('Camera off');$('leClose').onclick=close;$('leCal').onclick=()=>begin('cal');$('leTest').onclick=()=>begin('test');$('leTarget').onclick=capture;$('leCancel').onclick=()=>{if(instantAcquire){instantAcquire=false;neutral=null;showSetup();status('Neutral setup cancelled');refresh()}else cancel()};$('leArm').onclick=activate;$('leSave').onclick=save;
 $('leOperation').onchange=()=>{if(starting||live||instantActive||systemActive)stop('Mode changed');operation=$('leOperation').value;refresh()};
 $('leMode').onchange=()=>{mode=$('leMode').value;previous=null;disarm();refresh()};
 dlg.addEventListener('cancel',e=>{e.preventDefault();instantAcquire?$('leCancel').click():session?cancel():close()});
 document.addEventListener('pointerdown',e=>{if((guard?.armed||instantActive)&&!dlg.contains(e.target))disarm('Touch input · gaze paused. Tap Eye to re-arm.');},true);
 document.addEventListener('keydown',e=>{if((guard?.armed||instantActive||systemActive)&&(e.key==='Escape'||e.key.startsWith('Arrow')))disarm('Gaze paused. Tap Eye to re-arm.');},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Camera stopped when hidden')});
 window.addEventListener('pagehide',()=>stop('Camera stopped'));
 window.addEventListener('blur',()=>{if(guard?.armed||instantActive)disarm('Window unfocused · gaze paused.')});
 const resize=()=>{if((session||view||instantView)&&!viewportEquivalent(session?.viewport??instantView??view,viewport())){stop('Screen changed — restart and recalibrate');models=null;view=null;cal=[];pairs=[];refresh()}};
 window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);window.addEventListener('orientationchange',()=>{if(live||starting||systemActive){stop('Orientation changed — restart navigation');models=null;view=null;cal=[];pairs=[];refresh()}});
 new MutationObserver(()=>{if(!inChart()&&(live||starting||systemActive)){stop('Exited Chart Labs');if(dlg.open)dlg.close()}}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
 refresh();
}
export async function open(){init();await cssReady;if(!inChart())return;disarm();if(!$('leDialog').open)$('leDialog').showModal();refresh()}
function close(){if(session)cancel();if(starting)stop('Camera request cancelled');disarm();$('leDialog').close();chartNote(live?'Laser Eye paused · tap Eye to resume or stop.':'Laser Eye off · joystick and pinch available.')}
function refresh(){
 if(!initialized)return;
 const precision=operation==='precision',instant=operation==='instant',system=operation==='system';
 $('leInstantSettings').hidden=!instant;$('leCameraSettings').hidden=system;$('leCameraRow').hidden=system;$('lePrecisionModel').hidden=!precision;
 $('leCal').hidden=!precision;$('leTest').hidden=!precision;$('leArm').hidden=!precision;
 $('leStart').textContent=instant?(live?'Re-center & start':'Start Instant'):system?'Open camera-free controls':'Start camera';
 $('leStart').disabled=starting||(precision&&live)||!!session||instantAcquire;
 $('leStop').disabled=!starting&&!live;$('leStop').hidden=system;$('leProfile').disabled=starting||live;
 $('leModeHelp').textContent=instant?'Look left/right to pan, up/down to zoom. Look straight ahead to stop. No dots to tap. A blink freezes movement; look ahead to resume.':precision?'Optional point calibration and separate accuracy check. Dwell 700 ms on a directional control to move.':'No app camera or gaze estimation. Use large arrows with touch, mouse, or device-level eye tracking if supported and enabled.';
 $('leOperation').disabled=starting||!!session||instantAcquire;
 $('leCal').disabled=!fresh()||!!session;$('leTest').disabled=!fresh()||!models||!!session;$('leMode').disabled=!!session;
 const q=qualified();
 $('leArm').disabled=!fresh()||!models||!q.passed||!!session;$('leSave').disabled=!pairs.length&&!commands.length&&!instantStarts;
 $('laserEyeOpen').setAttribute('aria-pressed',String(live||starting||systemActive));
 let info=precision?'Calibration '+cal.length+'/13 · accuracy '+pairs.length+'/12':instant?(instantStarts?'Instant sessions: '+instantStarts+' · chart updates '+instantMoves:'Automatic neutral gaze · no multi-point calibration'):'Camera remains off';
 if(precision&&pairs.length===12){const b=qualify(pairs,'baseline',view.w,view.h),c=qualify(pairs,'candidate',view.w,view.h);info+='\nBaseline median / P90: '+Math.round(b.median)+' / '+Math.round(b.p90)+' px\nAdaptive median / P90: '+Math.round(c.median)+' / '+Math.round(c.p90)+' px\n'+(q.passed?'Selected profile eligible for experimental large-zone controls.':'Accuracy gate not met — recalibrate, try the other model or use joystick.')+' (P90 ≤ '+Math.round(q.max)+' px; median ≤ '+Math.round(q.medianMax)+' px)'}
 if(inference.length)info+='\nMedian model inference '+Math.round(median(inference))+' ms · not total gaze latency';
 $('leMetrics').textContent=info;
}
function disarm(reason){guard=null;previous=null;instantAcquire=false;instantActive=false;systemActive=false;instantBase=null;instantView=null;relative=null;neutral=null;missingAt=null;window.mfLaserEyeChart?.finish?.();if(!initialized)return;$('leHud').hidden=true;$('leHud').classList.remove('leSystem');$('leHud').setAttribute('aria-hidden','true');for(const z of $('leHud').querySelectorAll('.leZone'))z.tabIndex=-1;$('leCursor').hidden=true;for(const z of $('leHud').querySelectorAll('.leZone')){z.classList.remove('active');z.style.removeProperty('--progress')}if(reason)chartNote(reason);$('laserEyeOpen').setAttribute('aria-pressed',String(live||starting))}
async function loadModel(){
 if(detector)return detector;
 if(!modelJob)modelJob=(async()=>{let lib;try{lib=await import(SDK+'/vision_bundle.mjs')}catch{lib=await import(SDK+'/vision_bundle.js')}const Resolver=lib.FilesetResolver??lib.default?.FilesetResolver,Landmarker=lib.FaceLandmarker??lib.default?.FaceLandmarker;if(!Resolver||!Landmarker)throw Error('Model SDK unavailable');const files=await Resolver.forVisionTasks(SDK+'/wasm');return Landmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,minFaceDetectionConfidence:.55,minFacePresenceConfidence:.55,minTrackingConfidence:.55})})().then(m=>detector=m).catch(e=>{modelJob=null;throw e});
 return modelJob;
}
async function start(){
 if(starting||live||!inChart())return;
 if(!isSecureContext||!navigator.mediaDevices?.getUserMedia){status('Camera unavailable');$('leInstruction').textContent='Open this HTTPS preview in a full Chrome or Safari tab.';return}
 const id=++epoch;starting=true;instantMoves=0;instantStarts=0;instantLosses=0;cal=[];pairs=[];commands=[];models=null;view=null;session=null;inference=[];gaps=[];dropped=0;lastGood=-Infinity;previous=null;profile=cameraProfile($('leProfile').value,env);period=profile.period;refresh();status('Requesting camera');$('leInstruction').textContent='Allow your front camera in the browser.';
 try{
   let local;try{local=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:profile.width},height:{ideal:profile.height},frameRate:{ideal:profile.fps,max:30}},audio:false})}catch(e){if(e.name!=='OverconstrainedError')throw e;local=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false})}
   if(id!==epoch||!inChart()){local.getTracks().forEach(t=>t.stop());return}
   stream=local;const video=$('leCamera');video.srcObject=local;video.muted=true;video.playsInline=true;await video.play();if(id!==epoch)return;
   const track=local.getVideoTracks()[0];expectedCamera=track.getSettings?.()||{};deviceInfo={width:expectedCamera.width??null,height:expectedCamera.height??null,profile:profile.name};
   track.addEventListener('ended',()=>{if(id===epoch)stop('Camera disconnected')});
   status('Loading eye model');$('leInstruction').textContent='Downloading the free model. Camera imagery is processed locally.';
   await loadModel();if(id!==epoch||!inChart())return;
   starting=false;live=true;lastVideo=-1;lastTick=0;lastStats=0;lastGood=-Infinity;status('Finding eyes');$('leInstruction').textContent=operation==='instant'?'Look straight at the center.':'Wait for eye signal, then calibrate.';if(operation==='instant'&&$('leDialog').open)beginNeutral();refresh();raf=requestAnimationFrame(loop);
 }catch(e){if(id===epoch){stop('Camera or model unavailable');$('leInstruction').textContent=(e?.name==='NotAllowedError'?'Camera permission denied. Enable it in Chrome or Safari settings.':String(e?.message||e).slice(0,150))+' · Joystick remains available.'}}
}
function stop(reason){
 if(!initialized)return;
 ++epoch;live=starting=false;cancelAnimationFrame(raf);raf=0;stream?.getTracks().forEach(t=>t.stop());stream=null;const v=$('leCamera');v.pause();v.srcObject=null;session=null;lastGood=-Infinity;disarm(reason);showSetup();status(reason);$('leInstruction').textContent='Camera is stopped. Start again for a new session.';refresh();
}
function beginNeutral(){
 if(!live||operation!=='instant'||!$('leDialog').open)return;
 disarm();instantAcquire=true;neutral=null;instantView=viewport();$('leDialog').classList.add('leCapturing');$('leSetup').hidden=true;$('leCapture').hidden=false;
 $('leTargetTitle').textContent='Instant Laser Eye';$('leTarget').style.left='50vw';$('leTarget').style.top='50dvh';$('leTarget').className='neutral';$('leTarget').disabled=true;
 $('leCaptureNote').textContent='Look straight at the center. No tapping needed…';refresh();
}
function openSystem(){
 if(operation!=='system'||!inChart())return;
 if(live||starting)stop('Camera off');disarm();$('leDialog').close();
 if(!window.mfLaserEyeChart?.ready()){chartNote('Open normal chart navigation (Joystick or Pinch), then tap Eye.');return}
 systemActive=true;$('leHud').hidden=false;$('leHud').classList.add('leSystem');$('leHud').setAttribute('aria-hidden','false');for(const z of $('leHud').querySelectorAll('.leZone'))z.tabIndex=0;
 $('leMessage').textContent='Camera off';chartNote('Large chart controls · works with touch or device eye-pointer clicks.');refresh();
}
function activateInstant(base){
 if(!instantAcquire||!$('leDialog').open)return;
 instantAcquire=false;neutral=null;instantBase=base;instantView=viewport();relative=newRelativeState();showSetup();$('leDialog').close();
 if(!window.mfLaserEyeChart?.ready()){disarm('Choose Joystick or Pinch before starting Instant Laser Eye.');return}
 instantActive=true;instantStarts++;$('leHud').hidden=false;$('leMessage').textContent='Look ahead';chartNote('Instant Laser Eye · look left/right to pan, up/down to zoom.');refresh();
}
function showSetup(){$('leDialog').classList.remove('leCapturing');$('leCapture').hidden=true;$('leSetup').hidden=false}
function begin(kind){
 if(operation!=='precision'||!fresh()||kind==='test'&&!models)return;disarm();
 if(kind==='cal'){cal=[];models=null;view=null;pairs=[]}else pairs=[];
 session={kind,targets:kind==='cal'?CAL:TEST,i:0,viewport:viewport(),capturing:false};$('leDialog').classList.add('leCapturing');$('leSetup').hidden=true;$('leCapture').hidden=false;showTarget();
}
function showTarget(){
 const s=session,t=s.targets[s.i],target=$('leTarget');target.style.left=t[0]*100+'vw';target.style.top=t[1]*100+'dvh';target.className='';target.disabled=false;target.setAttribute('aria-label','Capture target '+(s.i+1));$('leTargetTitle').textContent=(s.kind==='cal'?'Calibrate ':'Accuracy ')+(s.i+1)+' / '+s.targets.length;$('leCaptureNote').textContent='Look at the dot, tap it, then keep looking.';s.capturing=false;
}
function capture(){const s=session;if(!s||s.capturing||!fresh())return;const r=$('leTarget').getBoundingClientRect();s.point={x:(r.left+r.width/2)/s.viewport.w,y:(r.top+r.height/2)/s.viewport.h};s.samples=[];s.base=[];s.candidate=[];s.bp=null;s.cp=null;s.prevTime=0;s.begin=performance.now()+300;s.end=s.begin+profile.sampleMs;s.capturing=true;$('leTarget').className='sampling';$('leCaptureNote').textContent='Hold your gaze on the dot…'}
function finish(){
 const s=session;if(!s?.capturing)return;s.capturing=false;
 const f=s.kind==='cal'?stableSamples(s.samples):summarizeSamples(s.samples);
 const pair=s.kind==='test'?pairedTarget(s.base,s.candidate,s.point,s.viewport.w,s.viewport.h):null;
 if(!f||(s.kind==='test'&&!pair)){$('leTarget').className='';$('leCaptureNote').textContent='Not enough steady frames. Keep looking and tap to retry.';return}
 if(s.kind==='cal')cal.push({...s.point,f});else pairs.push(pair);
 if(++s.i<s.targets.length){showTarget();return}
 session=null;showSetup();
 if(s.kind==='cal'){const baseline=fit(cal.slice(0,9)),candidate=fit(cal);if(baseline&&candidate){models={baseline,candidate};view=s.viewport;status('Calibration complete');$('leInstruction').textContent='Run the twelve separate accuracy targets.'}else{cal=[];status('Calibration did not resolve eye movement');$('leInstruction').textContent='Try again with a steady phone and good lighting.'}}
 else{status('Accuracy check complete');$('leInstruction').textContent=qualified().passed?'Ready to test on Chart Labs.':'Try recalibration or switch the tracking model.'}
 refresh();
}
function cancel(){if(session?.kind==='cal'){cal=[];models=null;view=null}pairs=[];session=null;showSetup();status('Test cancelled');refresh()}
function activate(){
 if(!fresh()||!qualified().passed||!viewportEquivalent(view,viewport()))return;
 $('leDialog').close();
 if(!window.mfLaserEyeChart?.ready()){chartNote('Open normal chart navigation (Joystick or Pinch), then tap Eye to arm.');status('Chart not ready');return}
 guard=initialArm();previous=null;filterAt=0;$('leHud').hidden=false;$('leMessage').textContent='Look at chart center';chartNote('Laser Eye armed · look at center, then dwell 700 ms on an arrow.');
}
function loop(now){
 if(!live)return;raf=requestAnimationFrame(loop);
 if(!inChart()){stop('Exited Chart Labs');return}
 if(instantActive&&(!window.mfLaserEyeChart?.ready()||!viewportEquivalent(instantView,viewport()))){disarm('Instant gaze paused · tap Eye to re-center.')}
 if(instantActive&&now-lastGood>MAX_GAP_MS){window.mfLaserEyeChart?.finish?.();relative=newRelativeState();missingAt??=now;$('leMessage').textContent='Eye signal paused';if(now-missingAt>1000){instantLosses++;disarm('Eye signal lost · tap Eye to re-center.');}}
 if(guard?.armed&&(!window.mfLaserEyeChart?.ready()||now-lastGood>MAX_GAP_MS)){disarm('Gaze paused · chart or eye signal interrupted. Tap Eye to re-arm.')}
 if(session?.capturing&&now>=session.end)finish();
 if(now-lastTick<period)return;lastTick=now;
 const video=$('leCamera');if(video.readyState<2||video.currentTime===lastVideo){if(now-lastGood>MAX_GAP_MS){status('Waiting for fresh eye frames');refresh()}return}
 lastVideo=video.currentTime;let sample,started=performance.now(),done;
 try{const result=detector.detectForVideo(video,started);done=performance.now();const elapsed=done-started;inference.push(elapsed);if(inference.length>500)inference.shift();period=nextPeriod(period,elapsed,profile.period);sample=extract(result.faceLandmarks?.[0],video.videoWidth/video.videoHeight)}catch(e){stop('Tracking error');$('leInstruction').textContent=String(e?.message||e).slice(0,120);return}
 if(!sample||done-started>MAX_SAMPLE_AGE_MS){dropped++;if(instantAcquire){neutral=null;$('leCaptureNote').textContent='Waiting for clear, open eyes. Look at the center.';}else if(instantActive){window.mfLaserEyeChart?.finish?.();relative=newRelativeState();missingAt??=done;$('leMessage').textContent='Blink / signal paused';if(done-missingAt>1000){instantLosses++;disarm('Eye signal lost · tap Eye to re-center.');}}else disarm('Eyes lost or frame too slow · gaze paused. Tap Eye to re-arm.');lastGood=-Infinity;status('Waiting for steady open eyes');refresh();return}
 const old=lastGood;lastGood=started;if(Number.isFinite(old)){gaps.push(started-old);if(gaps.length>500)gaps.shift()}
 if(done-lastStats>700||!Number.isFinite(old)){lastStats=done;status('Eyes detected');refresh()}
 if(instantAcquire){
   if(!viewportEquivalent(instantView,viewport())){instantView=viewport();neutral=null}
   neutral=collectNeutral(neutral,sample.features,started);$('leCaptureNote').textContent=neutral.progress>0?'Look straight ahead… '+Math.round(neutral.progress*100)+'%':'Look straight at the dot. No tapping needed.';
   if(neutral.base)activateInstant(neutral.base);
   return;
 }
 if(instantActive){
   if(missingAt!==null){relative=newRelativeState();missingAt=null;}
   relative=relativeStep(relative,instantBase,sample.features,started,{sensitivity:$('leSensitivity').value,reverseX:$('leReverseX').checked,reverseY:$('leReverseY').checked});
   if(relative.invalid){instantLosses++;disarm('Head position changed · tap Eye to re-center.');return}
   const {x,y,dt}=relative,active=x||y;
   if(active&&dt&&window.mfLaserEyeChart?.steer(x,y,dt))instantMoves++;
   else if(!active)window.mfLaserEyeChart?.finish?.();
   $('leMessage').textContent=!relative.ready?'Look straight ahead':active?'Eye steering':'Look left/right/up/down';
   for(const z of $('leHud').querySelectorAll('.leZone')){const a={left:-x,right:x,in:y,out:-y}[z.dataset.zone];z.classList.toggle('active',a>0);z.style.setProperty('--progress',Math.round(Math.max(0,a)*100)+'%')}
   return;
 }
 if(session?.capturing&&started>=session.begin&&started<session.end){
   const s=session;s.samples.push(sample.features);
   if(s.kind==='test'){const b=predict(models.baseline,sample.features),c=predict(models.candidate,sample.features);if(b&&c){const dt=started-s.prevTime;s.bp=smooth(s.bp,b,dt);s.cp=adaptiveSmooth(s.cp,c,dt);s.prevTime=started;s.base.push(s.bp);s.candidate.push(s.cp)}}
 }
 if(!guard?.armed||!models)return;
 if(!viewportEquivalent(view,viewport())){disarm('Viewport changed · recalibrate.');return}
 const p=predict(models[mode],sample.features);if(!p){disarm('Unreliable gaze · paused.');return}
 previous=(mode==='baseline'?smooth:adaptiveSmooth)(previous,p,started-filterAt);filterAt=started;
 const zones=[...$('leHud').querySelectorAll('.leZone')];const rects=zones.map(z=>{const r=z.getBoundingClientRect();return {zone:z.dataset.zone,left:r.left,right:r.right,top:r.top,bottom:r.bottom,visible:r.width>=48&&r.height>=44&&!$('leHud').hidden}});
 const zone=hitZone(previous,rects,innerWidth,innerHeight);
 // Reject extrapolation and overlap rather than treating either as a neutral reset.
 if(zone===undefined||hitZone(p,rects,innerWidth,innerHeight)!==zone){if(zone===undefined||p.x<0||p.x>1||p.y<0||p.y>1){disarm('Gaze outside calibration · paused.');return}
   // During a fast saccade, discard dwell progress; never count conflicting raw & filtered regions.
   guard={...initialArm(),last:started};return;
 }
 guard=advance(guard,zone,started,done,window.mfLaserEyeChart?.ready());
 if(!guard.armed){disarm('Gaze sample interrupted · paused.');return}
 const cursor=$('leCursor');cursor.hidden=false;cursor.style.transform='translate3d('+previous.x*innerWidth+'px,'+previous.y*innerHeight+'px,0) translate(-50%,-50%)';
 for(const z of zones){const active=guard.zone===z.dataset.zone&&guard.ready;z.classList.toggle('active',active);z.style.setProperty('--progress',active?Math.round(guard.progress*100)+'%':'0%')}
 $('leMessage').textContent=!guard.ready?'Look at center':zone?'Hold gaze':'Choose an arrow';
 if(guard.fire){const action=guard.fire,accepted=window.mfLaserEyeChart.command(action);commands.push({action,accepted,mode,elapsedMs:Math.round(done),inferenceMs:Math.round(done-started)});$('leMessage').textContent=accepted?'Moved · look away':'Chart limit · look away';}
}
function save(){
 const data={schema:'chart-labs-laser-eye-v2',operation,instant:{sessions:instantStarts,chartUpdates:instantMoves,losses:instantLosses,sensitivity:$('leSensitivity').value,reverseHorizontal:$('leReverseX').checked,reverseVertical:$('leReverseY').checked},model:'MediaPipe Face Landmarker 0.10.21 + V3 ridge calibration',date:new Date().toISOString(),device:deviceInfo,viewport:view,mode,calibrationCount:cal.length,pairedAccuracy:pairs,baseline:qualify(pairs,'baseline',view?.w,view?.h),candidate:qualify(pairs,'candidate',view?.w,view?.h),commands,medianInferenceMs:inference.length?median(inference):null,p90InferenceMs:quantile(inference,.9),p90FrameGapMs:quantile(gaps,.9),discardedFrames:dropped,notes:'User fixation, not independently verified. Sensor-to-display latency and accessibility not validated. No video, landmarks or calibration coefficients exported.'};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='chart-labs-laser-eye-results.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
