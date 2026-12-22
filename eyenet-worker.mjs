import {ZIP_SIZE,CHUNK,ZIP_SHA,NETWORK_SHA,WEIGHTS_SHA,W,H,eyeTensor,decodeEye} from './eyenet-core.mjs';
const ORT='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
let session=null,ort=null,initializing=false;
async function unzip(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files={};let p=0;
 while(p+30<=bytes.length&&d.getUint32(p,true)===0x04034b50){
  const flags=d.getUint16(p+6,true),method=d.getUint16(p+8,true),size=d.getUint32(p+18,true),plain=d.getUint32(p+22,true),nl=d.getUint16(p+26,true),ex=d.getUint16(p+28,true),start=p+30+nl+ex,end=start+size;
  if(flags!==0||end>bytes.length)throw Error('Unsupported model archive entry');
  const name=new TextDecoder().decode(bytes.subarray(p+30,p+30+nl));
  if(name.endsWith('/eyegaze.onnx')||name.endsWith('/eyegaze.data')){
   let data;if(method===0)data=bytes.slice(start,end);else if(method===8){
    try{data=new Uint8Array(await new Response(new Blob([bytes.subarray(start,end)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}
    catch{const f=await import('https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js');data=f.inflateSync(bytes.subarray(start,end))}
   }else throw Error('Unsupported compression');
   if(data.length!==plain)throw Error('Model archive length mismatch');files[name.split('/').at(-1)]=data;
  }
  p=end;
 }
 return files;
}
self.onmessage=async e=>{
 const {type,id,side,rgba}=e.data??{};
 try{
 if(type==='init'){
  if(initializing||session)return;initializing=true;
  self.postMessage({type:'progress',stage:'Downloading EyeNet (9.3 MB)…'});
  const parts=await Promise.all([0,1,2].map(async i=>{const r=await fetch('/api/eyegaze-model?part='+i,{credentials:'same-origin',cache:'force-cache'});if(!r.ok)throw Error('EyeNet download HTTP '+r.status);const b=new Uint8Array(await r.arrayBuffer());if(b.length!==Math.min(CHUNK,ZIP_SIZE-i*CHUNK))throw Error('Invalid EyeNet model range');return b}));
  const bytes=new Uint8Array(ZIP_SIZE);parts.forEach((p,i)=>bytes.set(p,i*CHUNK));if(await sha(bytes)!==ZIP_SHA)throw Error('EyeNet archive integrity mismatch');
  const files=await unzip(bytes),net=files['eyegaze.onnx'],weights=files['eyegaze.data'];if(!net||!weights||await sha(net)!==NETWORK_SHA||await sha(weights)!==WEIGHTS_SHA)throw Error('EyeNet weights integrity mismatch');
  self.postMessage({type:'progress',stage:'Initializing EyeNet locally…'});
  ort=await import(ORT+'ort.wasm.min.mjs');ort.env.wasm.wasmPaths=ORT;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.logLevel='warning';
  session=await ort.InferenceSession.create(net,{externalData:[{path:'eyegaze.data',data:weights}],executionProviders:['wasm'],graphOptimizationLevel:'all'});
  if(session.inputNames.join(',')!=='image'||!session.outputNames.includes('gaze_pitchyaw'))throw Error('Unexpected EyeNet model interface');
  const warm=await session.run({image:new ort.Tensor('float32',new Float32Array(W*H),[1,H,W])},['gaze_pitchyaw']);if(!warm.gaze_pitchyaw?.data?.every(Number.isFinite))throw Error('EyeNet warm-up failed');
  self.postMessage({type:'ready',sha:ZIP_SHA});return;
 }
 if(type==='frame'&&session){const t=performance.now(),data=eyeTensor(new Uint8ClampedArray(rgba),side);if(!data){self.postMessage({type:'result',id,pred:null,ms:performance.now()-t});return}
  const out=await session.run({image:new ort.Tensor('float32',data,[1,H,W])},['gaze_pitchyaw']);
  self.postMessage({type:'result',id,pred:decodeEye(out,side),ms:performance.now()-t});
 }
 }catch(e){self.postMessage({type:'error',id,message:String(e?.message??e).slice(0,180)})}
};
