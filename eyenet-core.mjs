// Qualcomm-exported EyeNet (single eye pixels), distinct from the previous
// MobileGaze full-face model and landmark-only calibrated pupil method.
export const ZIP_SIZE=9305319,CHUNK=3101773;
export const ZIP_SHA='65b36518a4a7e6a67e3427b1ca28564f77cd2e3fc95b39776bdacb29ab2aeea0';
export const NETWORK_SHA='f8ec1d4d47ba00408e27ecf67f89153fae601a77aa77c400092b1602a7cc2637';
export const WEIGHTS_SHA='04ea4d57fc7e23163226413ec1b33e78bed24070e5aafbbaa6b0bdaf5d7e7368';
export const W=160,H=96,MAX_AGE=620;
const valid=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),DEG=180/Math.PI;
const EYES={right:{corners:[33,133],lids:[[159,145],[158,153],[160,144]]},left:{corners:[362,263],lids:[[386,374],[385,380],[387,373]]}};
export function eyeCrop(points,w,h,side){
 const spec=EYES[side];if(!spec||!points||!valid(w)||!valid(h)||w<100||h<100)return null;
 const get=i=>{const p=points[i];return p&&valid(p.x)&&valid(p.y)?{x:p.x*w,y:p.y*h}:null};
 const [a,b]=spec.corners.map(get);if(!a||!b)return null;
 const dx=b.x-a.x,dy=b.y-a.y,ew=Math.hypot(dx,dy);if(ew<14)return null;
 const cross=q=>(-(q.x-a.x)*dy+(q.y-a.y)*dx)/ew/ew;
 const gaps=spec.lids.map(([i,j])=>{const u=get(i),l=get(j);return u&&l?Math.abs(cross(l)-cross(u)):null}).filter(valid).sort((a,b)=>a-b);
 if(!gaps.length)return null;const open=gaps[gaps.length>>1];if(open<.04||open>.65)return null;
 // Source EyeNet webcam crop: width = 1.5 * eye corner distance; preserve target aspect.
 const cw=ew*1.5,ch=cw*H/W,x=(a.x+b.x-cw)/2,y=(a.y+b.y-ch)/2;
 if(Math.min(w,x+cw)-Math.max(0,x)<cw*.88||Math.min(h,y+ch)-Math.max(0,y)<ch*.88)return null;
 return {side,x,y,w:cw,h:ch,pixels:ew,open};
}
export function selectCrop(points,w,h,choice){
 if(EYES[choice])return eyeCrop(points,w,h,choice);
 const r=eyeCrop(points,w,h,'right'),l=eyeCrop(points,w,h,'left');if(!r)return l;if(!l)return r;
 return r.pixels*Math.min(1,r.open/.1)>=l.pixels*Math.min(1,l.open/.1)?r:l;
}
export function eyeTensor(rgba,side){
 if(rgba.length!==W*H*4)throw Error('Invalid eye crop image');
 const n=W*H,gray=new Uint8Array(n),hist=new Uint32Array(256);
 for(let i=0,j=0;i<n;i++,j+=4){const v=Math.round(.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2]);gray[i]=v;hist[v]++}
 const first=hist.findIndex(x=>x>0),min=hist[first],lut=new Float32Array(256);let sum=0;
 // Histogram equalization and [0,1] normalization matching source app.
 if(min===n)return null;
 for(let i=0;i<256;i++){sum+=hist[i];lut[i]=clamp(Math.round((sum-min)*255/(n-min)),0,255)/255}
 const data=new Float32Array(n);for(let y=0;y<H;y++)for(let x=0;x<W;x++)data[y*W+x]=lut[gray[y*W+(side==='right'?W-1-x:x)]];
 return data;
}
export function decodeEye(out,side){
 const t=out?.gaze_pitchyaw;if(t?.dims?.join(',')!=='1,2'||t.data?.length!==2||![...t.data].every(valid))return null;
 const pitch=-t.data[0]*DEG,yaw=t.data[1]*DEG*(side==='right'?-1:1);
 if(Math.abs(yaw)>65||Math.abs(pitch)>55)return null;return {yaw,pitch};
}
export function eyeDirection(pred,settings={},center=null){
 if(!pred||![pred.yaw,pred.pitch].every(valid))return null;
 const s={gentle:1.4,normal:1,sensitive:.72,turbo:.6}[settings.sensitivity]??1;
 const cx=center?.yaw??0,cy=center?.pitch??-5;
 const axis=(n,d,f)=>Math.abs(n)<=d?0:Math.sign(n)*Math.pow(clamp((Math.abs(n)-d)/(f-d),0,1),1.3);
 let x=axis((pred.yaw-cx)*(settings.reverseX?-1:1),5.5*s,22*s),y=axis((pred.pitch-cy)*(settings.reverseY?-1:1),6.5*s,24*s);
 if(Math.abs(x)>Math.abs(y)*3)y=0;else if(Math.abs(y)>Math.abs(x)*3)x=0;
 return {x,y};
}
export const newIntent=()=>({stamp:null,dx:0,dy:0,sx:0,sy:0,x:0,y:0});
export function updateEyeIntent(old,v,stamp,now){
 if(!v||![v.x,v.y,stamp,now].every(valid)||now<stamp||now-stamp>MAX_AGE)return newIntent();
 old=old??newIntent();const gap=old.stamp===null?0:stamp-old.stamp;
 if(old.stamp!==null&&(gap<=0||gap>900))return {...newIntent(),stamp};
 const q={...old,stamp};
 for(const k of ['x','y']){const d='d'+k,s='s'+k,a=Math.sign(v[k]);if(!a){q[d]=q[s]=q[k]=0;continue}if(q[d]!==a){q[d]=a;q[s]=stamp;q[k]=0;continue}
 if(stamp-q[s]<85){q[k]=0;continue}q[k]+=(1-Math.exp(-gap/80))*(v[k]-q[k]);}
 return q;
}
