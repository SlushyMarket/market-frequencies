/* Pure joystick response curve, shared by rendering and navigation. */
(function(root){
  'use strict';
  function rate(displacement, axis, turbo){
    if(!Number.isFinite(displacement))return 0;
    const reach=turbo?(axis==='x'?90:75):105;
    const t=Math.max(0,Math.min(1,(Math.abs(displacement)-6)/reach));
    return Math.sign(displacement)*t*t*t;
  }
  // Signed offset: negative values reserve empty slots beyond the latest candle.
  function offsetFor(offset,count,total){return Math.max(1-count,Math.min(total-count,Math.round(offset)));}
  function windowFor(offset,count,total){
    count=Math.max(1,Math.min(total,Math.round(count)));
    offset=offsetFor(offset,count,total);
    const start=total-offset-count, axisEnd=total-offset;
    return {count,offset,start,end:Math.min(total,axisEnd),axisEnd};
  }
  function dragOffset(offset,dx,count,plot,total){return offsetFor(offset+dx*count/Math.max(1,plot),count,total);}
  // Focus the actual candle under a horizontal plot coordinate, never a future slot.
  function focusAt(g,fraction,total){
    if(!g||!Number.isFinite(fraction)||fraction<0||fraction>=1||!Number.isInteger(total)||total<1)return null;
    const width=g.count??(g.axisEnd-g.start);
    if(!Number.isFinite(width)||width<1)return null;
    const index=Math.floor((g.origin??g.start)+width*fraction);
    if(!Number.isInteger(index)||index<0||index>=g.end||index>=total)return null;
    // A 40% step in zoom, with an odd window for a precisely centered candle when possible.
    const old=Math.min(total,width),min=Math.min(8,total);
    let count=Math.max(min,Math.min(old,Math.round(old*.6)));
    if(count%2===0&&count>min)count--;
    else if(count%2===0&&count<old)count++;
    const offset=offsetFor(total-index-1-Math.floor((count-1)/2),count,total);
    return {...windowFor(offset,count,total),index};
  }
  // Arrow keys move through time; vertical arrows preserve the viewport midpoint.
  function keyWindow(key,offset,count,total,fast=false){
    if(!Number.isInteger(total)||total<1)return null;
    const w=windowFor(offset,count,total),step=fast?Math.max(1,Math.round(w.count*.25)):1;
    let c=w.count,o=w.offset;
    if(key==='ArrowLeft')o+=step;
    else if(key==='ArrowRight')o-=step;
    else if(key==='Home')o=total-c;
    else if(key==='End')o=0;
    else if(key==='ArrowUp'||key==='ArrowDown'){
      const min=Math.min(8,total),center=w.start+w.count/2;
      c=key==='ArrowUp'?Math.max(min,Math.min(c-1,Math.round(c*.85))):Math.min(total,Math.max(c+1,Math.round(c*1.18)));
      o=total-center-c/2;
    }else return null;
    return windowFor(o,c,total);
  }
  // Four blank slots after the last revealed candle; never include unreplayed data.
  function replayWindow(revealed,total){
    const end=Math.max(1,Math.min(total,Math.round(revealed)));
    const count=Math.min(60,end+4),axisEnd=end+4,start=Math.max(0,axisEnd-count);
    return {count,offset:total-axisEnd,start,end,axisEnd};
  }
  // Fractional viewport, integer data bounds. Keep the last real candle visible.
  function fluidWindow(offset,count,total){
    count=Math.max(1,Math.min(total,count));
    offset=Math.max(1-count,Math.min(total-count,offset));
    const origin=total-offset-count,limit=total-offset;
    return {count,offset,origin,start:Math.floor(origin+1e-9),end:Math.min(total,Math.ceil(limit-1e-9)),axisEnd:Math.ceil(limit-1e-9)};
  }
  const GLIDE_DECAY_MS=280,GLIDE_MAX_MS=1100,JOY_DECAY_MS=105,JOY_MAX_MS=380;
  function momentum(v,dt,joystick=false){return v*Math.exp(-Math.max(0,dt)/(joystick?JOY_DECAY_MS:GLIDE_DECAY_MS));}
  function glideDistance(v,dt,joystick=false){const decay=joystick?JOY_DECAY_MS:GLIDE_DECAY_MS;return v*decay*(-Math.expm1(-Math.max(0,dt)/decay));}
  function sampleVelocity(previous,delta,dt){if(!Number.isFinite(delta)||!(dt>0))return previous||0;const instant=Math.max(-2.4,Math.min(2.4,delta/dt));return Number.isFinite(previous)?previous+(instant-previous)*(-Math.expm1(-dt/24)):instant;}
  function releaseVelocity(v,idle){return Number.isFinite(v)&&idle>=0&&idle<100?v*Math.exp(-idle/65):0;}
  function joystickRelease(v,idle,dx,dy){if(Math.abs(dx)<30||Math.abs(dx)<Math.abs(dy)*.8)return 0;const speed=releaseVelocity(v,idle);return Math.abs(speed)<.12?0:Math.sign(speed)*Math.min(.85,Math.abs(speed)*.55);}
  // Visual-only rubber band; data bounds are never relaxed.
  function elasticPixels(pull,plot){if(!Number.isFinite(pull)||!(plot>0))return 0;const cap=Math.min(36,plot*.075);return Math.sign(pull)*cap*(-Math.expm1(-Math.abs(pull)/Math.max(1,cap*2)));}
  function edgePull(raw,bounded,count,plot){return (raw-bounded)*plot/Math.max(1,count);}
  function elasticReturn(x,t){return x*Math.pow(1-Math.max(0,Math.min(1,t/260)),3);}
  // Tolerate skipped frames, but avoid a large jump after a suspension.
  function glideFrameTiming(delta){if(!Number.isFinite(delta)||delta>250)return {stop:true,dt:0};return {stop:false,dt:Math.max(0,Math.min(48,delta))};}
  const api={glideFrameTiming,elasticPixels,edgePull,elasticReturn,rate,offsetFor,windowFor,dragOffset,focusAt,keyWindow,replayWindow,fluidWindow,momentum,glideDistance,sampleVelocity,releaseVelocity,joystickRelease,GLIDE_MAX_MS,JOY_MAX_MS};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ChartNavigation=api;
})(typeof window==='undefined'?globalThis:window);
