// QA86: immediate independent contact acknowledgement. No synthetic activation,
// no layout reads, no change to audio, navigation, selected state or renderers.
(() => {
  'use strict';
  const selectors='button,summary,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],.prototypeNav a';
  const enabled = b => b && !b.disabled && b.getAttribute('aria-disabled')!=='true' && !b.closest('[inert],[hidden]') && b.getAttribute('role')!=='slider';
  const samples=[], activations=[], actionStarts=new WeakMap(), active=new Map(), pending=new WeakMap();
  const diagnostics=new URLSearchParams(location.search).get('perf')==='1'||new URLSearchParams(location.hash.slice(1)).get('perf')==='1'||(()=>{try{return new URLSearchParams(parent.location.hash.slice(1)).get('perf')==='1'||new URLSearchParams(parent.location.search).get('perf')==='1'}catch{return false}})();
  const section=b=>document.getElementById('radarControls')?'radar':b.closest('.prototypeNav')?'nav':b.closest('#chartSection,#chartToolsPanel')?'chart':b.closest('#radioDesk,#dock,#hifi')?'radio':b.closest('#radarCard')?'radar':'other';
  function clear(s) {
    if(pending.get(s.b)===s){s.b.removeAttribute('data-qa86-press');pending.delete(s.b);}
  }
  function finish(s,cancel=false) {
    active.delete(s.id);s.ended=true;s.cancelled=cancel;if(s.row)s.row.cancelled=cancel;
    if(cancel||s.painted)clear(s);
    // A short accepted tap remains acknowledged through the next paint opportunity.
    else requestAnimationFrame(()=>requestAnimationFrame(()=>clear(s)));
  }
  document.addEventListener('pointerdown',e=>{
    if(!e.isTrusted||!e.isPrimary||e.button!==0)return;
    const start=performance.now(),b=e.target.closest?.(selectors);
    if(!enabled(b))return;
    const prior=pending.get(b);if(prior){active.delete(prior.id);clear(prior)}
    const s={id:e.pointerId,b,x:e.clientX,y:e.clientY,ended:false,cancelled:false,painted:false};
    active.set(s.id,s);pending.set(b,s);
    b.setAttribute('data-qa86-press','');
    const end=performance.now();
    if(diagnostics){
      const row={section:section(b),label:(b.getAttribute('aria-label')||b.textContent||b.id).trim().slice(0,50),queueMs:Math.max(0,start-e.timeStamp),handlerMs:end-start,firstRafMs:null,secondRafMs:null,cancelled:false};
      samples.push(row);if(samples.length>200)samples.shift();
      s.row=row;
      requestAnimationFrame(t=>{row.firstRafMs=Math.max(0,performance.now()-e.timeStamp);requestAnimationFrame(()=>{row.secondRafMs=Math.max(0,performance.now()-e.timeStamp);row.cancelled=s.cancelled})});
    }
    requestAnimationFrame(()=>requestAnimationFrame(()=>{s.painted=true}));
  },{capture:true,passive:true});
  document.addEventListener('pointermove',e=>{const s=active.get(e.pointerId);if(s&&Math.hypot(e.clientX-s.x,e.clientY-s.y)>16)finish(s,true)},{capture:true,passive:true});
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{const s=active.get(e.pointerId);if(s)finish(s,type==='pointercancel')},{capture:true,passive:true});
  function reset(){for(const s of active.values())finish(s,true)}
  window.addEventListener('blur',reset);window.addEventListener('pagehide',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
  // Measure full synchronous dispatch separately, without delaying or replacing native actions.
  if(diagnostics) {
    for(const type of ['click','pointerup']){
      window.addEventListener(type,e=>{
        if(!e.isTrusted)return;
        const b=e.target.closest?.(selectors);
        if(!enabled(b))return;
        if(type==='pointerup'&&(e.pointerType!=='touch'||!b.dataset.qa23Timing))return;
        if(type==='click'&&b.dataset.qa23Timing&&e.pointerType==='touch')return;
        actionStarts.set(e,{section:section(b),label:(b.getAttribute('aria-label')||b.textContent||b.id).trim().slice(0,50),type,start:performance.now(),queueMs:Math.max(0,performance.now()-e.timeStamp)});
      },{capture:true,passive:true});
      window.addEventListener(type,e=>{
        const a=actionStarts.get(e);if(!a)return;
        a.dispatchMs=performance.now()-a.start;delete a.start;
        activations.push(a);if(activations.length>200)activations.shift();
      },{passive:true});
    }
  }
  window.mfQa86PressReport=()=>({version:'QA87',method:'pointerdown event timestamp to first/second rAF proxy, not physical screen latency; handler measures only acknowledgement',samples:samples.map(x=>({...x})),activations:activations.map(x=>({...x}))});
})();
