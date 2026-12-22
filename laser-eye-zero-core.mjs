// Pretrained MobileGaze angle decoding + fixed geometry prior. No personal calibration.
export const MODEL_SHA256='7367559b5d95ca3d74d85cb117b38ccd6bb0f0ca5eb0311ecef4129baa9b8fbc';
export const MODEL_SIZE=2955025;
export const MODEL_URL='https://huggingface.co/Arm/mobilegaze-mobilenet-v2-int8-onnx/resolve/7e48ffa8eaa1e970f98d11204adea4f72b0954a3/l2cs_mobilegaze_mobilenetv2-a8w8-2-ort-quantized.onnx';
export const ORT_BASE='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
export const INPUT_SIZE=448;
export const MAX_AGE=650,MAX_GAP=850,INTENT_MS=150;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const finite=n=>Number.isFinite(n);
export function rgbaToTensor(rgba,w=INPUT_SIZE,h=INPUT_SIZE){
 if(w!==INPUT_SIZE||h!==INPUT_SIZE||rgba.length!==w*h*4)throw Error('Invalid model image size');
 const n=w*h,out=new Float32Array(3*n),mean=[.485,.456,.406],std=[.229,.224,.225];
 for(let i=0,j=0;i<n;i++,j+=4){out[i]=(rgba[j]/255-mean[0])/std[0];out[n+i]=(rgba[j+1]/255-mean[1])/std[1];out[2*n+i]=(rgba[j+2]/255-mean[2])/std[2]}
 return out;
}
export function decode(logits){
 if(!logits||logits.length!==90||![...logits].every(finite))return null;
 const m=Math.max(...logits),weights=Array.from(logits,v=>Math.exp(v-m)),sum=weights.reduce((a,b)=>a+b,0);
 if(!finite(sum)||sum<=0)return null;
 const p=weights.map(w=>w/sum),angle=p.reduce((a,w,i)=>a+w*(i*4-180),0);
 const spread=Math.sqrt(p.reduce((a,w,i)=>a+w*(i*4-180-angle)**2,0));
 return {angle,spread};
}
export function decodeOutputs(out){
 const yaw=decode(out?.linear?.data),pitch=decode(out?.linear_1?.data);
 if(!yaw||!pitch||out.linear.dims?.join(',')!=='1,90'||out.linear_1.dims?.join(',')!=='1,90')return null;
 return {yaw:yaw.angle,pitch:pitch.angle,yawSpread:yaw.spread,pitchSpread:pitch.spread};
}
// Gaze360 model axes: positive yaw points left in an unmirrored front camera
// (user's right); positive pitch points upward. A fixed -7° portrait pitch
// prior approximates the screen-center below a top camera. This is a heuristic,
// not learned from the user and not a calibrated mapping to screen pixels.
export function direction(pred,options={}){
 if(!pred||![pred.yaw,pred.pitch,pred.yawSpread,pred.pitchSpread].every(finite))return null;
 if(Math.abs(pred.yaw)>65||Math.abs(pred.pitch)>55||pred.yawSpread>98||pred.pitchSpread>98||pred.yawSpread<0||pred.pitchSpread<0)return null;
 const s={low:1.45,normal:1,high:.65}[options.sensitivity]??1;
 const yaw=pred.yaw-(options.cameraSide==='left'?-7:options.cameraSide==='right'?7:0);
 const pitch=pred.pitch-(options.cameraSide==='left'||options.cameraSide==='right'?0:-7);
 const axis=(v,d,m)=>Math.abs(v)<=d?0:Math.sign(v)*Math.pow(clamp((Math.abs(v)-d)/(m-d),0,1),1.25);
 return {x:axis(yaw*(options.reverseX?-1:1),4.5*s,18*s),y:axis(pitch*(options.reverseY?-1:1),5.5*s,20*s)};
}
export const initialIntent=()=>({last:null,yaw:null,pitch:null,dirX:0,dirY:0,startX:null,startY:null,outX:0,outY:0,x:0,y:0,dt:0});
export function stepIntent(previous,pred,stamp,now,options={}){
 const v=direction(pred,options),old=previous??initialIntent();
 if(!v||![stamp,now].every(finite)||now<stamp||now-stamp>MAX_AGE)return {...initialIntent(),invalid:true};
 const gap=old.last===null?0:stamp-old.last;
 if(old.last!==null&&(gap<=0||gap>MAX_GAP))return {...initialIntent(),last:stamp,yaw:pred.yaw,pitch:pred.pitch,invalid:true};
 // Large estimate jumps interrupt movement; never learn a personal neutral position.
 if(old.yaw!==null&&(Math.abs(pred.yaw-old.yaw)>18||Math.abs(pred.pitch-old.pitch)>18))return {...initialIntent(),last:stamp,yaw:pred.yaw,pitch:pred.pitch,invalid:true};
 const s={...old,last:stamp,yaw:pred.yaw,pitch:pred.pitch,dt:Math.min(.085,gap/1000),invalid:false};
 const axis=(r,k)=>{
   const dir='dir'+k,start='start'+k,out='out'+k,d=Math.sign(r);
   if(!d){s[dir]=0;s[start]=null;s[out]=0;return 0}
   if(s[dir]!==d){s[dir]=d;s[start]=stamp;s[out]=0;return 0}
   if(stamp-s[start]<INTENT_MS){s[out]=0;return 0}
   const a=1-Math.exp(-gap/70);s[out]+=a*(r-s[out]);return s[out];
 };
 s.x=axis(v.x,'X');s.y=axis(v.y,'Y');return s;
}
export function faceCrop(points,w,h){
 // Face oval bounds from Face Landmarker; expand slightly to include the forehead/chin.
 if(!points||points.length<478||!finite(w)||!finite(h)||w<100||h<100)return null;
 const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109].map(i=>points[i]);
 if(oval.some(p=>!p||!finite(p.x)||!finite(p.y)))return null;
 const l=Math.min(...oval.map(p=>p.x))*w,r=Math.max(...oval.map(p=>p.x))*w,t=Math.min(...oval.map(p=>p.y))*h,b=Math.max(...oval.map(p=>p.y))*h;
 if(r-l<55||b-t<70||l<-w*.03||r>w*1.03||t<-h*.03||b>h*1.03)return null;
 const dx=(r-l)*.06,dy=(b-t)*.06,x=Math.max(0,l-dx),y=Math.max(0,t-dy),right=Math.min(w,r+dx),bottom=Math.min(h,b+dy);
 return {x,y,w:right-x,h:bottom-y};
}

// Basic eyelid visibility guard; no iris localization or individual eye baseline.
export function eyesVisible(points,w,h){
 if(!points||!finite(w)||!finite(h)||w<=0||h<=0)return false;
 return [[33,133,159,145],[362,263,386,374]].every(ids=>{
  const p=ids.map(i=>points[i]);if(p.some(q=>!q||!finite(q.x)||!finite(q.y)))return false;
  const [a,b,c,d]=p,dx=(b.x-a.x)*w,dy=(b.y-a.y)*h,width=Math.hypot(dx,dy);
  const gap=Math.abs(dx*(d.y-c.y)*h-dy*(d.x-c.x)*w)/width;
  return width>=8&&gap/width>=.075;
 });
}
