// One eye, one local five-target calibration. No need for the opposite eye.
export const TARGETS=[{name:'Center',x:0,y:0},{name:'Left',x:-1,y:0},{name:'Right',x:1,y:0},{name:'Up',x:0,y:1},{name:'Down',x:0,y:-1}];
export const STORAGE_KEY='mf.dominant-eye.v1';
const finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:NaN};
const EYES={right:{corners:[33,133],lids:[[159,145],[158,153],[160,144]],iris:468},left:{corners:[362,263],lids:[[386,374],[385,380],[387,373]],iris:473}};
export function eyeReading(points,w,h,eye,pose=null){
 const spec=EYES[eye];if(!spec||!points||!finite(w)||!finite(h)||w<100||h<100)return null;
 const get=i=>{const p=points[i];return p&&finite(p.x)&&finite(p.y)?{x:p.x*w,y:p.y*h}:null};
 const [a,b]=spec.corners.map(get),p=get(spec.iris);if(!a||!b||!p)return null;
 const dx=b.x-a.x,dy=b.y-a.y,width=Math.hypot(dx,dy);if(width<12||p.x<3||p.x>w-3||p.y<3||p.y>h-3)return null;
 const ux=dx/width,uy=dy/width;
 const along=q=>((q.x-a.x)*ux+(q.y-a.y)*uy)/width;
 const cross=q=>(-(q.x-a.x)*uy+(q.y-a.y)*ux)/width;
 const gaps=spec.lids.map(([i,j])=>{const u=get(i),l=get(j);return u&&l?Math.abs(cross(l)-cross(u)):null}).filter(finite);
 if(!gaps.length)return null;const open=median(gaps);
 // Only reject convincingly closed or tiny eye; tolerant to squint and angled head.
 if(open<.045||open>.65)return null;
 const x=along(p),y=cross(p);if(x<-.08||x>1.08||Math.abs(y)>.42)return null;
 const ring=[1,2,3,4].map(i=>get(spec.iris+i)).filter(Boolean);
 if(ring.length===4){const rx=ring.reduce((s,q)=>s+q.x,0)/4,ry=ring.reduce((s,q)=>s+q.y,0)/4,diam=2*ring.reduce((s,q)=>s+Math.hypot(q.x-rx,q.y-ry),0)/4/width;if(diam<.07||diam>.85||Math.hypot(p.x-rx,p.y-ry)>width*.18)return null}
 return {eye,u:x,v:y,width:width/Math.min(w,h),pixels:width,open,pose:pose&&finite(pose.yaw)&&finite(pose.pitch)?{yaw:pose.yaw,pitch:pose.pitch}:null};
}
export function chooseEye(points,w,h,choice,pose=null){
 if(EYES[choice])return eyeReading(points,w,h,choice,pose);
 const a=eyeReading(points,w,h,'right',pose),b=eyeReading(points,w,h,'left',pose);
 if(!a)return b;if(!b)return a;
 return a.pixels*Math.min(1,a.open/.1)>=b.pixels*Math.min(1,b.open/.1)?a:b;
}
export function summarize(readings){
 if(readings.length<6||readings.some(r=>!r||r.eye!==readings[0].eye||![r.u,r.v,r.width].every(finite)))return null;
 const u=median(readings.map(r=>r.u)),v=median(readings.map(r=>r.v)),width=median(readings.map(r=>r.width));
 const du=median(readings.map(r=>Math.abs(r.u-u))),dv=median(readings.map(r=>Math.abs(r.v-v)));
 if(du>.018||dv>.014)return null;
 const p=readings.filter(r=>r.pose).map(r=>r.pose),pose=p.length>=readings.length*.6?{yaw:median(p.map(r=>r.yaw)),pitch:median(p.map(r=>r.pitch))}:null;
 return {eye:readings[0].eye,u,v,width,pose,du,dv};
}
export function fitCalibration(samples,orientation){
 if(!Array.isArray(samples)||samples.length!==5||!['portrait','landscape-left','landscape-right'].includes(orientation))return {error:'Five targets are required'};
 const [c,l,r,u,d]=samples;if(samples.some(s=>!s||!EYES[s.eye]||s.eye!==c.eye||![s.u,s.v,s.width].every(finite)))return {error:'Use the same visible eye for every target'};
 if(samples.some(s=>s.width/c.width<.65||s.width/c.width>1.55||(s.pose&&c.pose&&(Math.abs(s.pose.yaw-c.pose.yaw)>16||Math.abs(s.pose.pitch-c.pose.pitch)>16))))return {error:'Head position changed during setup. Hold your face steady and follow the dots with your eye.'};
 const h={u:(r.u-l.u)/2,v:(r.v-l.v)/2},v={u:(u.u-d.u)/2,v:(u.v-d.v)/2},hn=Math.hypot(h.u,h.v),vn=Math.hypot(v.u,v.v),det=h.u*v.v-h.v*v.u;
 if(hn<.018)return {error:'Left/right movement too small. Follow the targets with only your eye.',axis:'horizontal'};
 if(vn<.008)return {error:'Up/down movement too small. Look clearly at the upper and lower dots.',axis:'vertical'};
 if(Math.abs(det)<.28*hn*vn)return {error:'Horizontal and vertical eye movements were too similar. Retry with your head still.'};
 const model={version:1,eye:c.eye,orientation,center:{u:c.u,v:c.v},h,v,width:c.width,pose:c.pose??null,createdAt:new Date().toISOString()};
 for(let i=1;i<5;i++){const p=project(model,samples[i]),t=TARGETS[i],main=p?(t.x?p.x*t.x:p.y*t.y):0,cross=p?(t.x?p.y:p.x):1;if(main<.40||main>1.70||Math.abs(cross)>.65)return {error:'Targets did not agree. Keep the same head position and retry.',axis:t.x?'horizontal':'vertical'};}
 return {model};
}
export function validateModel(m){
 if(!m||m.version!==1||!EYES[m.eye]||!['portrait','landscape-left','landscape-right'].includes(m.orientation)||![m.center?.u,m.center?.v,m.h?.u,m.h?.v,m.v?.u,m.v?.v,m.width].every(finite)||m.width<.015||m.width>.7)return false;
 if(m.pose&&![m.pose.yaw,m.pose.pitch].every(finite))return false;
 const hn=Math.hypot(m.h.u,m.h.v),vn=Math.hypot(m.v.u,m.v.v),det=m.h.u*m.v.v-m.h.v*m.v.u;
 return hn>=.018&&vn>=.008&&hn<.85&&vn<.75&&Math.abs(det)>=.28*hn*vn;
}
export function project(m,r){
 if(!validateModel(m)||!r||r.eye!==m.eye||![r.u,r.v,r.width].every(finite))return null;
 const du=r.u-m.center.u,dv=r.v-m.center.v,det=m.h.u*m.v.v-m.h.v*m.v.u;
 return {x:(du*m.v.v-dv*m.v.u)/det,y:(m.h.u*dv-m.h.v*du)/det};
}
export function eyeVector(m,r,settings={}){
 if(!validateModel(m)||!r||r.eye!==m.eye)return {reason:'eye'};
 const ratio=r.width/m.width;if(!finite(ratio)||ratio<.53||ratio>1.85)return {reason:'distance'};
 if(m.pose&&r.pose&&(Math.abs(m.pose.yaw-r.pose.yaw)>24||Math.abs(m.pose.pitch-r.pose.pitch)>22))return {reason:'pose'};
 const p=project(m,r);if(!p||Math.abs(p.x)>3||Math.abs(p.y)>3)return {reason:'range'};
 const dead={gentle:.39,normal:.28,sensitive:.20}[settings.sensitivity]??.28;
 const axis=n=>Math.abs(n)<=dead?0:Math.sign(n)*Math.pow(clamp((Math.abs(n)-dead)/(1-dead),0,1),1.1);
 let x=axis(p.x*(settings.reverseX?-1:1)),y=axis(p.y*(settings.reverseY?-1:1));
 // suppress unintended cross-axis motion while retaining deliberate diagonals
 if(Math.abs(x)>Math.abs(y)*2.7)y=0;else if(Math.abs(y)>Math.abs(x)*2.7)x=0;
 return {vector:{x,y}};
}
export function readProfiles(storage){
 try{const raw=JSON.parse(storage.getItem(STORAGE_KEY)||'[]');return Array.isArray(raw)?raw.filter(validateModel).slice(-6):[]}catch{return []}
}
export function writeProfile(storage,model){if(!validateModel(model))return false;try{const others=readProfiles(storage).filter(x=>x.eye!==model.eye||x.orientation!==model.orientation);storage.setItem(STORAGE_KEY,JSON.stringify([...others,model].slice(-6)));return true}catch{return false}}
export function matchingProfile(profiles,orientation,choice){return [...profiles].reverse().find(x=>validateModel(x)&&x.orientation===orientation&&(choice==='auto'||x.eye===choice))??null}
