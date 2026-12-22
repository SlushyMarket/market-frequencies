import {MODEL_URL,MODEL_SHA256,MODEL_SIZE,ORT_BASE,INPUT_SIZE,rgbaToTensor,decodeOutputs} from './laser-eye-zero-core.mjs';
let session=null,ort=null,initializing=false;
const shaHex=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
self.onmessage=async e=>{
 const {type,id,rgba}=e.data??{};
 try{
  if(type==='init'){
   if(initializing||session)return;initializing=true;
   self.postMessage({type:'progress',stage:'Downloading pre-trained gaze model…'});
   const response=await fetch(MODEL_URL,{mode:'cors',credentials:'omit',cache:'force-cache'});
   if(!response.ok)throw Error('Model download HTTP '+response.status);
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength!==MODEL_SIZE||await shaHex(bytes)!==MODEL_SHA256)throw Error('Pre-trained model integrity check failed');
   self.postMessage({type:'progress',stage:'Loading local ONNX inference…'});
   ort=await import(ORT_BASE+'ort.wasm.min.mjs');
   ort.env.wasm.wasmPaths=ORT_BASE;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.logLevel='warning';
   session=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
   if(session.inputNames.length!==1||session.inputNames[0]!=='x0'||session.outputNames.join(',')!=='linear,linear_1')throw Error('Unexpected pre-trained model interface');
   // Warm up only the downloaded neural network with an empty tensor, never collect user samples.
   const warm=await session.run({x0:new ort.Tensor('float32',new Float32Array(3*INPUT_SIZE*INPUT_SIZE),[1,3,INPUT_SIZE,INPUT_SIZE])});
   if(!decodeOutputs(warm))throw Error('Pre-trained model warm-up failed');
   self.postMessage({type:'ready',sha:MODEL_SHA256});
   return;
  }
  if(type==='frame'&&session){
   const t0=performance.now(),input=rgbaToTensor(new Uint8ClampedArray(rgba));
   const outputs=await session.run({x0:new ort.Tensor('float32',input,[1,3,INPUT_SIZE,INPUT_SIZE])});
   const pred=decodeOutputs(outputs);if(!pred)throw Error('Invalid gaze output');
   self.postMessage({type:'result',id,pred,ms:performance.now()-t0});
  }
 }catch(error){self.postMessage({type:'error',id,message:String(error?.message??error).slice(0,200)});}
};
