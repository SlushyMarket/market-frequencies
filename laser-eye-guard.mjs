// Explicit arm, neutral reset and fresh-sample dwell. Never actuate from a stale or clamped point.
export const DIRECTIONS=['left','right','in','out'];
export const DWELL_MS=700, MAX_GAP_MS=250, MAX_SAMPLE_AGE_MS=200, NEUTRAL_MS=180;
export function advance(state,zone,stamp,now,eligible=true){
  const invalid=!eligible||!Number.isFinite(stamp)||!Number.isFinite(now)||now<stamp||now-stamp>MAX_SAMPLE_AGE_MS||!state||!state.armed||
    (state.last!==null&&(stamp<=state.last||stamp-state.last>MAX_GAP_MS))||
    (zone!==null&&!DIRECTIONS.includes(zone));
  if(invalid)return {armed:false,last:null,zone:null,since:null,neutralSince:null,ready:false,progress:0,fire:null};
  const s={...state,last:stamp,fire:null,progress:0};
  if(zone===null){
    s.zone=null;s.since=null;s.neutralSince??=stamp;
    if(stamp-s.neutralSince>=NEUTRAL_MS)s.ready=true;
    return s;
  }
  s.neutralSince=null;
  if(!s.ready)return s;
  if(s.zone!==zone){s.zone=zone;s.since=stamp;}
  s.progress=Math.min(1,(stamp-s.since)/DWELL_MS);
  if(s.progress===1){s.ready=false;s.fire=zone;s.zone=null;s.since=null;}
  return s;
}
export function arm(){return {armed:true,last:null,zone:null,since:null,neutralSince:null,ready:false,progress:0,fire:null}}
export function hitZone(p,rects,w,h){
 if(!p||![p.x,p.y,w,h].every(Number.isFinite)||w<=0||h<=0||
    p.x<0||p.x>1||p.y<0||p.y>1)return undefined;
 const x=p.x*w,y=p.y*h;
 const hits=rects.filter(r=>r.visible&&DIRECTIONS.includes(r.zone)&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);
 return hits.length===1?hits[0].zone:hits.length===0?null:undefined;
}
export function qualify(pairs,mode,width,height){
 const max=Math.min(65,Math.min(width,height)*.17),medianMax=Math.min(40,Math.min(width,height)*.105);
 if(!Array.isArray(pairs)||pairs.length!==12||!['baseline','candidate'].includes(mode)||!Number.isFinite(max)||max<=0)return {passed:false,p90:null,median:null,max,medianMax};
 const a=pairs.map(p=>p[mode]).sort((a,b)=>a-b);
 if(!a.every(v=>Number.isFinite(v)&&v>=0))return {passed:false,p90:null,median:null,max,medianMax};
 const p90=a[Math.ceil(a.length*.9)-1],median=(a[5]+a[6])/2;
 return {passed:p90<=max&&median<=medianMax,p90,median,max,medianMax};
}
