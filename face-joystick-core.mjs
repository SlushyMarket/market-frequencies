// Canonical pretrained face-pose steering. No individual baseline or calibration.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=Number.isFinite, deg=180/Math.PI;
export function facePose(matrix,points,w,h){
 if(!matrix||matrix.rows!==4||matrix.columns!==4||matrix.data?.length!==16||![...matrix.data].every(finite)||!points||points.length<468||!finite(w)||!finite(h)||w<100||h<100)return null;
 // MediaPipe web matrix is column-major; reject non-affine or malformed data.
 const m=matrix.data;if(Math.max(Math.abs(m[3]),Math.abs(m[7]),Math.abs(m[11]),Math.abs(m[15]-1))>.03)return null;
 const [nx,ny,nz]=[m[8],m[9],m[10]],norm=Math.hypot(nx,ny,nz);
 const [tx,ty,tz]=[m[12],m[13],m[14]];
 if(norm<.8||norm>1.2||nz<.45||tz>=-4)return null;
 // Face size, NOT iris or eyelid visibility. Closed eyes do not block a head joystick.
 const a=points[234],b=points[454],nose=points[1];
 if(![a,b,nose].every(p=>p&&finite(p.x)&&finite(p.y))||Math.hypot((a.x-b.x)*w,(a.y-b.y)*h)<45)return null;
 if(nose.x<.04||nose.x>.96||nose.y<.04||nose.y>.96)return null;
 // Correct for face translated relative to camera: direction facing the lens is neutral.
 const yaw=-Math.atan2(nx,nz)*deg-Math.atan2(tx,-tz)*deg;
 const pitch=Math.atan2(ny,Math.hypot(nx,nz))*deg-Math.atan2(-ty,Math.hypot(tx,tz))*deg;
 if(Math.abs(yaw)>65||Math.abs(pitch)>55)return null;
 return {yaw,pitch};
}
function axis(v,dead,full){if(Math.abs(v)<=dead)return 0;return Math.sign(v)*Math.pow(clamp((Math.abs(v)-dead)/(full-dead),0,1),1.15)}
export function faceVector(p,settings={}){
 if(!p||![p.yaw,p.pitch].every(finite))return null;
 const s={gentle:1.3,normal:1,sensitive:.72}[settings.sensitivity]??1;
 // A fixed wide deadzone accommodates normal viewing below the camera. No captured resting pose.
 const yaw=p.yaw-(settings.cameraSide==='left'?-4:settings.cameraSide==='right'?4:0);
 const pitch=p.pitch-(settings.cameraSide==='left'||settings.cameraSide==='right'?0:-6);
 return {x:axis(yaw*(settings.reverseX?-1:1),7*s,24*s),y:axis(pitch*(settings.reverseY?-1:1),9*s,27*s)};
}
export function motionVector(rate,angle=0,settings={}){
 if(!rate||![rate.beta,rate.gamma].every(finite))return null;
 // Device rotation rate around screen vertical/horizontal axes, not a resting tilt baseline.
 const a=((angle%360)+360)%360;
 let x=rate.gamma,y=-rate.beta;
 if(a===90)[x,y]=[-y,x];else if(a===270)[x,y]=[y,-x];else if(a===180)[x,y]=[-x,-y];
 const s={gentle:1.3,normal:1,sensitive:.72}[settings.sensitivity]??1;
 return {x:axis(x*(settings.reverseX?-1:1),8*s,70*s),y:axis(y*(settings.reverseY?-1:1),8*s,70*s)};
}
export const emptyIntent=()=>({stamp:null,x:0,y:0,dirX:0,dirY:0,startX:null,startY:null,dt:0});
export function step(previous,vector,stamp,now,hold=75){
 const old=previous??emptyIntent();
 if(!vector||![vector.x,vector.y,stamp,now].every(finite)||now<stamp||now-stamp>160)return emptyIntent();
 const gap=old.stamp===null?0:stamp-old.stamp;if(old.stamp!==null&&(gap<=0||gap>220))return {...emptyIntent(),stamp};
 const s={...old,stamp,dt:Math.min(.085,gap/1000)};
 for(const k of ['X','Y']){
 const key=k.toLowerCase(),d='dir'+k,start='start'+k,r=clamp(vector[key],-1,1),sign=Math.sign(r);
 if(!sign){s[d]=0;s[start]=null;s[key]=0;continue}
 if(sign!==s[d]){s[d]=sign;s[start]=stamp;s[key]=0;continue}
 if(stamp-s[start]<hold){s[key]=0;continue}
 const a=1-Math.exp(-gap/45);s[key]+=a*(r-s[key]);
 }
 return s;
}
