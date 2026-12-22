import {facePose,motionVector,step,emptyIntent} from './face-joystick-core.mjs';
import {faceTurboVector,freshControl,renderStep} from './face-turbo-core.mjs';
import {W,H,ZIP_SHA,MAX_AGE,selectCrop,eyeDirection,newIntent,updateEyeIntent} from './eyenet-core.mjs';
const SDK='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',FACE_MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const $=s=>document.getElementById(s),chart=()=>window.mfLaserEyeChart,inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
const angle=()=>screen.orientation?.angle??window.orientation??0;
let made=false,cssReady,epoch=0,mode='off',stream=null,detector=null,raf=0,timer=0,lastFrame=-1,lastTick=-Infinity,lastSignal=-Infinity,lastSensor=-Infinity,intent=emptyIntent(),moving=false,stats=null,detectorTimes=[],motionTimes=[],lastMessage='',period=45,orientation=0,lastRender=-Infinity,renderCost=0,renderIntervals=[];
let eyeWorker=null,eyeCtx=null,eyePending=null,eyeSeq=0,eyeSide=null,eyeChoice=null,eyeIntent=newIntent(),eyeCenter=null,eyeLastFace=-Infinity,eyeLastPred=null,eyeMs=[],eyeAge=[],eyeStale=0;
const activeMode=()=>mode==="face"||mode==="motion"||mode==="eyenet";
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
function tell(s){if(lastMessage!==s){lastMessage=s;$('fjMessage').textContent=s}}
function note(s){$('chartToolStatus').textContent=s}
function status(s){$('fjStatus').textContent=s}
function settings(){return{sensitivity:$('fjSensitivity').value,reverseX:$('fjReverseX').checked,reverseY:$('fjReverseY').checked,cameraSide:innerWidth>innerHeight?(angle()===270?'right':'left'):'top'}}
function sync(){$('enStart').disabled=mode!=='off';$('enEye').disabled=mode!=='off';$('fjFace').disabled=mode!=='off';$('fjMotion').disabled=mode!=='off';$('fjExport').disabled=!stats;$('laserEyeOpen').setAttribute('aria-pressed',String(mode!=='off'))}
function init(){
 if(made)return;made=true;const link=document.createElement('link');link.rel='stylesheet';link.href='/laser-eye.css?v=7';cssReady=new Promise((r,j)=>{link.onload=r;link.onerror=j});document.head.append(link);
 const d=document.createElement('dialog');d.id='leDialog';d.setAttribute('aria-labelledby','fjTitle');d.innerHTML=`
 <header><h2 id="fjTitle">Hands-free Navigation</h2><button id="fjClose" aria-label="Close navigation">×</button></header>
 <section class="enPanel"><strong>EyeNet Laser Eye</strong><p>New pre-trained AI works from a crop of one eye, not a pupil calibration. Keep your dominant eye visible.</p><label>Eye <select id="enEye"><option value="auto">Auto · clearer eye</option><option value="right">My right eye</option><option value="left">My left eye</option></select></label><button id="enStart" class="lePrimary">Start EyeNet</button><p>No required calibration. Optional one-tap center while navigating. First use downloads a 9.3 MB model.</p></section>
 <p><strong>Face Joystick</strong> — turn your head a little to move slowly, farther to accelerate. Raise/lower your chin to zoom.</p>
 <div id="leCameraRow"><div id="fjVideoSlot"><video id="fjVideo" playsinline muted autoplay aria-label="Local camera preview"></video></div><div><strong id="fjStatus" role="status">Camera off</strong><p id="fjDetail">Sensitive progressive steering · local 3D face tracking.</p></div></div>
 <div class="leControls"><button class="lePrimary" id="fjFace">Start face joystick</button><button id="fjMotion">Camera-free motion</button></div>
 <p><strong>Camera-free:</strong> rotate your phone left/right or forward/backward. Hold it still to stop. Uses motion sensors, not your eyes or face.</p>
 <details class="zeAdvanced"><summary>Advanced settings</summary><label>Sensitivity <select id="fjSensitivity"><option value="gentle">Gentle</option><option value="normal">Balanced</option><option selected value="sensitive">Sensitive (default)</option><option value="turbo">Turbo · touch maximum</option></select></label><label>Reverse horizontal <input id="fjReverseX" type="checkbox"></label><label>Reverse vertical <input id="fjReverseY" type="checkbox"></label></details>
 <p id="fjMetrics">No personal pose is recorded or learned.</p><button id="fjExport" disabled>Export performance</button>`;
 document.body.append(d);
 const el=document.createElement('div');el.id='leHud';el.hidden=true;el.setAttribute('aria-hidden','true');el.innerHTML='<span id="fjMessage">Starting</span><div id="fjActiveVideo"></div><div id="fjVector"><b id="fjPuck"></b></div><button id="enCenter" hidden tabindex="-1">Center once</button><button class="leZone" tabindex="-1" data-zone="left" aria-label="Pan left">‹</button><button class="leZone" tabindex="-1" data-zone="right" aria-label="Pan right">›</button><button class="leZone" tabindex="-1" data-zone="in" aria-label="Zoom in">+</button><button class="leZone" tabindex="-1" data-zone="out" aria-label="Zoom out">−</button>';
 const touch=$('chartTouch');if(getComputedStyle(touch).position==='static')touch.style.position='relative';touch.append(el);
 $('enStart').onclick=()=>startCamera('eyenet');$('enCenter').onclick=()=>{if(mode!=='eyenet')return;const now=performance.now();if(!eyeLastPred||now-eyeLastPred.time>500||now-eyeLastFace>220){tell('Wait for a clear eye signal');return}eyeCenter={...eyeLastPred.pred};clearMotion();tell('Eye center set for this session')};for(const type of ['pointerdown','pointerup','click'])$('enCenter').addEventListener(type,e=>e.stopPropagation());$('fjFace').onclick=()=>startCamera('face');$('fjMotion').onclick=startMotion;$('fjClose').onclick=()=>{stop('Stopped');d.close()};$('fjExport').onclick=save;
 d.addEventListener('cancel',e=>{e.preventDefault();stop('Stopped');d.close()});
 document.addEventListener('pointerdown',e=>{if(activeMode()&&!d.contains(e.target)&&!e.target.closest?.('#enCenter'))stop('Manual input · hands-free stopped')},true);
 document.addEventListener('keydown',e=>{if(mode!=='off'&&(e.key==='Escape'||e.key.startsWith('Arrow')))stop('Hands-free stopped')},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Stopped while hidden')});
 window.addEventListener('pagehide',()=>stop('Page exited'));window.addEventListener('blur',()=>{if(activeMode())stop('Stopped while unfocused')});
 window.addEventListener('orientationchange',()=>{if(mode!=='off')stop('Orientation changed · restart')});
 new MutationObserver(()=>{if(!inChart()&&mode!=='off'){stop('Exited Chart Labs');if(d.open)d.close()}}).observe(document.body,{attributes:true,attributeFilter:['data-view']});const cv=document.createElement('canvas');cv.width=W;cv.height=H;eyeCtx=cv.getContext('2d',{willReadFrequently:true});sync();
}
export async function open(){init();await cssReady;if(!inChart())return;if(mode!=='off')stop('Stopped');if(!$('leDialog').open)$('leDialog').showModal();sync()}
function clearMotion(){intent=emptyIntent();eyeIntent=newIntent();lastRender=-Infinity;if(moving){moving=false;chart()?.finish?.()}paint(0,0)}
function paint(x,y){if(!made)return;for(const z of $('leHud').querySelectorAll('.leZone')){const val={left:-x,right:x,in:y,out:-y}[z.dataset.zone];z.classList.toggle('active',val>0);z.style.setProperty('--progress',Math.round(Math.max(0,val)*100)+'%')}$('fjPuck').style.translate=`${x*10}px ${-y*10}px`}
function stop(reason){if(!made)return;++epoch;mode='off';eyeWorker?.terminate();eyeWorker=null;eyePending=null;eyeLastPred=null;eyeSide=null;$('enCenter').hidden=true;$('enCenter').tabIndex=-1;$('leHud').setAttribute('aria-hidden','true');cancelAnimationFrame(raf);clearTimeout(timer);window.removeEventListener('devicemotion',sensor);clearMotion();stream?.getTracks().forEach(t=>t.stop());stream=null;try{detector?.close?.()}catch{}detector=null;const v=$('fjVideo');v.pause();v.srcObject=null;$('fjVideoSlot').append(v);$('leHud').hidden=true;status(reason);$('fjDetail').textContent='Camera off. Start either mode when ready.';note(reason+' · joystick & pinch available');metrics();sync()}
function fail(reason){stop('Unavailable');$('fjDetail').textContent=String(reason).slice(0,220);if(inChart()&&!$('leDialog').open)$('leDialog').showModal()}
function begin(which){const id=++epoch;mode='starting';stats={mode:which,frames:0,moves:0,missing:0,stale:0,valid:0,startedAt:new Date().toISOString()};detectorTimes=[];motionTimes=[];renderIntervals=[];eyeMs=[];eyeAge=[];eyeStale=0;eyeCenter=null;eyeLastPred=null;eyePending=null;eyeLastFace=-Infinity;eyeIntent=newIntent();renderCost=0;lastRender=-Infinity;intent=emptyIntent();sync();return id}
function activate(which){mode=which;orientation=angle();lastFrame=-1;lastTick=lastSignal=lastSensor=lastRender=-Infinity;lastMessage='';$('leDialog').close();if(!chart()?.ready()){fail('Chart is busy. Select joystick or pinch then restart.');return false}$('leHud').hidden=false;$('fjActiveVideo').hidden=which==='motion';if(which!=='motion')$('fjActiveVideo').append($('fjVideo'));$('enCenter').hidden=which!=='eyenet';$('enCenter').tabIndex=which==='eyenet'?0:-1;$('leHud').setAttribute('aria-hidden',String(which!=='eyenet'));tell(which==='eyenet'?'Finding one eye':which==='face'?'Finding face':'Rotate phone to steer');status(which==='eyenet'?'EyeNet running':which==='face'?'Face joystick running':'Motion joystick running · camera off');note(which==='eyenet'?'EyeNet · no required calibration':which==='face'?'Progressive face joystick · no calibration':'Motion joystick · camera off');sync();raf=requestAnimationFrame(loop);return true}
async function loadDetector(){const lib=await import(SDK+'/vision_bundle.mjs'),files=await lib.FilesetResolver.forVisionTasks(SDK+'/wasm');return lib.FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,minFaceDetectionConfidence:.35,minFacePresenceConfidence:.35,minTrackingConfidence:.4,outputFacialTransformationMatrixes:true})}
async function startCamera(which){
 if(mode!=='off'||!inChart())return;if(!isSecureContext||!navigator.mediaDevices?.getUserMedia){status('Camera unavailable');return}
 const id=begin(which);eyeChoice=$('enEye').value;eyeSide=null;status('Requesting front camera');try{
 let s;try{s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:which==='eyenet'?960:640},height:{ideal:which==='eyenet'?720:480},frameRate:{ideal:24,max:30}},audio:false})}catch(e){if(e.name!=='OverconstrainedError')throw e;s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false})}
 if(id!==epoch||!inChart()){s.getTracks().forEach(t=>t.stop());return}stream=s;const v=$('fjVideo');v.srcObject=s;v.muted=true;v.playsInline=true;await v.play();if(id!==epoch)return;
 s.getVideoTracks()[0]?.addEventListener('ended',()=>{if(id===epoch)fail('Camera disconnected')});status(which==='eyenet'?'Loading EyeNet and face detector':'Loading face-pose AI');const job=loadDetector().then(d=>{if(id!==epoch){d.close();throw Error('Cancelled')}detector=d;return d});const jobs=which==='eyenet'?[job,loadEyeWorker(id)]:[job];const timeout=new Promise((_,j)=>{timer=setTimeout(()=>j(Error('AI model download timed out')),75000)});await Promise.race([Promise.all(jobs),timeout]);clearTimeout(timer);if(id!==epoch)return;period=which==='eyenet'?62:45;if(activate(which))v.play().catch(()=>{});
 }catch(e){if(id===epoch)fail(e.name==='NotAllowedError'?'Camera permission denied. You can use camera-free motion instead.':e.message)}
}
async function startMotion(){
 if(mode!=='off'||!inChart())return;const E=window.DeviceMotionEvent;if(!E){status('Motion sensors unavailable');return}const id=begin('motion');status('Requesting motion sensor');try{if(typeof E.requestPermission==='function'&&await E.requestPermission()!=='granted')throw Error('Motion permission denied');if(id!==epoch)return;if(!activate('motion'))return;window.addEventListener('devicemotion',sensor);timer=setTimeout(()=>{if(id===epoch&&lastSensor===-Infinity)fail('No rotation sensor reading. Try a full Chrome or Safari tab.')},3500)}catch(e){if(id===epoch)fail(e.message)}
}
function accept(vector,stamp,now,hold){if(!vector){stats.missing++;clearMotion();return false}stats.valid++;lastSignal=now;intent=step(intent,vector,stamp,now,hold);const {x,y,dt}=intent;paint(x,y);if(x||y){const t=performance.now(),accepted=chart().steer(x,y,dt);motionTimes.push(performance.now()-t);if(motionTimes.length>300)motionTimes.shift();if(accepted){moving=true;stats.moves++}tell(accepted?(mode==='face'?'Face steering':'Motion steering'):'Chart limit')}else{if(moving){moving=false;chart().finish()}tell(vector.x||vector.y?'Detecting direction':'Neutral · chart still')}return true}
function sensor(e){if(mode!=='motion'||!inChart()||!chart()?.ready())return;const now=performance.now();if(now-lastSensor<16)return;const v=motionVector(e.rotationRate,angle(),{...settings(),sensitivity:'normal'});if(!v){clearMotion();tell('Rotation sensor unavailable');return}lastSensor=now;stats.frames++;accept(v,now,now,35)}
function sampleFace(now){
 if(now-lastTick<period)return;lastTick=now;const v=$('fjVideo');
 if(v.paused||v.readyState<2){clearMotion();tell('Camera waiting');return}
 if(v.currentTime===lastFrame){if(now-lastSignal>500){clearMotion();tell('Camera frames paused')}return}
 lastFrame=v.currentTime;const stamp=performance.now();
 try{const r=detector.detectForVideo(v,stamp),after=performance.now(),cost=after-stamp;
 stats.frames++;detectorTimes.push(cost);if(detectorTimes.length>300)detectorTimes.shift();
 period=Math.max(37,Math.min(130,period*.85+Math.max(37,cost*1.5)*.15));
 if(cost>160){stats.stale++;clearMotion();tell('Face processing slow · paused');return}
 const f=r.faceLandmarks?.[0];if(!f){stats.missing++;clearMotion();tell('Face not found · face camera');return}
 const p=facePose(r.facialTransformationMatrixes?.[0],f,v.videoWidth,v.videoHeight);
 if(!p){stats.missing++;clearMotion();tell('Face angle or distance out of range');return}
 const vector=faceTurboVector(p,settings());if(!vector){stats.missing++;clearMotion();return}
 stats.valid++;lastSignal=after;intent=step(intent,vector,stamp,after,35);
 if(!intent.x&&!intent.y){if(moving){moving=false;chart().finish()}tell(vector.x||vector.y?'Detecting direction':'Neutral · chart still')}
 paint(intent.x,intent.y);
 }catch(e){fail(e.message||'Face tracking error')}
}
function renderFace(now){
 if(mode!=='face')return;
 if(!freshControl(now,lastSignal,period)){if(moving){clearMotion();tell('Signal paused')}return}
 if(!intent.x&&!intent.y){lastRender=now;return}
 if(!Number.isFinite(lastRender)){lastRender=now;return}
 const dt=renderStep(now,lastRender,renderCost>9?30:15);if(!dt)return;
 const gap=now-lastRender;lastRender=now;const t=performance.now();
 const accepted=chart()?.faceSteer(intent.x,intent.y,dt,settings().sensitivity);
 const cost=performance.now()-t;renderCost=renderCost*.82+cost*.18;
 if(accepted){moving=true;stats.moves++;motionTimes.push(cost);renderIntervals.push(gap);if(motionTimes.length>300)motionTimes.shift();if(renderIntervals.length>300)renderIntervals.shift()}
 tell(accepted?'Face steering':'Chart limit');
}
function loop(now){
 if(!activeMode())return;raf=requestAnimationFrame(loop);
 if(!inChart()||!chart()?.ready()||angle()!==orientation){stop('Chart changed · stopped');return}
 if(mode==='motion'){if(now-lastSignal>220&&moving){clearMotion();tell('Signal paused')}return}
 // Always process a due camera frame before rendering, so loss/neutral immediately stops motion.
 if(mode==='eyenet'){sampleEye(now);renderEye(performance.now());return}sampleFace(now);renderFace(performance.now());
}

function metrics(){if(!stats)return;const fmt=x=>x===null?'—':Math.round(x)+' ms';$('fjMetrics').textContent=`${stats.mode} · ${stats.valid}/${stats.frames} valid readings · ${stats.moves} chart updates · median face processing ${fmt(median(detectorTimes))} · median chart update ${fmt(median(motionTimes))} · render interval ${fmt(median(renderIntervals))}${stats.mode==='eyenet'?' · EyeNet inference '+fmt(median(eyeMs))+' · stale '+eyeStale:''}`}
function save(){if(!stats)return;const x={schema:'eyenet-laser-eye-v7',...stats,medianDetectorMs:median(detectorTimes),medianChartUpdateMs:median(motionTimes),medianRenderIntervalMs:median(renderIntervals),medianEyeInferenceMs:median(eyeMs),medianEyePipelineMs:median(eyeAge),eyeStale,sensitivity:$('fjSensitivity').value,notes:'No face images, landmarks, angles, motion samples or personal neutral pose saved.'};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(x,null,2)],{type:'application/json'}));a.download='face-joystick-performance.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

function loadEyeWorker(id){
 return new Promise((resolve,reject)=>{
  eyeWorker=new Worker('/eyenet-worker.mjs',{type:'module',name:'eyenet'});
  eyeWorker.onerror=e=>{if(id!==epoch)return;if(mode==='starting')reject(Error(e.message||'EyeNet worker failed'));else fail(e.message||'EyeNet worker failed')};
  eyeWorker.onmessage=e=>{if(id!==epoch)return;const d=e.data??{};if(d.type==='progress')status(d.stage);else if(d.type==='ready'){if(d.sha!==ZIP_SHA)reject(Error('EyeNet identity mismatch'));else resolve()}else if(d.type==='error'){if(mode==='starting')reject(Error(d.message));else fail(d.message)}else if(d.type==='result')handleEye(d,id)};
  eyeWorker.postMessage({type:'init'});
 });
}
function signalLost(message){if(eyePending)eyePending.invalid=true;eyeLastFace=-Infinity;eyeLastPred=null;clearMotion();tell(message)}
function sampleEye(now){
 // Keep checking visibility during inference, but avoid CPU contention from running
 // the face detector at full rate while the eye network is busy.
 if(now-lastTick<(eyePending?Math.max(period,115):period))return;lastTick=now;const v=$('fjVideo');
 if(v.paused||v.readyState<2){signalLost('Camera waiting');return}
 if(v.currentTime===lastFrame){if(now-eyeLastFace>230)signalLost('Camera frames paused');return}lastFrame=v.currentTime;
 if(eyePending&&now-eyePending.stamp>2000){fail('EyeNet model too slow on this device');return}
 const stamp=performance.now();
 try{const r=detector.detectForVideo(v,stamp),after=performance.now(),cost=after-stamp;stats.frames++;detectorTimes.push(cost);if(detectorTimes.length>300)detectorTimes.shift();period=Math.max(62,Math.min(145,period*.85+Math.max(62,cost*1.7)*.15));
 if(cost>180){stats.stale++;signalLost('Eye detection slow');return}
 const crop=selectCrop(r.faceLandmarks?.[0],v.videoWidth,v.videoHeight,eyeSide??eyeChoice);
 if(!crop){stats.missing++;signalLost(eyeSide?eyeSide+' eye not visible':'Finding a clear eye');return}
 if(!eyeSide)eyeSide=crop.side;stats.valid++;eyeLastFace=after;
 if(eyePending)return;
 eyeCtx.fillStyle='black';eyeCtx.fillRect(0,0,W,H);eyeCtx.drawImage(v,crop.x,crop.y,crop.w,crop.h,0,0,W,H);
 const bytes=eyeCtx.getImageData(0,0,W,H).data;eyePending={id:++eyeSeq,stamp,invalid:false};eyeWorker.postMessage({type:'frame',id:eyePending.id,side:eyeSide,rgba:bytes.buffer},[bytes.buffer]);
 }catch(e){fail(e.message||'EyeNet camera processing failed')}
}
function handleEye(d,id){
 if(id!==epoch||mode!=='eyenet'||!eyePending||eyePending.id!==d.id)return;
 const pending=eyePending;eyePending=null;const now=performance.now(),age=now-pending.stamp;
 eyeMs.push(d.ms);eyeAge.push(age);if(eyeMs.length>300)eyeMs.shift();if(eyeAge.length>300)eyeAge.shift();
 if(pending.invalid||age>MAX_AGE||now-eyeLastFace>220){eyeStale++;clearMotion();tell('Eye signal paused');return}
 if(!d.pred){clearMotion();tell('Eye angle out of range');return}
 eyeLastPred={pred:d.pred,time:now};lastSignal=now;
 // Eye mode defaults to balanced angular deadzone even while face mode is sensitive.
 const q=settings();const v=eyeDirection(d.pred,{...q,sensitivity:q.sensitivity==='sensitive'?'normal':q.sensitivity},eyeCenter);
 eyeIntent=updateEyeIntent(eyeIntent,v,pending.stamp,now);
 if(!eyeIntent.x&&!eyeIntent.y){if(moving){moving=false;chart().finish()}tell(v?.x||v?.y?'Detecting eye direction':'Neutral · chart still')}
 paint(eyeIntent.x,eyeIntent.y);
}
function renderEye(now){
 if(mode!=='eyenet')return;
 if(now-eyeLastFace>220||now-lastSignal>Math.min(620,Math.max(280,(median(eyeAge)??180)*1.9+100))){if(moving){clearMotion();tell('Eye signal paused')}return}
 if(!eyeIntent.x&&!eyeIntent.y){lastRender=now;return}
 if(!Number.isFinite(lastRender)){lastRender=now;return}
 const dt=renderStep(now,lastRender,renderCost>9?30:15);if(!dt)return;
 const gap=now-lastRender;lastRender=now;const t=performance.now(),accepted=chart()?.steer(eyeIntent.x,eyeIntent.y,dt),cost=performance.now()-t;
 renderCost=renderCost*.82+cost*.18;if(accepted){moving=true;stats.moves++;motionTimes.push(cost);renderIntervals.push(gap);if(motionTimes.length>300)motionTimes.shift();if(renderIntervals.length>300)renderIntervals.shift()}
 tell(accepted?'EyeNet steering':'Chart limit');
}
