import {facePose,faceVector,motionVector,step,emptyIntent} from './face-joystick-core.mjs';
import {TARGETS,STORAGE_KEY,chooseEye,eyeReading,summarize,fitCalibration,eyeVector,readProfiles,writeProfile,matchingProfile} from './single-eye-core.mjs';
const SDK='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',FACE_MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const $=s=>document.getElementById(s),chart=()=>window.mfLaserEyeChart,inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
const angle=()=>screen.orientation?.angle??window.orientation??0;
const orientationKey=()=>innerWidth>innerHeight?(angle()===270||angle()===-90?'landscape-right':'landscape-left'):'portrait';
let profiles=[],eyeModel=null,cal=null;
const activeMode=()=>['face','motion','eye'].includes(mode);
const cameraMode=()=>['face','eye','calibrating'].includes(mode);
const eyeName=e=>e==='left'?'Left eye':'Right eye';
let made=false,cssReady,epoch=0,mode='off',stream=null,detector=null,raf=0,timer=0,lastFrame=-1,lastTick=-Infinity,lastSignal=-Infinity,lastSensor=-Infinity,intent=emptyIntent(),moving=false,stats=null,detectorTimes=[],motionTimes=[],lastMessage='',period=45,orientation=0;
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
function tell(s){if(lastMessage!==s){lastMessage=s;$('fjMessage').textContent=s}}
function note(s){$('chartToolStatus').textContent=s}
function status(s){$('fjStatus').textContent=s}
function settings(){return{sensitivity:$('fjSensitivity').value,reverseX:$('fjReverseX').checked,reverseY:$('fjReverseY').checked,cameraSide:innerWidth>innerHeight?(angle()===270?'right':'left'):'top'}}
function profileStatus(){const m=matchingProfile(profiles,orientationKey(),$('seEye').value);$('seSaved').textContent=m?eyeName(m.eye)+' · saved calibration ready':'Five-dot setup · once per eye & screen orientation';$('seStart').textContent=m?'Start dominant eye':'Set up dominant eye';$('seForget').disabled=!m||mode!=='off'}
function sync(){$('fjFace').disabled=mode!=='off';$('fjMotion').disabled=mode!=='off';$('seStart').disabled=mode!=='off';$('seEye').disabled=mode!=='off';$('fjExport').disabled=!stats;$('laserEyeOpen').setAttribute('aria-pressed',String(mode!=='off'));profileStatus()}
function init(){
 if(made)return;made=true;const link=document.createElement('link');link.rel='stylesheet';link.href='/laser-eye.css?v=5';cssReady=new Promise((r,j)=>{link.onload=r;link.onerror=j});document.head.append(link);
 const d=document.createElement('dialog');d.id='leDialog';d.setAttribute('aria-labelledby','fjTitle');d.innerHTML=`
 <div id="fjConfig"><header><h2 id="fjTitle">Hands-free Navigation</h2><button id="fjClose" aria-label="Close navigation">×</button></header>
 <div class="sePanel"><strong>Dominant Eye Joystick</strong><p>Lead with your dominant eye slightly closer to the front camera. Keep enough of your face visible for the AI.</p><label>Eye <select id="seEye"><option value="auto">Auto · closer eye</option><option value="right">My right eye</option><option value="left">My left eye</option></select></label><p id="seSaved"></p><div class="leControls"><button class="lePrimary" id="seStart">Set up dominant eye</button><button id="seForget">Forget calibration</button></div><p>Follow five dots once. Only the calibration parameters stay in this browser, never video.</p></div>
 <p>Turn your head left/right to scroll. Raise/lower your chin to zoom. Face the phone normally to stop. No calibration or eye tracking required.</p>
 <div id="leCameraRow"><div id="fjVideoSlot"><video id="fjVideo" playsinline muted autoplay aria-label="Local camera preview"></video></div><div><strong id="fjStatus" role="status">Camera off</strong><p id="fjDetail">Pre-trained 3D face pose runs on this device.</p></div></div>
 <div class="leControls"><button class="lePrimary" id="fjFace">Start face joystick</button><button id="fjMotion">Camera-free motion</button></div>
 <p><strong>Camera-free:</strong> rotate your phone left/right or forward/backward. Hold it still to stop. Uses motion sensors, not your eyes or face.</p>
 <details class="zeAdvanced"><summary>Advanced settings</summary><label>Sensitivity <select id="fjSensitivity"><option value="gentle">Gentle</option><option selected value="normal">Normal</option><option value="sensitive">Sensitive</option></select></label><label>Reverse horizontal <input id="fjReverseX" type="checkbox"></label><label>Reverse vertical <input id="fjReverseY" type="checkbox"></label></details>
 <p id="fjMetrics">No personal pose is recorded or learned in face or motion modes.</p><button id="fjExport" disabled>Export performance</button></div>
 <div id="seCalibration" hidden><header><div><strong>One-time eye calibration</strong><p id="seStep">Finding dominant eye</p></div><button id="seCancel">Cancel</button></header><div id="seTarget" role="img" aria-label="Look at this target"><b></b></div><div id="seCalFooter"><div id="seCalVideo"></div><div><strong id="seCalStatus" role="status">Keep the dominant eye closer</strong><p id="seCalHint">Keep your head still. Look at the highlighted dot.</p><progress id="seProgress" aria-label="Calibration target progress" max="100" value="0"></progress><button id="seRetry" hidden>Retry calibration</button></div></div></div>`;
 document.body.append(d);try{profiles=readProfiles(localStorage)}catch{}
 const el=document.createElement('div');el.id='leHud';el.hidden=true;el.setAttribute('aria-hidden','true');el.innerHTML='<span id="fjMessage">Starting</span><div id="fjActiveVideo"></div><div id="fjVector"><b id="fjPuck"></b></div><button class="leZone" tabindex="-1" data-zone="left" aria-label="Pan left">‹</button><button class="leZone" tabindex="-1" data-zone="right" aria-label="Pan right">›</button><button class="leZone" tabindex="-1" data-zone="in" aria-label="Zoom in">+</button><button class="leZone" tabindex="-1" data-zone="out" aria-label="Zoom out">−</button>';
 const touch=$('chartTouch');if(getComputedStyle(touch).position==='static')touch.style.position='relative';touch.append(el);
 $('fjFace').onclick=()=>startCamera('face');$('fjMotion').onclick=startMotion;$('seStart').onclick=()=>startCamera('eye');$('seEye').onchange=profileStatus;$('seForget').onclick=()=>{const m=matchingProfile(profiles,orientationKey(),$('seEye').value);if(m){profiles=profiles.filter(x=>x.eye!==m.eye||x.orientation!==m.orientation);try{localStorage.setItem(STORAGE_KEY,JSON.stringify(profiles))}catch{}profileStatus()}};$('seCancel').onclick=()=>{stop('Calibration cancelled');$('leDialog').close()};$('seRetry').onclick=()=>beginCalibration(cal?.eye??null);$('fjClose').onclick=()=>{stop('Stopped');d.close()};$('fjExport').onclick=save;
 d.addEventListener('cancel',e=>{e.preventDefault();stop('Stopped');d.close()});
 document.addEventListener('pointerdown',e=>{if(activeMode()&&!d.contains(e.target))stop('Manual input · hands-free stopped')},true);
 document.addEventListener('keydown',e=>{if(mode!=='off'&&(e.key==='Escape'||e.key.startsWith('Arrow')))stop('Hands-free stopped')},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Stopped while hidden')});
 window.addEventListener('pagehide',()=>stop('Page exited'));window.addEventListener('blur',()=>{if(activeMode()||mode==='calibrating')stop('Stopped while unfocused')});
 window.addEventListener('orientationchange',()=>{if(mode!=='off')stop('Orientation changed · restart')});
 new MutationObserver(()=>{if(!inChart()&&mode!=='off'){stop('Exited Chart Labs');if(d.open)d.close()}}).observe(document.body,{attributes:true,attributeFilter:['data-view']});sync();
}
export async function open(){init();await cssReady;if(!inChart())return;if(mode!=='off')stop('Stopped');if(!$('leDialog').open)$('leDialog').showModal();sync()}
function clearMotion(){intent=emptyIntent();if(moving){moving=false;chart()?.finish?.()}paint(0,0)}
function paint(x,y){if(!made)return;for(const z of $('leHud').querySelectorAll('.leZone')){const val={left:-x,right:x,in:y,out:-y}[z.dataset.zone];z.classList.toggle('active',val>0);z.style.setProperty('--progress',Math.round(Math.max(0,val)*100)+'%')}$('fjPuck').style.translate=`${x*10}px ${-y*10}px`}
function stop(reason){if(!made)return;++epoch;mode='off';cal=null;eyeModel=null;$('leDialog').classList.remove('fjCalibrating');$('seCalibration').hidden=true;$('fjConfig').hidden=false;cancelAnimationFrame(raf);clearTimeout(timer);window.removeEventListener('devicemotion',sensor);clearMotion();stream?.getTracks().forEach(t=>t.stop());stream=null;try{detector?.close?.()}catch{}detector=null;const v=$('fjVideo');v.pause();v.srcObject=null;$('fjVideoSlot').append(v);$('leHud').hidden=true;status(reason);$('fjDetail').textContent='Camera off. Start either mode when ready.';note(reason+' · joystick & pinch available');metrics();sync()}
function fail(reason){stop('Unavailable');$('fjDetail').textContent=String(reason).slice(0,220);if(inChart()&&!$('leDialog').open)$('leDialog').showModal()}
function begin(which){const id=++epoch;mode='starting';stats={mode:which,frames:0,moves:0,missing:0,stale:0,valid:0,startedAt:new Date().toISOString()};detectorTimes=[];motionTimes=[];intent=emptyIntent();sync();return id}
function activate(which){mode=which;cal=null;$('leDialog').classList.remove('fjCalibrating');$('seCalibration').hidden=true;$('fjConfig').hidden=false;orientation=angle();lastFrame=-1;lastTick=lastSignal=lastSensor=-Infinity;lastMessage='';$('leDialog').close();if(!chart()?.ready()){fail('Chart is busy. Select joystick or pinch then restart.');return false}$('leHud').hidden=false;$('fjActiveVideo').hidden=which==='motion';if(which!=='motion')$('fjActiveVideo').append($('fjVideo'));tell(which==='eye'?eyeName(eyeModel.eye)+' · finding iris':which==='face'?'Finding face':'Rotate phone to steer');status(which==='eye'?'Dominant eye running':which==='face'?'Face joystick running':'Motion joystick running · camera off');note(which==='eye'?'Dominant eye · saved local calibration':which==='face'?'Face joystick · no calibration':'Motion joystick · camera off');sync();raf=requestAnimationFrame(loop);return true}
async function loadDetector(){const lib=await import(SDK+'/vision_bundle.mjs'),files=await lib.FilesetResolver.forVisionTasks(SDK+'/wasm');return lib.FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,minFaceDetectionConfidence:.35,minFacePresenceConfidence:.35,minTrackingConfidence:.4,outputFacialTransformationMatrixes:true})}
async function startCamera(which){
 if(mode!=='off'||!inChart())return;if(!isSecureContext||!navigator.mediaDevices?.getUserMedia){status('Camera unavailable');return}
 const id=begin(which);const wanted=$('seEye').value;eyeModel=which==='eye'?matchingProfile(profiles,orientationKey(),wanted):null;status('Requesting front camera');try{
 let s;try{s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:which==='eye'?960:640},height:{ideal:which==='eye'?720:480},frameRate:{ideal:24,max:30}},audio:false})}catch(e){if(e.name!=='OverconstrainedError')throw e;s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false})}
 if(id!==epoch||!inChart()){s.getTracks().forEach(t=>t.stop());return}stream=s;const v=$('fjVideo');v.srcObject=s;v.muted=true;v.playsInline=true;await v.play();if(id!==epoch)return;
 s.getVideoTracks()[0]?.addEventListener('ended',()=>{if(id===epoch)fail('Camera disconnected')});status('Loading face-pose AI');const job=loadDetector().then(d=>{if(id!==epoch){d.close();throw Error('Cancelled')}detector=d;return d});const timeout=new Promise((_,j)=>{timer=setTimeout(()=>j(Error('Face model download timed out')),50000)});await Promise.race([job,timeout]);clearTimeout(timer);if(id!==epoch)return;period=45;if(which==='eye'&&!eyeModel){beginCalibration(wanted==='auto'?null:wanted);v.play().catch(()=>{});}else if(activate(which))v.play().catch(()=>{});
 }catch(e){if(id===epoch)fail(e.name==='NotAllowedError'?'Camera permission denied. You can use camera-free motion instead.':e.message)}
}
async function startMotion(){
 if(mode!=='off'||!inChart())return;const E=window.DeviceMotionEvent;if(!E){status('Motion sensors unavailable');return}const id=begin('motion');status('Requesting motion sensor');try{if(typeof E.requestPermission==='function'&&await E.requestPermission()!=='granted')throw Error('Motion permission denied');if(id!==epoch)return;if(!activate('motion'))return;window.addEventListener('devicemotion',sensor);timer=setTimeout(()=>{if(id===epoch&&lastSensor===-Infinity)fail('No rotation sensor reading. Try a full Chrome or Safari tab.')},3500)}catch(e){if(id===epoch)fail(e.message)}
}
function accept(vector,stamp,now,hold){if(!vector){stats.missing++;clearMotion();return false}stats.valid++;lastSignal=now;intent=step(intent,vector,stamp,now,hold);const {x,y,dt}=intent;paint(x,y);if(x||y){const t=performance.now(),accepted=chart().steer(x,y,dt);motionTimes.push(performance.now()-t);if(motionTimes.length>300)motionTimes.shift();if(accepted){moving=true;stats.moves++}tell(accepted?(mode==='eye'?'Eye steering':mode==='face'?'Face steering':'Motion steering'):'Chart limit')}else{if(moving){moving=false;chart().finish()}tell(vector.x||vector.y?'Detecting direction':'Neutral · chart still')}return true}
function sensor(e){if(mode!=='motion'||!inChart()||!chart()?.ready())return;const now=performance.now();if(now-lastSensor<16)return;const v=motionVector(e.rotationRate,angle(),settings());if(!v){clearMotion();tell('Rotation sensor unavailable');return}lastSensor=now;stats.frames++;accept(v,now,now,35)}
function loop(now){
 if(!activeMode()&&mode!=='calibrating')return;raf=requestAnimationFrame(loop);if(!inChart()||(mode!=='calibrating'&&!chart()?.ready())||angle()!==orientation){stop('Chart changed · stopped');return}
 if(now-lastSignal>220&&moving){clearMotion();tell('Signal paused')}
 if(mode==='motion')return;if(now-lastTick<period)return;lastTick=now;const v=$('fjVideo');
 if(v.paused||v.readyState<2){clearMotion();if(mode==='calibrating')calMissing('Camera waiting');else tell('Camera waiting');return}
 if(v.currentTime===lastFrame){if(now-lastSignal>500){clearMotion();if(mode==='calibrating')calMissing('Camera frames paused');else tell('Camera frames paused')}return}lastFrame=v.currentTime;const stamp=performance.now();
 try{const r=detector.detectForVideo(v,stamp),after=performance.now(),cost=after-stamp;stats.frames++;detectorTimes.push(cost);if(detectorTimes.length>300)detectorTimes.shift();period=Math.max(37,Math.min(130,period*.85+Math.max(37,cost*1.5)*.15));if(cost>160){stats.stale++;clearMotion();if(mode==='calibrating')calMissing('Processing slowly · hold the dot');else tell('Face processing slow · paused');return}
 const f=r.faceLandmarks?.[0],pose=f?facePose(r.facialTransformationMatrixes?.[0],f,v.videoWidth,v.videoHeight):null;
 if(mode==='calibrating'){calFrame(f,pose,v,after);return}
 if(!f){stats.missing++;clearMotion();tell('Face not found · face camera');return}
 if(mode==='eye'){const read=eyeReading(f,v.videoWidth,v.videoHeight,eyeModel.eye,pose),result=eyeVector(eyeModel,read,settings());if(!result.vector){stats.missing++;clearMotion();tell(result.reason==='distance'?'Match calibrated eye distance':result.reason==='pose'?'Match calibrated head angle':result.reason==='range'?'Gaze out of range':eyeName(eyeModel.eye)+' not visible');return}accept(result.vector,stamp,after,65);return}
 if(!pose){stats.missing++;clearMotion();tell('Face angle or distance out of range');return}accept(faceVector(pose,settings()),stamp,after,75);
 }catch(e){fail(e.message||'Face tracking error')}
}
function metrics(){if(!stats)return;const fmt=x=>x===null?'—':Math.round(x)+' ms';$('fjMetrics').textContent=`${stats.mode} · ${stats.valid}/${stats.frames} valid readings · ${stats.moves} chart updates · median face processing ${fmt(median(detectorTimes))} · median chart update ${fmt(median(motionTimes))}`}
function save(){if(!stats)return;const x={schema:'hands-free-joystick-v5',...stats,medianDetectorMs:median(detectorTimes),medianChartUpdateMs:median(motionTimes),notes:'Performance export excludes images, landmarks, angles, motion samples and local eye calibration parameters.'};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(x,null,2)],{type:'application/json'}));a.download='face-joystick-performance.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

function beginCalibration(locked=null){
 const already=mode==='calibrating';mode='calibrating';orientation=angle();cal={eye:locked,i:0,rows:[],samples:[],since:performance.now(),failed:false};
 $('fjConfig').hidden=true;$('seCalibration').hidden=false;$('leDialog').classList.add('fjCalibrating');$('seCalVideo').append($('fjVideo'));$('fjVideo').play().catch(()=>{});$('seRetry').hidden=true;$('seTarget').hidden=false;lastFrame=-1;lastTick=-Infinity;setTarget();if(!already)raf=requestAnimationFrame(loop);
}
function setTarget(){
 const t=TARGETS[cal.i];cal.since=performance.now();cal.samples=[];$('seProgress').value=0;$('seStep').textContent=(cal.eye?eyeName(cal.eye)+' · ':'')+(cal.i+1)+' / 5 · '+t.name;
 $('seTarget').style.left=(50+t.x*34)+'%';$('seTarget').style.top=(50-t.y*32)+'%';$('seCalStatus').textContent='Look at the dot';$('seCalHint').textContent='Keep your head steady and move only your eye.';
}
function calMissing(reason){if(!cal||cal.failed)return;cal.samples=[];$('seProgress').value=0;$('seCalStatus').textContent=reason;$('seCalHint').textContent='Keep the selected eye closer, but leave your face in frame.'}
function calFrame(f,pose,v,now){
 if(!cal||cal.failed)return;
 const r=chooseEye(f,v.videoWidth,v.videoHeight,cal.eye??'auto',pose);
 if(!r){stats.missing++;calMissing(cal.eye?eyeName(cal.eye)+' not clearly visible':'Bring your dominant eye a little closer');return}
 stats.valid++;if(!cal.eye){cal.eye=r.eye;setTarget();return}
 if(now-cal.since<420)return;
 $('seCalStatus').textContent='Hold your gaze on the dot';$('seCalHint').textContent=eyeName(cal.eye)+' in view · the next dot appears automatically.';
 cal.samples.push({r,t:now});cal.samples=cal.samples.filter(s=>now-s.t<=900);
 const span=now-cal.samples[0].t;$('seProgress').value=Math.min(95,Math.round(span/460*100));if(span<460||cal.samples.length<6)return;
 const sample=summarize(cal.samples.map(s=>s.r));if(!sample){$('seCalStatus').textContent='Steady your gaze';$('seProgress').value=45;return}
 cal.rows.push(sample);$('seProgress').value=100;cal.i++;
 if(cal.i<TARGETS.length){setTarget();return}
 const result=fitCalibration(cal.rows,orientationKey());
 if(!result.model){cal.failed=true;$('seTarget').hidden=true;$('seRetry').hidden=false;$('seCalStatus').textContent='Calibration needs another try';$('seCalHint').textContent=result.error;return}
 eyeModel=result.model;profiles=[...profiles.filter(x=>x.eye!==eyeModel.eye||x.orientation!==eyeModel.orientation),eyeModel];let saved=false;try{saved=writeProfile(localStorage,eyeModel)}catch{}stats.calibrationSaved=saved;stats.eye=eyeModel.eye;
 // No second animation loop: cancel the already-requested calibration frame.
 cancelAnimationFrame(raf);if(activate('eye')){ $('fjVideo').play().catch(()=>{});note(saved?'Dominant eye · calibration saved locally':'Dominant eye · calibration saved for this session only') }
}
