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
  const api={rate,offsetFor,windowFor,dragOffset};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ChartNavigation=api;
})(typeof window==='undefined'?globalThis:window);
