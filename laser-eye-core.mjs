const finite = x => Number.isFinite(x);
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:NaN};
export const quantile=(a,p)=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[Math.max(0,Math.ceil(p*b.length)-1)]:null};
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
// Image x is intentionally unmirrored. Calibration learns the user-screen mapping.
export function extract(points,aspect=1){
  if(!points||points.length<478||!finite(aspect)||aspect<=0)return null;
  const get=i=>{const p=points[i];return p&&finite(p.x)&&finite(p.y)?{x:p.x*aspect,y:p.y}:null};
  const getEye=(corners, lids, iris)=>{
    const a=get(corners[0]),b=get(corners[1]),u=get(lids[0]),l=get(lids[1]),p=get(iris);
    if(!a||!b||!u||!l||!p)return null;
    const w=dist(a,b);if(w<0.009)return null;
    const dx=(b.x-a.x)/w,dy=(b.y-a.y)/w,c=mid(u,l);
    const x=((p.x-a.x)*dx+(p.y-a.y)*dy)/w;
    const y=(-(p.x-c.x)*dy+(p.y-c.y)*dx)/w;
    const open=Math.abs(-(l.x-u.x)*dy+(l.y-u.y)*dx)/w;
    if(open<.115||x<-.25||x>1.25||Math.abs(y)>.55)return null;
    return {x,y,open,c:mid(a,b),w};
  };
  const a=getEye([33,133],[159,145],468),b=getEye([362,263],[386,374],473),nose=get(1);
  if(!a||!b||!nose)return null;
  const c=mid(a.c,b.c),w=dist(a.c,b.c);if(w<.025)return null;
  const dx=(b.c.x-a.c.x)/w,dy=(b.c.y-a.c.y)/w;
  const hx=((nose.x-c.x)*dx+(nose.y-c.y)*dy)/w;
  const hy=(-(nose.x-c.x)*dy+(nose.y-c.y)*dx)/w;
  const f=[(a.x+b.x)/2,(a.y+b.y)/2,hx,hy,c.x/aspect,c.y,Math.log(w),dy];
  return f.every(finite)?{features:f,eyeOpen:Math.min(a.open,b.open)}:null;
}
export function summarizeSamples(samples){if(samples.length<8)return null;const n=samples[0].length;if(!samples.every(s=>s.length===n&&s.every(finite)))return null;return Array.from({length:n},(_,i)=>median(samples.map(s=>s[i])))}
function solve(A,b){
  const m=A.map((r,i)=>[...r,b[i]]),n=m.length;
  for(let i=0;i<n;i++){
    let pivot=i;for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[pivot][i]))pivot=j;
    if(Math.abs(m[pivot][i])<1e-10)return null;
    [m[i],m[pivot]]=[m[pivot],m[i]];const d=m[i][i];for(let k=i;k<=n;k++)m[i][k]/=d;
    for(let j=0;j<n;j++)if(j!==i){const f=m[j][i];for(let k=i;k<=n;k++)m[j][k]-=f*m[i][k]}
  }
  return m.map(r=>r[n]);
}
// Feature standardization with a floor and stronger regularization of head pose nuisance terms.
export function fit(rows){
  if(rows.length<9||!rows.every(r=>r.f?.length===8&&r.f.every(finite)&&finite(r.x)&&finite(r.y)))return null;
  const center=Array.from({length:8},(_,j)=>mean(rows.map(r=>r.f[j])));
  const floors=[.008,.006,.022,.022,.012,.012,.025,.025];
  const scale=center.map((c,j)=>Math.max(floors[j],Math.sqrt(mean(rows.map(r=>(r.f[j]-c)**2)))));
  // No apparent eye motion across calibration targets means no usable gaze model.
  if(Math.max(...rows.map(r=>r.f[0]))-Math.min(...rows.map(r=>r.f[0]))<.013||
     Math.max(...rows.map(r=>r.f[1]))-Math.min(...rows.map(r=>r.f[1]))<.009)return null;
  const X=rows.map(r=>[1,...r.f.map((v,j)=>(v-center[j])/scale[j])]),n=9;
  const A=Array.from({length:n},(_,j)=>Array.from({length:n},(_,k)=>X.reduce((s,r)=>s+r[j]*r[k],0)+(j===k?(j===0?.00001:j<=2?.20:2.8):0)));
  const solveY=key=>solve(A,Array.from({length:n},(_,j)=>X.reduce((s,r,i)=>s+r[j]*rows[i][key],0)));
  const wx=solveY('x'),wy=solveY('y');
  return wx&&wy&&[...wx,...wy].every(finite)?{center,scale,wx,wy}:null;
}
export function predict(model,f){if(!model||!f||f.length!==8||!f.every(finite))return null;const v=[1,...f.map((x,j)=>(x-model.center[j])/model.scale[j])];const dot=w=>w.reduce((s,x,j)=>s+x*v[j],0);const x=dot(model.wx),y=dot(model.wy);return finite(x)&&finite(y)?{x,y}:null}
export function smooth(previous,p,dt){if(!previous||!finite(dt)||dt>250)return {...p};const a=1-Math.exp(-Math.max(1,dt)/92);return{x:previous.x+a*(p.x-previous.x),y:previous.y+a*(p.y-previous.y)}}
export function measurement(pred,target,w,h){if(!pred||![pred.x,pred.y,target.x,target.y,w,h].every(finite))return null;return Math.hypot((pred.x-target.x)*w,(pred.y-target.y)*h)}
export function dwell(state,zone,time,threshold=700){
 if(!zone)return{zone:null,since:time,latched:false,fire:false,progress:0};
 if(state?.latched)return{...state,fire:false,progress:0}; // must leave ALL zones before any next command
 if(!state||state.zone!==zone)return{zone,since:time,latched:false,fire:false,progress:0};
 const progress=clamp((time-state.since)/threshold,0,1);return{...state,progress,latched:progress>=1,fire:progress>=1};
}

// Use conservative camera settings on small or lower-core devices.
export function cameraProfile(choice,env){
 const mobile=!!env.mobile,low=env.cores>0&&env.cores<=4;
 const name=choice==='auto'?(mobile||low?'light':'detail'):choice;
 return name==='light'?{name,width:480,height:360,fps:24,period:50,sampleMs:2200}: {name:'detail',width:640,height:480,fps:30,period:42,sampleMs:1800};
}
export function nextPeriod(current,computeMs,base){
 if(!finite(computeMs)||computeMs<0)return current;
 return clamp(current*.85+Math.max(base,computeMs*1.35)*.15,base,180);
}
export function viewportEquivalent(a,b){
 return !!(a&&b&&Math.abs(a.w-b.w)<=3&&Math.abs(a.h-b.h)<=8&&Math.abs(a.scale-b.scale)<.005&&a.dpr===b.dpr);
}
export function normalizedError(px,w,h){return finite(px)&&w>0&&h>0?100*px/Math.hypot(w,h):null}
// Experimental adaptive cursor: smooth small fixation noise, release quickly for large eye movements.
// A bounded time constant avoids amplifying tiny frame-to-frame fluctuations.
export function adaptiveSmooth(previous,p,dt){
 if(!previous||!finite(dt)||dt>250)return {...p};
 const distance=Math.hypot(p.x-previous.x,p.y-previous.y);
 const blend=clamp((distance-.022)/.085,0,1);
 const tau=145-(145-26)*blend;
 const a=1-Math.exp(-Math.max(1,dt)/tau);
 return {x:previous.x+a*(p.x-previous.x),y:previous.y+a*(p.y-previous.y)};
}
export function stableSamples(samples){
 const f=summarizeSamples(samples);if(!f)return null;
 const spread=[0,1].map(i=>median(samples.map(s=>Math.abs(s[i]-f[i]))));
 return spread[0]<=.018&&spread[1]<=.014?f:null;
}
export function pairedTarget(baseline,candidate,target,w,h){
 const bx=median(baseline.map(p=>p.x)),by=median(baseline.map(p=>p.y));
 const cx=median(candidate.map(p=>p.x)),cy=median(candidate.map(p=>p.y));
 if(baseline.length<8||candidate.length!==baseline.length)return null;
 const b=measurement({x:bx,y:by},target,w,h),c=measurement({x:cx,y:cy},target,w,h);
 const jitter=(a,x,y)=>median(a.map(p=>measurement(p,{x,y},w,h)));
 return b===null||c===null?null:{baseline:b,candidate:c,baselineJitter:jitter(baseline,bx,by),candidateJitter:jitter(candidate,cx,cy)};
}
