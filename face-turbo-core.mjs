// Progressive fixed-center face joystick. No calibration or personal pose capture.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const PROFILES={
 gentle:{dx:6,dy:7,fx:26,fy:29,linear:.25},
 normal:{dx:4.5,dy:5.5,fx:21,fy:23,linear:.32},
 sensitive:{dx:3.2,dy:4.2,fx:15,fy:17,linear:.40},
 turbo:{dx:2.5,dy:3.5,fx:12,fy:15,linear:.45}
};
export function progressiveAxis(value,dead,full,linear=.4){
 if(![value,dead,full,linear].every(Number.isFinite)||dead<0||full<=dead||linear<0||linear>1)return 0;
 const t=clamp((Math.abs(value)-dead)/(full-dead),0,1);
 // Same cubic acceleration principle as touch joystick, with a sensitive linear
 // component so slight movement is intentional rather than effectively ignored.
 return Math.sign(value)*(linear*t+(1-linear)*t*t*t)||0;
}
export function faceTurboVector(p,settings={}){
 if(!p||![p.yaw,p.pitch].every(Number.isFinite))return null;
 const q=PROFILES[settings.sensitivity]??PROFILES.sensitive;
 const yaw=p.yaw-(settings.cameraSide==='left'?-4:settings.cameraSide==='right'?4:0);
 const pitch=p.pitch-(settings.cameraSide==='left'||settings.cameraSide==='right'?0:-6);
 return {x:progressiveAxis(yaw*(settings.reverseX?-1:1),q.dx,q.fx,q.linear),y:progressiveAxis(pitch*(settings.reverseY?-1:1),q.dy,q.fy,q.linear)};
}
export function freshControl(now,stamp,period){
 return [now,stamp,period].every(Number.isFinite)&&now>=stamp&&now-stamp<=Math.min(160,Math.max(85,period*2.2));
}
export function renderStep(now,previous,minInterval){
 if(![now,previous,minInterval].every(Number.isFinite)||now<=previous||now-previous<minInterval-.5)return 0;
 return Math.min(.05,(now-previous)/1000);
}
