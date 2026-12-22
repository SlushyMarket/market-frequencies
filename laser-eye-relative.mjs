// Relative iris movement, not a screen-point gaze model. All thresholds provisional.
import {median,clamp} from './laser-eye-core.mjs';
export const NEUTRAL_MS=900, INTENT_MS=180, RECENTER_MS=200, MAX_GAP_MS=250;
const valid=f=>Array.isArray(f)&&f.length===8&&f.every(Number.isFinite);
const poseLimit=[.17,.17,.065,.065,.23,.16];
export function headStable(base,f){return valid(base)&&valid(f)&&poseLimit.every((v,i)=>Math.abs(f[i+2]-base[i+2])<=v)}
export function collectNeutral(state,f,t){
 if(!valid(f)||!Number.isFinite(t))return {rows:[],base:null,progress:0};
 let rows=state?.rows??[];
 if(rows.length&&(t<=rows.at(-1).t||t-rows.at(-1).t>MAX_GAP_MS))rows=[];
 rows=[...rows,{f:[...f],t}].filter(r=>t-r.t<=1800);
 const base=Array.from({length:8},(_,i)=>median(rows.map(r=>r.f[i])));
 const stable=rows.every(r=>headStable(base,r.f)&&Math.abs(r.f[0]-base[0])<=.025&&Math.abs(r.f[1]-base[1])<=.018);
 if(!stable)return {rows:[{f:[...f],t}],base:null,progress:0};
 const progress=Math.min(1,(t-rows[0].t)/NEUTRAL_MS);
 return {rows,base:progress===1&&rows.length>=6?base:null,progress};
}
export const newRelativeState=()=>({last:null,neutralSince:null,ready:false,dirX:0,dirY:0,startX:null,startY:null,outX:0,outY:0});
const rate=(delta,dead,full)=>Math.abs(delta)<=dead?0:Math.sign(delta)*Math.pow(clamp((Math.abs(delta)-dead)/(full-dead),0,1),1.35);
export function vector(base,f,sensitivity='normal',reverseX=false,reverseY=false){
 if(!headStable(base,f))return null;
 const a={low:1.35,normal:1,high:.72}[sensitivity]??1;
 // Native video is unmirrored. Positive image-x is the user's left, image-y increases downward.
 const x=rate((f[0]-base[0])*(reverseX?1:-1),.020*a,.100*a);
 const y=rate((f[1]-base[1])*(reverseY?1:-1),.012*a,.065*a);
 return {x,y};
}
export function relativeStep(state,base,f,t,options={}){
 const v=vector(base,f,options.sensitivity,options.reverseX,options.reverseY);
 if(!v||!Number.isFinite(t))return {...newRelativeState(),invalid:true,x:0,y:0,dt:0};
 const old=state??newRelativeState(),gap=old.last===null?0:t-old.last;
 if(gap<0||gap>MAX_GAP_MS||(old.last!==null&&gap===0))return {...newRelativeState(),last:t,invalid:false,x:0,y:0,dt:0};
 const s={...old,last:t,invalid:false,x:0,y:0,dt:Math.min(.085,gap/1000)};
 if(!v.x&&!v.y){s.neutralSince??=t;if(t-s.neutralSince>=RECENTER_MS)s.ready=true;s.dirX=s.dirY=0;s.startX=s.startY=null;s.outX=s.outY=0;return s}
 s.neutralSince=null;
 if(!s.ready)return s;
 const axis=(v,dirKey,startKey,outKey)=>{const d=Math.sign(v);if(!d){s[dirKey]=0;s[startKey]=null;s[outKey]=0;return 0}if(d!==s[dirKey]){s[dirKey]=d;s[startKey]=t;s[outKey]=0;return 0}if(t-s[startKey]<INTENT_MS){s[outKey]=0;return 0}const k=1-Math.exp(-Math.max(0,gap)/55);s[outKey]+=k*(v-s[outKey]);return s[outKey]};
 s.x=axis(v.x,'dirX','startX','outX');s.y=axis(v.y,'dirY','startY','outY');return s;
}
