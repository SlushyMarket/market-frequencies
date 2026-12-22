import {cameraProfile,median,quantile} from './laser-eye-core.mjs';
import {MODEL_SHA256,INPUT_SIZE,MAX_AGE,direction,stepIntent,initialIntent,faceCrop,eyesVisible} from './laser-eye-zero-core.mjs';
const SDK='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',FACE_MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const $=s=>document.getElementById(s),chart=()=>window.mfLaserEyeChart,inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
const viewport=()=>({w:innerWidth,h:innerHeight,dpr:devicePixelRatio,scale:visualViewport?.scale??1});
const env={mobile:matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1,cores:navigator.hardwareConcurrency||0};
let made=false,cssReady,epoch=0,starting=false,active=false,system=false,stream=null,detector=null,worker=null,raf=0,pending=null,seq=0,view=null,lastFrame=-1,lastTick=0,lastGood=-Infinity,state=initialIntent(),moving=false,ctx=null,readyTimer=null,stats=null,profile=null,detectorMs=[],inferenceMs=[],totalMs=[],lastHud='',motionStart=0,failed=false;
function status(s){if($('zeStatus').textContent!==s)$('zeStatus').textContent=s}
function note(s){if($('chartToolStatus'))$('chartToolStatus').textContent=s}
function hud(s){if(lastHud!==s){lastHud=s;$('leMessage').textContent=s}}
function sync(){
 $('zeStart').disabled=starting||active;$('zeStop').disabled=!starting&&!active&&!system;$('zeCameraFree').disabled=starting||active;
 $('zeProfile').disabled=starting||active;$('zeSave').disabled=!stats||!stats.modelVerified;$('laserEyeOpen').setAttribute('aria-pressed',String(starting||active||system));
}
function init(){
 if(made)return;made=true;
 const link=document.createElement('link');link.rel='stylesheet';link.href='/laser-eye.css?v=3';cssReady=new Promise((r,j)=>{link.onload=r;link.onerror=j});document.head.append(link);
 const d=document.createElement('dialog');d.id='leDialog';d.setAttribute('aria-labelledby','zeTitle');d.innerHTML=`
 <header><h2 id="zeTitle">Zero-Cal Laser Eye</h2><button id="zeClose" aria-label="Close Laser Eye">×</button></header>
 <p>Use your eyes to pan and zoom. A pre-trained AI estimates gaze directly — no calibration, no neutral-gaze hold, and no dots to tap.</p>
 <div id="leCameraRow"><video id="zeVideo" playsinline muted autoplay aria-label="Local camera preview"></video><div><strong id="zeStatus" role="status">Camera off</strong><p id="zeDetail">Start the front camera once. Images never leave this device.</p></div></div>
 <div class="zeMode"><strong>Pre-trained MobileGaze</strong><small>2.95 MB model · local ONNX inference · experimental</small></div>
 <div class="leControls"><button id="zeStart" class="lePrimary">Start AI gaze</button><button id="zeStop" disabled>Stop camera</button></div>
 <details class="zeAdvanced"><summary>Advanced settings</summary><label>Sensitivity <select id="zeSensitivity"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option></select></label>
 <label>Camera profile <select id="zeProfile"><option value="auto">Automatic</option><option value="light">Light</option><option value="detail">Detail</option></select></label>
 <label>Reverse horizontal <input id="zeReverseX" type="checkbox"></label><label>Reverse vertical <input id="zeReverseY" type="checkbox"></label>
 </details>
 <p>Look left/right to pan and up/down to zoom. Look near the middle to stop. Unstable estimates or lost eyes stop motion automatically. Tap Eye to stop or change settings.</p>
 <div class="leControls"><button id="zeCameraFree">Camera-free arrows</button><button id="zeSave" disabled>Export results</button></div>
 <p id="zeMetrics">Camera permission required for independent eye tracking.</p>`;
 document.body.append(d);
 const el=document.createElement('div');el.id='leHud';el.hidden=true;el.setAttribute('aria-hidden','true');el.innerHTML='<span id="leMessage">Starting AI</span><button class="leZone" type="button" tabindex="-1" data-zone="left" aria-label="Pan to older candles">‹<small>OLDER</small></button><button class="leZone" type="button" tabindex="-1" data-zone="right" aria-label="Pan to newer candles">›<small>NEWER</small></button><button class="leZone" type="button" tabindex="-1" data-zone="in" aria-label="Zoom in">+<small>ZOOM IN</small></button><button class="leZone" type="button" tabindex="-1" data-zone="out" aria-label="Zoom out">−<small>ZOOM OUT</small></button>';
 const touch=$('chartTouch');if(getComputedStyle(touch).position==='static')touch.style.position='relative';touch.append(el);
 for(const z of el.querySelectorAll('.leZone')){for(const e of ['pointerdown','pointerup','click'])z.addEventListener(e,ev=>{if(system)ev.stopPropagation()});z.onclick=()=>{if(system)hud(chart()?.command(z.dataset.zone)?'Chart moved':'Chart limit or busy')}}
 $('zeStart').onclick=start;$('zeStop').onclick=()=>stop('Camera stopped');$('zeClose').onclick=()=>{stop('Camera stopped');d.close()};$('zeCameraFree').onclick=systemMode;$('zeSave').onclick=save;
 d.addEventListener('cancel',e=>{e.preventDefault();stop('Camera stopped');d.close()});
 document.addEventListener('pointerdown',e=>{if(active&&!d.contains(e.target))stop('Manual input · AI gaze stopped')},true);
 document.addEventListener('keydown',e=>{if((active||system)&&(e.key==='Escape'||e.key.startsWith('Arrow')))stop('AI gaze stopped')},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Camera stopped when hidden')});
 window.addEventListener('pagehide',()=>stop('Page exited'));
 window.addEventListener('blur',()=>{if(active)stop('Camera stopped when unfocused')});
 window.addEventListener('orientationchange',()=>{if(active||starting)stop('Orientation changed · restart AI gaze')});
 const resized=()=>{if(!view)return;const next=viewport();if((view.w>view.h)!==(next.w>next.h)||Math.abs(next.scale-view.scale)>.05){stop('Screen orientation or zoom changed · restart AI gaze');return}view=next;clearMotion()};window.addEventListener('resize',resized);window.visualViewport?.addEventListener('resize',resized);
 new MutationObserver(()=>{if(!inChart()&&(starting||active||system)){stop('Exited Chart Labs');if(d.open)d.close()}}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
 const c=document.createElement('canvas');c.width=c.height=INPUT_SIZE;ctx=c.getContext('2d',{willReadFrequently:true});sync();
}
export async function open(){init();await cssReady;if(!inChart())return;if(active||system||starting)stop('Camera stopped');const d=$('leDialog');if(!d.open)d.showModal();sync()}
function clearMotion(){
 state=initialIntent();
 if(moving){moving=false;chart()?.finish?.()}
 if(made){for(const z of $('leHud').querySelectorAll('.leZone')){z.classList.remove('active');z.style.removeProperty('--progress')}}
}
function stop(reason='Camera stopped'){
 if(!made)return;
 ++epoch;starting=active=system=false;clearTimeout(readyTimer);cancelAnimationFrame(raf);raf=0;pending=null;view=null;clearMotion();worker?.terminate();worker=null;stream?.getTracks().forEach(t=>t.stop());stream=null;
 try{detector?.close?.()}catch{}detector=null;
 const v=$('zeVideo');v.pause();v.srcObject=null;
 $('leHud').hidden=true;$('leHud').classList.remove('leSystem');$('leHud').setAttribute('aria-hidden','true');for(const z of $('leHud').querySelectorAll('.leZone'))z.tabIndex=-1;
 status(reason);note(reason+' · joystick & pinch available');$('zeDetail').textContent='Camera is off. Start AI gaze again when ready.';updateMetrics();sync()
}
function updateMetrics(){
 if(!stats)return;
 const fmt=v=>v===null||!Number.isFinite(v)?'—':Math.round(v)+' ms';
 $('zeMetrics').textContent='Model: '+(stats.modelVerified?'SHA-256 verified':'loading')+' · AI frames '+stats.frames+' · chart updates '+stats.moves+' · median inference '+fmt(inferenceMs.length?median(inferenceMs):null)+' · P90 pipeline '+fmt(quantile(totalMs,.9));
}
function errorStop(msg){stop('AI gaze unavailable');$('zeDetail').textContent=String(msg).slice(0,190)+' · No simulated or untrained gaze is used.';if(inChart()&&!$('leDialog').open)$('leDialog').showModal()}
async function loadDetector(){
 let lib;try{lib=await import(SDK+'/vision_bundle.mjs')}catch{lib=await import(SDK+'/vision_bundle.js')}
 const R=lib.FilesetResolver??lib.default?.FilesetResolver,L=lib.FaceLandmarker??lib.default?.FaceLandmarker;if(!R||!L)throw Error('Face model SDK unavailable');
 const files=await R.forVisionTasks(SDK+'/wasm');return L.createFromOptions(files,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,minFaceDetectionConfidence:.55,minFacePresenceConfidence:.55,minTrackingConfidence:.55});
}
async function start(){
 if(starting||active||!inChart())return;
 if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.Worker){status('Camera or local AI unavailable');$('zeDetail').textContent='Open this HTTPS preview in a full Chrome or Safari tab.';return}
 const id=++epoch;starting=true;stats={modelVerified:false,frames:0,moves:0,invalid:0,stale:0,missing:0,profile:null,camera:null,startedAt:new Date().toISOString()};detectorMs=[];inferenceMs=[];totalMs=[];profile=cameraProfile($('zeProfile').value,env);stats.profile=profile.name;sync();status('Requesting camera');$('zeDetail').textContent='Allow front-camera access. No microphone or calibration requested.';
 try{
  let local;try{local=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:profile.width},height:{ideal:profile.height},frameRate:{ideal:profile.fps,max:30}},audio:false})}catch(e){if(e.name!=='OverconstrainedError')throw e;local=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false})}
  if(id!==epoch||!inChart()){local.getTracks().forEach(t=>t.stop());return}
  stream=local;const v=$('zeVideo');v.srcObject=stream;v.muted=true;v.playsInline=true;await v.play();if(id!==epoch)return;
  const track=stream.getVideoTracks()[0];const settings=track.getSettings?.()??{};stats.camera={width:settings.width??null,height:settings.height??null};track.addEventListener('ended',()=>{if(id===epoch)stop('Camera disconnected')});
  status('Starting pre-trained AI');$('zeDetail').textContent='Downloading gaze weights, local inference runtime, and face-landmark detector…';
  // Start both downloads concurrently after explicit consent. Never transmit camera images.
  const detectJob=loadDetector().then(d=>{if(id!==epoch){d.close?.();throw Error('Session cancelled')}detector=d;return d});
  const workerJob=new Promise((resolve,reject)=>{
    worker=new Worker('/laser-eye-zero-worker.mjs',{type:'module',name:'zero-cal-gaze'});
    worker.onerror=e=>{if(id===epoch){if(starting)reject(Error(e.message||'Gaze worker failed'));else errorStop(e.message||'Gaze worker failed')}};
    worker.onmessage=e=>{if(id!==epoch)return;const data=e.data??{};if(data.type==='progress'){status(data.stage)}else if(data.type==='ready'){if(data.sha!==MODEL_SHA256)reject(Error('Unexpected model identity'));else{stats.modelVerified=true;resolve()}}else if(data.type==='error'){if(starting)reject(Error(data.message));else errorStop(data.message)}else if(data.type==='result')handleResult(data,id)};
    worker.postMessage({type:'init'});
  });
  const timeout=new Promise((_,reject)=>{readyTimer=setTimeout(()=>reject(Error('AI model load timed out')),75000)});
  await Promise.race([Promise.all([detectJob,workerJob]),timeout]);clearTimeout(readyTimer);if(id!==epoch||!inChart())return;
  starting=false;active=true;status('AI gaze ready');$('zeDetail').textContent='Personal calibration disabled. Camera frames are processed locally.';view=viewport();lastFrame=-1;lastTick=0;lastGood=-Infinity;pending=null;state=initialIntent();lastHud='';$('leDialog').close();
  if(!chart()?.ready()){errorStop('Chart is busy. Choose Joystick or Pinch and restart.');return}
  $('leHud').hidden=false;hud('Finding eyes');note('Zero-Cal AI · gaze direction controls the chart');sync();raf=requestAnimationFrame(loop);
 }catch(e){if(id===epoch)errorStop(e.name==='NotAllowedError'?'Camera permission denied. Allow the front camera in your browser settings.':e.message||'Unable to initialize AI')}
}
function loop(now){
 if(!active)return;raf=requestAnimationFrame(loop);
 if(!inChart()||!chart()?.ready()){stop('Chart changed · AI gaze stopped');return}
 if(now-lastGood>MAX_AGE&&moving){clearMotion();hud('Signal paused')}
 if(pending){if(now-pending.stamp>1800){stats.stale++;errorStop('Gaze model too slow on this device');}return}
 if(now-lastTick<Math.max(55,profile.period))return;lastTick=now;
 const v=$('zeVideo');if(v.readyState<2||v.currentTime===lastFrame)return;lastFrame=v.currentTime;
 const stamp=performance.now();let crop;
 try{const result=detector.detectForVideo(v,stamp),points=result.faceLandmarks?.[0];const openEyes=eyesVisible(points,v.videoWidth,v.videoHeight);crop=openEyes?faceCrop(points,v.videoWidth,v.videoHeight):null;
   detectorMs.push(performance.now()-stamp);if(detectorMs.length>300)detectorMs.shift();
   if(!crop){stats.missing++;clearMotion();hud('Eyes not visible');return}
   ctx.drawImage(v,crop.x,crop.y,crop.w,crop.h,0,0,INPUT_SIZE,INPUT_SIZE);
   const pixels=ctx.getImageData(0,0,INPUT_SIZE,INPUT_SIZE).data;
   pending={id:++seq,stamp};worker.postMessage({type:'frame',id:pending.id,rgba:pixels.buffer},[pixels.buffer]);
 }catch(e){errorStop(e.message||'Camera image processing failed')}
}
function handleResult(data,id){
 if(id!==epoch||!active||!pending||pending.id!==data.id)return;const stamp=pending.stamp;pending=null;const now=performance.now(),age=now-stamp;
 if(!chart()?.ready()||!inChart()){stop('Chart changed · AI gaze stopped');return}
 stats.frames++;inferenceMs.push(data.ms);totalMs.push(age);if(inferenceMs.length>300)inferenceMs.shift();if(totalMs.length>300)totalMs.shift();
 if(age>MAX_AGE){stats.stale++;clearMotion();hud('AI too slow · paused');return}
 const options={sensitivity:$('zeSensitivity').value,reverseX:$('zeReverseX').checked,reverseY:$('zeReverseY').checked,cameraSide:view.w>view.h?(screen.orientation?.angle===270?'right':'left'):'top'};
 const vector=direction(data.pred,options);if(!vector){stats.invalid++;clearMotion();hud('Gaze out of range · paused');return}
 lastGood=now;state=stepIntent(state,data.pred,stamp,now,options);
 const {x,y,dt}=state;
 if(x||y){const accepted=chart().steer(x,y,dt);if(accepted){stats.moves++;moving=true}hud(accepted?'AI eye steering':'Chart limit')}
 else{if(moving){chart().finish();moving=false}hud(vector.x||vector.y?'Detecting direction':'Neutral · chart still')}
 for(const z of $('leHud').querySelectorAll('.leZone')){const val={left:-x,right:x,in:y,out:-y}[z.dataset.zone];z.classList.toggle('active',val>0);z.style.setProperty('--progress',Math.round(Math.max(0,val)*100)+'%')}
}
function systemMode(){
 if(starting||active)stop('Camera off');$('leDialog').close();if(!chart()?.ready())return;system=true;$('leHud').hidden=false;$('leHud').classList.add('leSystem');$('leHud').setAttribute('aria-hidden','false');for(const z of $('leHud').querySelectorAll('.leZone'))z.tabIndex=0;hud('App camera off');note('Touch or use compatible device eye-pointer clicks; no gaze estimation.');sync()
}
function save(){
 if(!stats?.modelVerified)return;const summary={schema:'zero-cal-laser-eye-v3',model:'Arm MobileGaze MobileNetV2 INT8',sha256:MODEL_SHA256,profile:stats.profile,camera:stats.camera,counts:{frames:stats.frames,chartUpdates:stats.moves,noFace:stats.missing,uncertain:stats.invalid,stale:stats.stale},medianDetectorMs:detectorMs.length?median(detectorMs):null,medianInferenceMs:inferenceMs.length?median(inferenceMs):null,p90InferenceMs:quantile(inferenceMs,.9),medianPipelineMs:totalMs.length?median(totalMs):null,p90PipelineMs:quantile(totalMs,.9),settings:{sensitivity:$('zeSensitivity').value,reverseX:$('zeReverseX').checked,reverseY:$('zeReverseY').checked},notes:'No personal calibration. Fixed geometry prior and directional classifier, not absolute screen-point tracking. Timing starts at processing, not camera exposure. No video, facial landmarks, gaze angles or identity are saved.'};
 const url=URL.createObjectURL(new Blob([JSON.stringify(summary,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='zero-cal-laser-eye-results.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
