/* Market Frequencies analytics — no UI or market-data modifications. */
(() => {
  'use strict';
  const host = location.hostname;
  const production = ['frequencies.slushymarkets.com', 'market-frequencies.vercel.app',
    'market-frequencies-slushy-markets-1e08f667.vercel.app',
    'market-frequencies-git-main-slushy-markets-1e08f667.vercel.app'].includes(host);
  const qaVisit = new URLSearchParams(location.search).get('utm_source') === 'mission_control';
  // Noncanonical deployment URLs are opt-in QA only. Verify target=preview before testing.
  const preview = qaVisit && host.startsWith('market-frequencies-') && host.endsWith('.vercel.app');
  if (!production && !preview) return;
  // QA test visits to public aliases must not inflate product metrics.
  if (production && qaVisit) return;
  const prefix = production ? 'mf_' : 'qa_mf_';
  const allowed = new Set(['radar_open','chart_open','radio_open','chart_asset',
    'timeframe_change','joystick_pan','joystick_zoom','indicator_toggle',
    'sonar_replay_request','radio_play_request','radio_station_select']);
  let sent = 0;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', event => {
    try {
      if (typeof event.url !== 'string') return null;
      const url = new URL(event.url, location.origin);
      if (url.origin !== location.origin) return null;
      url.search = ''; url.hash = '';
      return {...event, url: url.toString()};
    } catch { return null; }
  });
  // Only fixed event names; no text, identifiers, prices, or pointer coordinates sent.
  function track(name) {
    if (!allowed.has(name) || sent >= 120) return;
    sent++;
    try { window.va('event', {name: prefix + name}); } catch {}
  }
  const viewEvents = {radarCard:'radar_open', chartSection:'chart_open', dock:'radio_open'};
  let previousView;
  const detectView = () => {
    const view = document.body.dataset.view;
    if (view === previousView) return;
    previousView = view;
    if (Object.hasOwn(viewEvents, view)) track(viewEvents[view]);
  };
  new MutationObserver(detectView).observe(document.body, {attributes:true, attributeFilter:['data-view']});
  detectView();
  document.addEventListener('change', e => {
    if (!e.isTrusted) return;
    if (e.target.id === 'assetSelect') track('chart_asset');
    else if (['sonarToggle','toggleVolume'].includes(e.target.id)) track('indicator_toggle');
  }, true);
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const button = e.target.closest?.('button');
    if (!button || button.disabled) return;
    if (button.matches('.timeframePills button[data-timeframe]') && button.getAttribute('aria-pressed') !== 'true')
      track('timeframe_change');
    else if (button.id === 'sonarPlay' && /^listen replay$/i.test(button.textContent.trim()))
      track('sonar_replay_request');
    else if (button.id === 'hifiPlay' && button.getAttribute('aria-label') === 'Play')
      track('radio_play_request');
    else if (button.closest('#hifiStations') && button.getAttribute('aria-pressed') !== 'true')
      track('radio_station_select');
  }, true);
  // Count completed joystick gestures, never each intermediate motion.
  const gestures = new Map();
  const threshold = 18;
  document.addEventListener('pointerdown', e => {
    if (!e.isTrusted || e.button !== 0 || document.body.dataset.view !== 'chartSection' ||
        document.body.dataset.navigation !== 'joystick' ||
        !e.target.closest?.('#chartTouch') || e.target.closest?.('button,input,select,a') ||
        window.chartTools?.mode() !== 'pan' || document.getElementById('chartMessage')?.hidden === false) return;
    // Exclude ambiguous multi-pointer gestures until independently validated.
    if (gestures.size) { gestures.clear(); return; }
    if (e.isPrimary === false) return;
    gestures.set(e.pointerId, {x:e.clientX, y:e.clientY, dx:0, dy:0});
  }, true);
  function update(e) {
    const g = gestures.get(e.pointerId);
    if (!e.isTrusted || !g) return;
    g.dx = Math.max(g.dx, Math.abs(e.clientX-g.x));
    g.dy = Math.max(g.dy, Math.abs(e.clientY-g.y));
  }
  document.addEventListener('pointermove', update, true);
  document.addEventListener('pointerup', e => {
    if (!e.isTrusted) return;
    update(e);
    const g = gestures.get(e.pointerId);
    gestures.delete(e.pointerId);
    if (!g || document.body.dataset.view !== 'chartSection' || document.body.dataset.navigation !== 'joystick') return;
    if (g.dx >= threshold) track('joystick_pan');
    if (g.dy >= threshold) track('joystick_zoom');
  }, true);
  document.addEventListener('pointercancel', e => gestures.delete(e.pointerId), true);
  window.addEventListener('blur', () => gestures.clear());
  const script = document.createElement('script');
  script.src = '/_vercel/insights/script.js';
  script.defer = true;
  document.head.append(script);
})();

;
/* Pure joystick response curve, shared by rendering and navigation. */
(function(root){
  'use strict';
  const JOY_SPEED_CAP=1;
  function joystickRadius(axis,turbo){return 6+(turbo?(axis==='x'?90:75):105);}
  function joystickTravel(displacement,axis,turbo){
    if(!Number.isFinite(displacement))return 0;
    return Math.max(0,Math.min(1,(Math.abs(displacement)-6)/(joystickRadius(axis,turbo)-6)));
  }
  function rate(displacement,axis,turbo){
    if(!Number.isFinite(displacement))return 0;
    const t=joystickTravel(displacement,axis,turbo);
    return Math.sign(displacement)*t*t*t*JOY_SPEED_CAP;
  }
  // Device orientation projected into screen coordinates, independent of compass heading.
  function tiltAngles(beta,gamma,screenAngle=0){
    if(![beta,gamma,screenAngle].every(Number.isFinite))return null;
    const r=Math.PI/180,b=beta*r,g=gamma*r,a=screenAngle*r;
    const x=-Math.cos(b)*Math.sin(g),y=Math.sin(b),z=Math.cos(b)*Math.cos(g);
    // ScreenOrientation.angle rotates the screen axes relative to the device.
    // At 90 degrees, screen right is -device Y and screen up is +device X.
    const sx=x*Math.cos(a)-y*Math.sin(a),sy=x*Math.sin(a)+y*Math.cos(a);
    if(Math.hypot(sy,z)<.18)return null; // nearly edge-on: pitch is ambiguous
    return {roll:Math.atan2(-sx,Math.hypot(sy,z))/r,pitch:Math.atan2(sy,z)/r};
  }
  function tiltDelta(a,b){return ((a-b+540)%360)-180;}
  const TILT_DEADZONE=2,TILT_FULL=17,TILT_CAP=.38,TILT_ATTACK=.04,TILT_RELEASE=.115,TILT_CUTOFF=.004;
  function tiltRate(degrees){
    if(!Number.isFinite(degrees))return 0;
    const t=Math.max(0,Math.min(1,(Math.abs(degrees)-TILT_DEADZONE)/(TILT_FULL-TILT_DEADZONE)));
    return Math.sign(degrees)*TILT_CAP*Math.pow(t,1.7);
  }
  // Analytic damped velocity, integrated across each frame. Reversal cancels
  // old momentum immediately; reduced motion bypasses the glide.
  function tiltMotion(previous,target,dt,reduced=false){
    if(![previous,target,dt].every(Number.isFinite)||dt<=0)return {velocity:0,rate:0};
    dt=Math.min(dt,.05);
    previous=Math.max(-TILT_CAP,Math.min(TILT_CAP,previous));
    target=Math.max(-TILT_CAP,Math.min(TILT_CAP,target));
    if(reduced)return {velocity:target,rate:target};
    if(previous*target<0)previous=0;
    if(target===0&&Math.abs(previous)<TILT_CUTOFF)return {velocity:0,rate:0};
    const tau=Math.abs(target)<Math.abs(previous)?TILT_RELEASE:TILT_ATTACK;
    const k=-Math.expm1(-dt/tau);
    let velocity=previous+(target-previous)*k;
    const rate=target+(previous-target)*k*tau/dt;
    if(target===0&&Math.abs(velocity)<TILT_CUTOFF)velocity=0;
    return {velocity,rate};
  }
  function tiltWindow(offset,count,total,vx,vy,dt,turbo){
    if(![offset,count,total,vx,vy,dt].every(Number.isFinite)||total<1||dt<=0)return null;
    dt=Math.min(dt,.05);
    const center=total-offset-count/2,c=Math.max(Math.min(8,total),Math.min(total,count*Math.exp(-vy*dt*(turbo?9:2.5))));
    const next=Math.max(c/2,Math.min(total+c/2-1,center+vx*dt*(turbo?Math.max(c*8,total*2.5):c*1.8)));
    return fluidWindow(total-next-c/2,c,total);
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
  const api={glideFrameTiming,elasticPixels,edgePull,elasticReturn,rate,joystickRadius,joystickTravel,JOY_SPEED_CAP,tiltAngles,tiltDelta,tiltRate,tiltMotion,TILT_DEADZONE,TILT_FULL,TILT_CAP,TILT_ATTACK,TILT_RELEASE,TILT_CUTOFF,tiltWindow,offsetFor,windowFor,dragOffset,focusAt,keyWindow,replayWindow,fluidWindow,momentum,glideDistance,sampleVelocity,releaseVelocity,joystickRelease,GLIDE_MAX_MS,JOY_MAX_MS};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ChartNavigation=api;
})(typeof window==='undefined'?globalThis:window);

;
// Page-local, bounded, versioned encoded audio cache. No persistent private data.
function createBriefingCache({fetcher=fetch,urls=URL,limit=3*1024*1024,onChange=()=>{},pinned=()=>false}={}) {
  const entries=new Map(),retired=new Set();
  let bytes=0,job=null;
  const valid=p=>typeof p==='string'&&/^\/briefings\/[a-z0-9-]+\.mp3$/.test(p);
  function reap(){
    for(const e of retired)if(!pinned(e.url)){urls.revokeObjectURL(e.url);bytes-=e.size;retired.delete(e)}
  }
  function drop(path){const e=entries.get(path);if(!e)return;entries.delete(path);retired.add(e);reap()}
  function get(path,revision){const e=entries.get(path);return e&&e.revision===revision?e.url:null}
  function cancel(){if(job)job.controller.abort()}
  async function warm(path,revision){
    if(!valid(path)||!revision||job||get(path,revision))return false;
    const controller=new AbortController();job={controller,path};
    drop(path);reap();
    const timeout=setTimeout(()=>controller.abort(),8000);
    let retryable=false;
    try{
      const r=await fetcher(path+'?v='+encodeURIComponent(revision),{signal:controller.signal,credentials:'same-origin',cache:'default',priority:'low'});
      if(!r.ok){retryable=r.status>=500&&r.status<=599;return false;}
      if(controller.signal.aborted||!/^audio\/(mpeg|mp3|x-mpeg)(?:;|$)/i.test(r.headers.get('content-type')||''))return false;
      const declared=Number(r.headers.get('content-length'));
      if(declared>512*1024||bytes+declared>limit)return false;
      const blob=await r.blob();
      if(controller.signal.aborted||!blob.size||blob.size>512*1024||bytes+blob.size>limit)return false;
      const url=urls.createObjectURL(blob);entries.set(path,{url,revision,size:blob.size});bytes+=blob.size;
      return true;
    }catch{retryable=true;return false}finally{clearTimeout(timeout);job=null;onChange({path,revision,canceled:controller.signal.aborted,retryable:retryable||controller.signal.aborted})}
  }
  function invalidate(path,revision){if(job?.path===path)cancel();if(entries.get(path)?.revision!==revision)drop(path)}
  return {get,warm,cancel,invalidate,reap,stats:()=>({count:entries.size,bytes,busy:!!job})};
}
// Reuse two media elements. The old voice can fade without delaying the new
// play() past the trusted tap. Only the current attempt owns events and retries.
function createRadioPlayer(first, hooks) {
  'use strict';
  let level = .88;
  const fadeMs = 46, maxRetries = 2;
  const deck = media => ({media, node: null, gain: null, fading: 0, ramp: 0, muteTimer: 0});
  let decks = [deck(first)], front = decks[0], ctx, nativeOnly = false;
  let session = null, muted = false, previousTap = -Infinity, rapid = 0;

  function second() {
    const m = document.createElement('audio');
    m.preload = 'none';
    first.parentNode.append(m);
    return deck(m);
  }
  function wake() {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      try { Promise.resolve(ctx.resume()).catch(() => {}); } catch {}
    }
  }
  function connect(d) {
    if (nativeOnly) {
      if (d.node) replaceWithNative(d);
      return;
    }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) { nativeOnly = true; return; }
      ctx ||= new C();
      wake();
      if (d.node) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      d.node = ctx.createMediaElementSource(d.media);
      d.node.connect(gain);
      if (typeof ctx.createAnalyser === 'function') {
        try { const analyser=ctx.createAnalyser(); analyser.fftSize=256; gain.connect(analyser); d.analyser=analyser; } catch {} 
      }
      d.gain = gain.gain;
      // quiet() may have used native volume before the graph was attached.
      // Once routed through Web Audio, only the gain node should attenuate.
      d.media.volume = 1;
    } catch {
      if (!d.node) nativeOnly = true;
      else replaceWithNative(d);
    }
  }
  function replaceWithNative(d) {
    // A media element cannot be detached from a stalled Web Audio graph.
    nativeOnly = true;
    const m = d.media, fresh = document.createElement('audio');
    fresh.id = m.id;
    fresh.preload = 'none';
    m.pause();
    m.removeAttribute('src');
    m.load();
    m.replaceWith(fresh);
    if (first === m) first = fresh;
    try { d.node?.disconnect(); } catch {}
    d.media = fresh;
    d.unlocked = false;
    d.node = d.gain = d.analyser = null;
  }
  function ramp(d, value, ms = fadeMs) {
    clearInterval(d.ramp);
    if (d.gain) {
      const p = d.gain, t = ctx.currentTime;
      if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t);
      else {
        const v = p.value;
        p.cancelScheduledValues(t);
        p.setValueAtTime(v, t);
      }
      if (ms) p.linearRampToValueAtTime(value, t + ms / 1000);
      else p.setValueAtTime(value, t);
      return;
    }
    // Native fallback for browsers without a usable Web Audio context.
    const start = performance.now(), old = d.media.volume;
    if (!ms) { d.media.volume = value; return; }
    d.ramp = setInterval(() => {
      const fraction = Math.min(1, (performance.now() - start) / ms);
      d.media.volume = Math.max(0, Math.min(1, old + (value - old) * fraction));
      if (fraction >= 1) clearInterval(d.ramp);
    }, 8);
  }
  function quiet(d) {
    clearTimeout(d.fading);
    clearTimeout(d.muteTimer);
    d.fading = 0;
    ramp(d, 0, 0);
    d.media.pause();
  }
  function release(d) {
    if (d.fading) return;
    if (d.media.paused || d.media.muted || d.media.readyState < 2) return quiet(d);
    ramp(d, 0);
    d.fading = setTimeout(() => quiet(d), fadeMs + 8);
  }
  function invalidate(s) {
    s.attempt++;
    clearTimeout(s.scrub);
    clearTimeout(s.restore);
    s.scrubbing = false;
    clearTimeout(s.pending);
    clearTimeout(s.retry);
    clearInterval(s.watch);
    s.remove?.();
    s.remove = null;
  }
  function stop(fade = true) {
    if (session) invalidate(session);
    session = null;
    for (const d of decks) fade ? release(d) : quiet(d);
  }
  function choose(src) {
    // Under a flurry of taps, prefer reusing the still-silent loading deck.
    const ready = decks.find(d => d.media.getAttribute('src') === src && !d.media.error);
    if (ready) front = ready;
    else if (front.fading) {
      if (decks.length === 1) decks.push(second());
      const next = decks.find(d => d !== front);
      if (!next.fading) front = next;
    }
    for (const d of decks) d.media.removeAttribute('id');
    front.media.id = 'authentic';
    quiet(front);
    connect(front);
  }
  // One selected station may be buffered silently, only when playback is idle.
  // Never play or unlock audio from a preload, and never replace an active deck.
  function prepare(src,cached=null) {
    if(session||document.hidden||typeof src!=='string'||!/^\/briefings\/[a-z0-9-]+\.mp3$/.test(src))return false;
    src=cached||src;
    if(decks.some(d=>d.media.getAttribute('src')===src&&!d.media.error))return true;
    const d=decks.find(d=>!d.fading&&d.media.paused);
    if(!d)return false;
    d.media.preload='auto';d.media.src=src;
    return true;
  }
  function start(src, cached=null) {
    const mediaSrc=cached||src;
    const startedAt=performance.now();
    stop();
    choose(mediaSrc);
    const s = session = {src:mediaSrc,original:src,cached:!!cached, attempt: 0, failures: 0, hold: false, position: 0, audible: false,startedAt,initialReady:front.media.getAttribute("src")===mediaSrc?front.media.readyState:0,reported:false};
    const now = performance.now();
    rapid = now - previousTap < 90 ? rapid + 1 : 0;
    previousTap = now;
    // Collapse dense bursts only on a deck already unlocked by a gesture.
    // Fresh decks and normal taps always call play() in the input handler.
    if (rapid >= 2 && front.unlocked && ctx?.state === 'running' && !(front.media.getAttribute('src')===mediaSrc && front.media.readyState>=2 && !front.media.error)) {
      hooks.status('Tuning…');
      s.pending = setTimeout(() => {
        if (session === s && !s.hold) attempt(s, true, true);
      }, 24);
    } else attempt(s, true, true);
  }
  function attempt(s, reload, reuseReady = false) {
    invalidate(s);
    const id = s.attempt, d = front, m = d.media;
    s.loaded = true;
    const live = () => session === s && s.attempt === id && !s.hold;
    let last = performance.now(), lastTime = -1, interrupted = 0, clock = ctx?.currentTime;
    s.audible = false;
    const listeners = [];
    const on = (type, fn) => {
      const listener = () => { if (live()) fn(); };
      listeners.push([type, listener]);
      m.addEventListener(type, listener);
    };
    s.remove = () => listeners.forEach(([type, fn]) => m.removeEventListener(type, fn));
    function fail(error, native = false) {
      if (!live()) return;
      invalidate(s);
      quiet(d);
      if (native) replaceWithNative(d);
      if (error?.name === 'NotAllowedError' || s.failures >= maxRetries) {
        stop(false);
        hooks.failed(error?.name === 'NotAllowedError');
        return;
      }
      // A blob URL is an optimization only. Recover through the original file.
      if(s.cached){s.src=s.original;s.cached=false;}
      const wait = ++s.failures * 240, ticket = s.attempt;
      hooks.status('Reconnecting…');
      s.retry = setTimeout(() => {
        if (session === s && !s.hold && ticket === s.attempt) attempt(s, true);
      }, wait);
    }
    function playing() {
      if (!live() || m.paused || m.readyState < 2 || m.error || m.ended) return;
      if (!s.audible && !s.scrubbing) {
        d.unlocked = true;
        s.audible = true;
        ramp(d, muted ? 0 : level);
        if(!s.reported){s.reported=true;hooks.latency?.({ms:performance.now()-s.startedAt,ready:s.initialReady,muted,cached:s.cached,station:s.original.split("/").pop().replace(".mp3","").toUpperCase(),retries:s.failures});}
      }
      last = performance.now();
      hooks.status('Slushy Radio · recorded briefing');
      hooks.progress(m);
    }
    function progress() {
      if (m.readyState < 1 || m.error) return;
      if (!s.scrubbing && !m.seeking && Number.isFinite(m.currentTime)) s.position = m.currentTime;
      if (m.currentTime !== lastTime) {
        last = performance.now();
        lastTime = m.currentTime;
      }
      if (!s.scrubbing) hooks.progress(m);
    }
    on('seeked', () => { if (!m.seeking && s.scrubbing && !s.scrub) restoreLevel(s); });
    on('error', () => { if (m.error) fail(m.error); });
    on('playing', playing);
    on('timeupdate', progress);
    on('loadedmetadata', () => {
      if (s.position > 0 && Number.isFinite(m.duration) && s.position < m.duration) {
        try { m.currentTime = s.position; } catch {}
      }
      progress();
    });
    on('waiting', () => { if (m.readyState < 3) hooks.status('Buffering…'); });
    on('ended', () => {
      if (!m.ended) return;
      stop(false);
      hooks.ended();
    });
    on('pause', () => {
      if (m.paused && !m.ended && !m.error && s.audible) {
        // Explicit controls invalidate this listener before pausing. An
        // unsolicited foreground pause may be a browser audio interruption.
        // Do not restart background playback; respect the existing hold path.
        if (document.hidden) { pause(); hooks.interrupted(); return; }
        if (!m.seeking && Number.isFinite(m.currentTime)) s.position = m.currentTime;
        // Share the existing bounded retry budget and session cancellation.
        fail(null);
      }
    });
    clearTimeout(d.muteTimer);
    m.muted = muted;
    ramp(d, 0, 0);
    wake();
    hooks.status('Tuning…');
    s.watch = setInterval(() => {
      if (!live()) return;
      if (document.hidden) { last = performance.now(); interrupted = 0; clock = ctx?.currentTime; return; }
      const now = performance.now();
      const frozen = d.gain && s.audible && clock === ctx.currentTime;
      clock = ctx?.currentTime;
      if (d.gain && (ctx.state !== 'running' || frozen)) {
        wake();
        if (!interrupted) interrupted = now;
        if (now - interrupted >= 1250) fail(null, true);
        last = now;
        return;
      }
      interrupted = 0;
      if (m.error) { fail(m.error); return; }
      if (m.currentTime !== lastTime && !m.paused) progress();
      if (now - last > 4500) fail();
    }, 500);
    try {
      if (reload) {
        // Reload failed resources even when the URL hasn't changed.
        if (m.getAttribute('src') === s.src) {
          if(reuseReady&&!m.error){
            if(m.readyState>=1&&m.currentTime!==0)m.currentTime=0;
            // Continue the existing in-progress preload rather than discarding it.
          }else m.load();
        }
        else m.src = s.src;
      }
      Promise.resolve(m.play()).then(playing, err => fail(err));
    } catch (e) { fail(e); }
  }
  function pause() {
    const s = session;
    if (!s || s.hold) return;
    s.hold = true;
    invalidate(s);
    if (s.loaded && front.media.readyState >= 1 && !front.media.error) s.position = front.media.currentTime;
    release(front);
    hooks.status('Paused');
  }
  function resume() {
    const s = session;
    if (!s || !s.hold) return;
    s.hold = false;
    quiet(front);
    const m = front.media;
    if (s.loaded && m.readyState >= 1 && !m.error) {
      try { m.currentTime = s.position; } catch {}
    }
    attempt(s, Boolean(!s.loaded || m.error || !m.readyState));
  }
  function setMuted(value) {
    muted = value;
    if (!muted) wake();
    for (const d of decks) {
      clearTimeout(d.muteTimer);
      if (d.fading || d !== front || !session?.audible || session.hold) {
        if (d.fading && muted) quiet(d);
        d.media.muted = muted;
      } else if (muted) {
        ramp(d, 0, 16);
        d.muteTimer = setTimeout(() => { if (muted) d.media.muted = true; }, 22);
      } else {
        d.media.muted = false;
        ramp(d, level, 24);
      }
    }
  }
  function restoreLevel(s) {
    if (s !== session || s.hold || !s.scrubbing) return;
    clearTimeout(s.restore);
    s.scrubbing = false;
    ramp(front, muted ? 0 : level, 18);
    hooks.progress(front.media);
  }
  function seek(fraction) {
    const s = session, m = front.media;
    if (!s?.loaded || !Number.isFinite(fraction) || !Number.isFinite(m.duration) || m.duration <= 0) return;
    s.position = Math.min(1, Math.max(0, fraction)) * m.duration;
    if (s.hold || !s.audible) {
      m.currentTime = s.position;
      hooks.progress(m);
      return;
    }
    // Fade around the discontinuity and collapse repeated input while dragging.
    if (!s.scrubbing) ramp(front, 0, 10);
    s.scrubbing = true;
    clearTimeout(s.scrub);
    clearTimeout(s.restore);
    s.scrub = setTimeout(() => {
      if (s !== session || s.hold) return;
      s.scrub = null;
      m.currentTime = s.position;
      s.restore = setTimeout(() => restoreLevel(s), 200);
    }, 14);
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    level=Math.max(0,Math.min(1,value));
    if(session?.audible&&!session.hold&&!session.scrubbing&&!muted) ramp(front,level,24);
  }
  function readSignal() {
    if(!session?.audible||session.hold||muted||level===0||!front.analyser||ctx?.state!=='running') return null;
    const a=front.analyser;
    // The display consumes the array synchronously; reuse it instead of allocating every frame.
    const wave=front.wave?.length===a.fftSize?front.wave:(front.wave=new Uint8Array(a.fftSize));
    a.getByteTimeDomainData(wave);
    return wave;
  }
  return {start, prepare, stop, pause, resume, seek, setMuted, wake, setVolume, readSignal, references:src=>decks.some(d=>d.media.getAttribute("src")===src), waiting:()=>!!session&&!session.audible&&!session.hold};
}
if (typeof module !== 'undefined') {module.exports = createRadioPlayer;module.exports.createBriefingCache=createBriefingCache;}

;
/*
 * SOL Compression Sonar V14 engine for the Market Frequencies token chart.
 *
 * Source: Slushy's SOL Compression Sonar V14 (SlushyMarkets tag sonar-v14-rc1, web/app.js).
 * The indicator math, note frequencies, pulse tempo, echo timing, colours, sonar meter and
 * audio lifecycle (state listener, 750 ms bounded resume, 1500 ms retry throttle, 1500 ms
 * clock watchdog, Restore sound, context replacement on unmute) are copied from V14 without
 * changes. Only the paper trading game, rounds, survey and storage are left out, and the
 * DOM wiring is passed in by the page instead of being looked up by fixed ids.
 *
 * Works in the browser (window.SonarV14) and in Node for tests (module.exports).
 */
(function (root) {
'use strict';

const candleInterval = 520;
const strikeOffset = .020;
const audioLead = .018;
const echoCap = .370;

function trackingGap(close, range) {
  return Math.abs(close - range.price) / Math.max(1e-9, range.top - range.bottom);
}
function calculate(candles) {
  let ema = candles[0][4], atr = 0, prior = candles[0][1], streak = 0, compressed = false, releaseRange = null, reference = null;
  const closes = [], result = [];
  let pulseState = null, pulseBars = 0, pulseBias = 0, lastPulseSide = 0, outsideBars = 0;
  for (const [date, open, high, low, close] of candles) {
    const tr = Math.max(high - low, Math.abs(high - prior), Math.abs(low - prior));
    prior = close;
    closes.push(close);
    const window = closes.slice(-14), mean = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length);
    ema += (close - ema) * 2 / 15;
    atr += (tr - atr) / Math.min(closes.length, 14);
    const top = ema + 1.5 * atr, bottom = ema - 1.5 * atr;
    streak = closes.length >= 14 && mean + 2 * sd <= top && mean - 2 * sd >= bottom ? streak + 1 : 0;
    const wasCompressed = compressed;
    compressed = wasCompressed ? streak > 0 : streak >= 2;
    const release = wasCompressed && !compressed;
    // Count only completed candles with sufficient history to evaluate compression.
    // Before the first release this is a visual-only count, not a synthetic audio pulse.
    outsideBars = closes.length >= 14 && !compressed ? outsideBars + 1 : 0;
    if (release) {
      const previous = result[result.length - 1];
      releaseRange = { top: previous.top, bottom: previous.bottom, price: close };
      reference = close;
    } else if (!compressed && releaseRange) {
      reference += (close - reference) * 2 / 15;
    }
    const shift = releaseRange ? reference - releaseRange.price : 0;
    const frozen = releaseRange ? {
      top: releaseRange.top + shift, bottom: releaseRange.bottom + shift, price: reference
    } : null;
    const distance = frozen ? Math.max(0, close - frozen.top, frozen.bottom - close) / (frozen.top - frozen.bottom) : 0;
    const state = compressed ? 'compression' : frozen ? 'released' : null;
    const bias = state === 'released'
      ? Math.sign(close - reference) * Math.min(1, trackingGap(close, frozen) / .8) : 0;
    pulseBias = state === 'released' ? .76 * pulseBias + .24 * bias : 0;
    const side = state === 'released' ? Math.sign(close - reference) : 0;
    const pulseCross = side !== 0 && lastPulseSide !== 0 && side !== lastPulseSide;
    if (state !== 'released' || side !== 0) lastPulseSide = side;
    pulseBars = state ? (state === pulseState ? pulseBars + 1 : 1) : 0;
    pulseState = state;
    result.push({ date, open, close, high, low, top, bottom, compressed, release, frozen, distance, pulseState, pulseBars, pulseBias, pulseCross, outsideBars });
  }
  return result;
}

const strikes = new Map();
const strikeVoices = {
  glock: { pitch: 2, partials: [[1, 1, 37], [3.99, .31, 76], [9.02, .12, 133]] },
  wood: { pitch: 1.35, partials: [[1, 1, 72], [2.63, .42, 115], [4.16, .19, 170]] },
  metal: { pitch: 2.2, partials: [[1, 1, 46], [2.76, .65, 68], [5.43, .36, 105]] }
};
function strike(freq, voice = 'glock') {
  const key = voice + ':' + freq;
  if (strikes.has(key)) return strikes.get(key);
  const { pitch, partials } = strikeVoices[voice];
  const rate = 48000, samples = new Float32Array(4800);
  let squares = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const wave = partials.reduce((sum, [ratio, level, decay]) => sum +
      level * Math.sin(2 * Math.PI * freq * pitch * ratio * t) * Math.exp(-decay * t), 0);
    samples[i] = wave * Math.min(t / .001, 1) * Math.min((.1 - t) / .008, 1);
    squares += samples[i] ** 2;
  }
  const level = .085 / Math.sqrt(squares / samples.length);
  for (let i = 0; i < samples.length; i++) samples[i] *= level;
  const entry = { samples, rate, buffer: null };
  strikes.set(key, entry);
  return entry;
}

function pulseTempo(bar) {
  if (!bar.pulseState) return { interval: Infinity, level: 0 };
  const compressed = bar.pulseState === 'compression';
  const start = compressed ? .980 : .880, floor = compressed ? .055 : .024;
  const lastCandle = compressed ? 14 : 35;
  const age = Math.min(bar.pulseBars, lastCandle) - 1;
  const ramp = compressed ? 3 : 10;
  const curve = candles => 1 - Math.exp(-((candles / ramp) ** 1.25));
  const progress = curve(age) / curve(lastCandle - 1);
  const slowdown = compressed ? 0 : .040 * (1 - Math.abs(bar.pulseBias)) * progress * (1 - progress);
  const baseInterval = start - (start - floor) * progress + slowdown;
  const interval = bar.pulseCross ? baseInterval / .75 : baseInterval;
  return { interval, level: .06 + .94 * progress };
}
function planPulses(bar, previousState, phase, beatIndex = 0) {
  if (!bar.pulseState) return { events: [], phase: 1, state: null, beatIndex: 0 };
  const { interval } = pulseTempo(bar);
  const candleTime = candleInterval / 1000;
  const compressed = bar.pulseState === 'compression';
  const side = compressed ? 0 : Math.sign(bar.close - bar.frozen.price);
  const below = side < 0;
  const gap = index => interval * (below ? (index % 2 === 0 ? 1.23 : .77) : 1);
  const continuing = previousState === bar.pulseState;
  if (!continuing) beatIndex = 0;
  let at = continuing ? (1 - phase) * gap(beatIndex) : .048;
  const freq = compressed ? 275 : side > 0 ? 320 : below ? 235 : 280;
  const voice = compressed ? 'wood' : 'metal';
  const duration = Math.min(.055, interval * (below ? .77 : 1) * .48);
  const events = [];
  while (at < candleTime) {
    const gain = below ? (beatIndex % 2 === 0 ? .64 : .50) : .57;
    events.push({ at, freq, gain, duration, voice });
    beatIndex++;
    at += gap(beatIndex);
  }
  return { events, phase: 1 - (at - candleTime) / gap(beatIndex), state: bar.pulseState, beatIndex };
}
function delay(bar) {
  if (bar.distance === 0) {
    const { top, bottom } = bar.frozen;
    const halfWidth = (top - bottom) / 2;
    const fromCenter = halfWidth > 0 ? Math.min(1, Math.abs(bar.close - (top + bottom) / 2) / halfWidth) : 1;
    return .030 + .045 * fromCenter;
  }
  return .075 + (echoCap - .075) * Math.min(1, (1 - Math.exp(-bar.distance / 1.7)) / (1 - Math.exp(-6 / 1.7)));
}
function paletteColor(stops, position) {
  const index = Math.min(stops.length - 2, Math.floor(Math.max(0, position)));
  const fraction = Math.max(0, Math.min(1, position - index));
  return '#' + stops[index].map((channel, i) =>
    Math.round(channel + (stops[index + 1][i] - channel) * fraction).toString(16).padStart(2, '0')
  ).join('');
}
function trackingPosition(bar) {
  const gap = trackingGap(bar.close, bar.frozen);
  return Math.min(1, Math.log1p(gap) / Math.log1p(1.2));
}
const trackingPalette = [[255, 102, 188], [213, 92, 255], [137, 107, 255], [48, 239, 255]];
function trackingPaletteColor(level) {
  return paletteColor(trackingPalette, (trackingPalette.length - 1) * level);
}
function compressionColor(bars) {
  return trackingPaletteColor(Math.min(1, (bars - 1) / 9));
}
function trackingColor(bar) {
  return trackingPaletteColor(trackingPosition(bar));
}
function persistenceColor(level) {
  return trackingPaletteColor(level);
}
function echoColor(seconds) {
  if (seconds < .075) return paletteColor([[67, 219, 255], [107, 170, 255]], (seconds - .030) / .045);
  return paletteColor([[107, 170, 255], [174, 99, 255], [255, 57, 171]], 2 * (seconds - .075) / (echoCap - .075));
}
function sonarEvents(bar) {
  if (bar.compressed) {
    const fraction = Math.max(0, Math.min(1, (bar.close - bar.bottom) / (bar.top - bar.bottom)));
    const separation = Math.max(.024, Math.abs(2 * fraction - 1) * .19);
    const signedGap = (fraction <= .5 ? 1 : -1) * separation;
    const midpoint = strikeOffset + .095;
    return [
      { label: 'Lower wall', at: midpoint - signedGap / 2, freq: 395, gain: .88, color: '#55efff', wall: 'bottom' },
      { label: 'Upper wall', at: midpoint + signedGap / 2, freq: 710, gain: .78, color: '#ff79c7', wall: 'top' }
    ];
  }
  if (!bar.frozen) return [];
  const events = [{ label: 'Knock', at: strikeOffset, freq: 525, gain: 1, color: trackingColor(bar), meterPosition: trackingPosition(bar) }];
  const baseline = bar.distance === 0;
  const echoDelay = delay(bar);
  events.push({ label: 'Echo', at: strikeOffset + echoDelay, freq: 525, gain: baseline ? .32 : .43,
    color: echoColor(echoDelay), baseline });
  return events;
}
function transitionCue(bar, previous) {
  if (bar.release) return { label: 'Release chime', pitches: [880, 1174.66] };
  if (bar.compressed && previous && !previous.compressed) {
    return { label: 'Compression chime', pitches: [659.25, 493.88] };
  }
  return null;
}

/*
 * One sonar player per page. The page supplies:
 *   canvas, title, timings  sonar meter elements (V14 #waveform, #sonar-title, #timings)
 *   mute, persistence       checkboxes (V14 #mute, #persistence)
 *   isPlaying()             true while the chart replay is running
 *   onSoundControl(restore) called when "Restore sound" should be shown or hidden
 *   onWall(wall)            optional, 'top' | 'bottom' | null while a wall note sounds
 */
function createPlayer(options) {
  const waveform = options.canvas, waveCtx = waveform.getContext('2d');
  const mute = options.mute, persistence = options.persistence;
  const isPlaying = options.isPlaying;
  const onSoundControl = options.onSoundControl || (() => {});
  const onWall = options.onWall || (() => {});
  const reducedMotion = () => !!root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let audio;
  // V12: audio is recoverable independently of the replay state.
  let audioAttempt = null, audioRetryAt = 0, audioNeedsReplacement = false;
  let audioClock = null, audioClockWall = 0;
  const liveNotes = new Set();
  const activePulses = new Set();
  let pulsePhase = 1, pulseIndex = 0, lastPulseState = null, meterPulses = [];
  let meterEvents = [], meterBar = null, meterClock = null, waveFrame = 0, wallTimers = [];

  function disposeNote(source, volume) {
    liveNotes.delete(source); activePulses.delete(source);
    try { source.disconnect(); } catch {}
    try { volume.disconnect(); } catch {}
  }
  function silenceNotes() {
    for (const source of [...liveNotes]) {
      try { source.stop(); } catch {}
      if (source.cleanup) source.cleanup();
    }
  }
  function releaseNote(source) {
    // Stop queued echoes before they can leak into the next radio briefing.
    // Give a note that's already sounding a short tail to avoid a click.
    try {
      if (source.release && source.context.state === 'running') {
        source.release();
        return;
      }
      source.stop();
    } catch {}
    source.cleanup?.();
  }
  function soundWanted() { return isPlaying() && !mute.checked; }
  function soundReady() { return audio?.state === 'running' && !audioNeedsReplacement; }
  function updateSoundControl() {
    if (!isPlaying()) { onSoundControl(false); return; }
    onSoundControl(soundWanted() && !soundReady());
  }
  function resetAudioClock() { audioClock = null; audioClockWall = 0; }
  function makeAudio() {
    const Audio = root.AudioContext || root.webkitAudioContext;
    const ctx = new Audio();
    audio = ctx; audioNeedsReplacement = false; resetAudioClock();
    ctx.onstatechange = () => {
      if (audio !== ctx) return;
      if (ctx.state !== 'running') {
        silenceNotes(); resetAudioClock();
        if (ctx.state === 'closed') audioNeedsReplacement = true;
      }
      updateSoundControl();
      if (soundWanted() && !document.hidden && ctx.state !== 'running') void enableSound();
    };
    return ctx;
  }
  function replaceAudio() {
    const old = audio; silenceNotes();
    if (old) { old.onstatechange = null; try { Promise.resolve(old.close()).catch(() => {}); } catch {} }
    audio = undefined; audioNeedsReplacement = false; resetAudioClock();
    // Rebuild cached AudioBuffers for the new context; retain synthesized samples.
    for (const entry of strikes.values()) entry.buffer = null;
    return makeAudio();
  }
  function checkAudioClock() {
    if (!soundWanted() || document.hidden) return;
    if (!soundReady()) { void enableSound(); return; }
    const now = performance.now(), t = audio.currentTime;
    if (audioClock === null || t > audioClock) { audioClock = t; audioClockWall = now; return; }
    if (now - audioClockWall > 1500) { audioNeedsReplacement = true; silenceNotes(); updateSoundControl(); }
  }
  function note(at, freq, gain, duration = .1, voice = 'glock') {
    if (!soundReady()) return null;
    try { return scheduleNote(at, freq, gain, duration, voice); }
    catch (error) { audioNeedsReplacement = true; updateSoundControl(); console.warn('Sonar audio node failed', error); return null; }
  }
  function scheduleNote(at, freq, gain, duration = .1, voice = 'glock') {
    const entry = strike(freq, voice);
    if (!entry.buffer) {
      entry.buffer = audio.createBuffer(1, entry.samples.length, entry.rate);
      entry.buffer.copyToChannel(entry.samples, 0);
    }
    const source = audio.createBufferSource(), volume = audio.createGain();
    source.buffer = entry.buffer; volume.gain.value = gain;
    if (duration < .1) {
      volume.gain.setValueAtTime(gain, at);
      volume.gain.setValueAtTime(gain, at + duration - Math.min(.012, duration / 2));
      volume.gain.linearRampToValueAtTime(0, at + duration);
    }
    source.cleanup = () => disposeNote(source, volume);
    source.release = () => {
      const t = source.context.currentTime;
      if (at > t) { source.stop(); source.cleanup(); return; }
      const p = volume.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
      else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); }
      p.linearRampToValueAtTime(0, t + .012);
      source.stop(t + .013);
    };
    source.onended = source.cleanup;
    try { source.connect(volume).connect(audio.destination); liveNotes.add(source); source.start(at, 0, duration); }
    catch (error) { source.cleanup(); audioNeedsReplacement = true; updateSoundControl(); console.warn('Sonar audio scheduling failed', error); }
    return source;
  }
  function clearPulses() {
    for (const source of activePulses) releaseNote(source);
    activePulses.clear(); pulsePhase = 1; pulseIndex = 0; lastPulseState = null; meterPulses = [];
  }
  function playPulses(bar, start, audible) {
    if (!persistence.checked) return;
    const pulse = planPulses(bar, lastPulseState, pulsePhase, pulseIndex);
    pulsePhase = pulse.phase; pulseIndex = pulse.beatIndex;
    lastPulseState = pulse.state; meterPulses = pulse.events;
    if (!audible) return;
    for (const event of pulse.events) {
      const voice = note(start + event.at, event.freq, event.gain, event.duration, event.voice);
      if (voice && liveNotes.has(voice)) activePulses.add(voice);
    }
  }

  function animateWave() {
    drawWave();
    waveFrame = meterClock && meterClock() < .52 ? requestAnimationFrame(animateWave) : 0;
  }
  function drawWallSonar(width, height, elapsed) {
    const left = width * .10, right = width * .90, y = height * .49, half = height * .25;
    const span = meterBar.top - meterBar.bottom;
    const ratio = span > 0 ? Math.max(0, Math.min(1, (meterBar.close - meterBar.bottom) / span)) : .5;
    const price = left + ratio * (right - left);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    gradient.addColorStop(0, '#102e65'); gradient.addColorStop(.5, '#2b2057'); gradient.addColorStop(1, '#461c50');
    waveCtx.fillStyle = gradient;
    waveCtx.fillRect(left, y - half, right - left, half * 2);
    waveCtx.strokeStyle = '#7166a2'; waveCtx.lineWidth = 1;
    waveCtx.strokeRect(left, y - half, right - left, half * 2);
    for (let i = 1; i <= 3; i++) {
      const x = left + (right - left) * i / 4;
      waveCtx.strokeStyle = '#ffffff24'; waveCtx.beginPath();
      waveCtx.moveTo(x, y - half); waveCtx.lineTo(x, y + half); waveCtx.stroke();
    }
    for (const [i, event] of meterEvents.entries()) {
      const wall = i === 0 ? left : right, progress = elapsed - event.at;
      const active = progress >= 0 && progress < .13;
      waveCtx.save();
      waveCtx.strokeStyle = event.color; waveCtx.shadowColor = event.color;
      waveCtx.shadowBlur = active ? 17 : 5; waveCtx.lineWidth = active ? 4 : 2;
      waveCtx.beginPath(); waveCtx.moveTo(wall, y - half - 3); waveCtx.lineTo(wall, y + half + 3); waveCtx.stroke();
      if (active) {
        const x = wall + (price - wall) * progress / .13;
        const { samples, rate } = strike(event.freq);
        const age = Math.floor(progress * rate), crest = 17;
        waveCtx.globalAlpha = 1 - progress / .15;
        waveCtx.shadowBlur = 12;
        waveCtx.beginPath();
        for (let j = 0; j <= 54; j++) {
          const px = x + (i === 0 ? -1 : 1) * j / 54 * width * .23;
          const sample = samples[age - j * 9] ?? 0;
          const py = y - sample * height * .46;
          if (j === 0) waveCtx.moveTo(px, py); else waveCtx.lineTo(px, py);
        }
        waveCtx.stroke();
        for (const radius of [crest * .48, crest]) {
          waveCtx.beginPath(); waveCtx.ellipse(x, y, radius, radius * 1.35, 0, 0, Math.PI * 2); waveCtx.stroke();
        }
      }
      waveCtx.restore();
    }
    waveCtx.strokeStyle = '#bcb4ee66'; waveCtx.lineWidth = 1;
    waveCtx.beginPath(); waveCtx.moveTo(left, y); waveCtx.lineTo(right, y); waveCtx.stroke();
    waveCtx.fillStyle = '#f2eaff'; waveCtx.beginPath();
    waveCtx.moveTo(price, y - 6); waveCtx.lineTo(price + 6, y);
    waveCtx.lineTo(price, y + 6); waveCtx.lineTo(price - 6, y); waveCtx.closePath(); waveCtx.fill();
    waveCtx.textBaseline = 'middle'; waveCtx.font = '600 11px system-ui';
    waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#55efff'; waveCtx.fillText('Lower wall', left, y + half + 15);
    waveCtx.textAlign = 'right'; waveCtx.fillStyle = '#ff79c7'; waveCtx.fillText('Upper wall', right, y + half + 15);
    waveCtx.textAlign = 'center'; waveCtx.fillStyle = '#e5daff';
    const gap = Math.round(Math.abs(meterEvents[1].at - meterEvents[0].at) * 1000);
    waveCtx.fillText(gap + ' ms between replies', width / 2, y - half - 12);
  }
  function drawPersistenceReading(width, elapsed, count, level, labelY = 69, barY = 84) {
    const left = 19, right = width - 19, color = persistenceColor(level);
    waveCtx.textBaseline = 'middle'; waveCtx.font = '600 12px system-ui';
    waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#d6dff1'; waveCtx.fillText('Persistence', left, labelY);
    waveCtx.textAlign = 'right'; waveCtx.fillStyle = color; waveCtx.fillText(count + (count === 1 ? ' candle' : ' candles'), right, labelY);
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, barY, right - left, 5);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    trackingPalette.forEach((_, i) => gradient.addColorStop(i / (trackingPalette.length - 1), persistenceColor(i / (trackingPalette.length - 1))));
    const beat = meterPulses.some(p => elapsed >= p.at && elapsed < p.at + p.duration + Math.min(.018, p.duration / 2));
    const fillWidth = (right - left) * level;
    waveCtx.fillStyle = gradient; waveCtx.fillRect(left, barY - (beat ? 2 : 0), fillWidth, beat ? 9 : 5);
    if (beat) { waveCtx.fillStyle = color; waveCtx.beginPath(); waveCtx.arc(left + fillWidth, barY + 2.5, 5, 0, Math.PI * 2); waveCtx.fill(); }
  }
  function drawWave() {
    const { width, height } = waveform.getBoundingClientRect();
    if (!width || !height) return;
    const scale = root.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * scale), pixelHeight = Math.round(height * scale);
    if (waveform.width !== pixelWidth || waveform.height !== pixelHeight) {
      waveform.width = pixelWidth; waveform.height = pixelHeight;
    }
    waveCtx.setTransform(scale, 0, 0, scale, 0, 0);
    waveCtx.clearRect(0, 0, width, height);
    const elapsed = meterClock ? meterClock() : Infinity;
    const persistenceLabelY = 69, persistenceBarY = 84;
    if (meterBar?.compressed) {
      drawWallSonar(width, height - 29, elapsed);
      drawPersistenceReading(width, elapsed, meterBar.pulseBars, pulseTempo(meterBar).level, height - 18, height - 7);
      return;
    }
    if (!meterBar) return;
    if (!meterBar.frozen || meterEvents.length < 2) {
      // Prior to any confirmed release, measure the live Keltner range with
      // the original tracking palette and gap sensitivity. Do not synthesize
      // an echo or release event. Display the observed outside-compression streak.
      const left = 19, right = width - 19, center = width / 2, y = 32;
      const liveRange = { top: meterBar.top, bottom: meterBar.bottom, price: (meterBar.top + meterBar.bottom) / 2 };
      const gap = trackingGap(meterBar.close, liveRange);
      const level = trackingPosition({ close: meterBar.close, frozen: liveRange });
      const color = trackingPaletteColor(level), marker = left + level * (right - left);
      const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
      trackingPalette.forEach((_, i) => gradient.addColorStop(i / (trackingPalette.length - 1), trackingPaletteColor(i / (trackingPalette.length - 1))));
      waveCtx.textBaseline = 'middle'; waveCtx.font = '600 12px system-ui';
      waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#d6dff1'; waveCtx.fillText('Live price gap', left, 15);
      waveCtx.textAlign = 'right'; waveCtx.fillStyle = color; waveCtx.fillText((gap * 100).toFixed(1) + '% of range', right, 15);
      waveCtx.fillStyle = gradient; waveCtx.fillRect(left, y - 4, right - left, 8);
      waveCtx.fillStyle = color; waveCtx.strokeStyle = '#eef3ff'; waveCtx.lineWidth = 2;
      waveCtx.beginPath(); waveCtx.arc(marker, y, 5.5, 0, Math.PI * 2); waveCtx.fill(); waveCtx.stroke();
      waveCtx.font = '11px system-ui'; waveCtx.fillStyle = '#afbed5'; waveCtx.textAlign = 'left'; waveCtx.fillText('Near center', left, 49); waveCtx.textAlign = 'right'; waveCtx.fillText('Far from center', right, 49);
      const side = meterBar.close > liveRange.price ? 'Above center' : meterBar.close < liveRange.price ? 'Below center' : 'On center';
      waveCtx.textAlign = 'center'; waveCtx.fillText(side, center, 49, width * .36);
      const count = meterBar.outsideBars;
      // Use the released-state visual ramp only for the displayed age; no sound is triggered.
      const visualLevel = count ? pulseTempo({ pulseState: 'released', pulseBars: count, pulseBias: 0, pulseCross: false }).level : 0;
      drawPersistenceReading(width, elapsed, count, visualLevel, persistenceLabelY, persistenceBarY);
      return;
    }

    const [knock, echo] = meterEvents;
    const left = 19, right = width - 19, center = width / 2;
    const side = Math.sign(meterBar.close - meterBar.frozen.price);
    const marker = center + side * knock.meterPosition * (right - center);
    const y = 32;
    const echoMs = Math.round((echo.at - knock.at) * 1000);
    const label = (text, x, y, align, color = '#d6dff1', size = 12) => {
      waveCtx.textAlign = align; waveCtx.textBaseline = 'middle';
      waveCtx.font = '600 ' + size + 'px system-ui';
      waveCtx.fillStyle = color; waveCtx.fillText(text, x, y);
    };
    const circle = (x, y, radius, color) => {
      waveCtx.fillStyle = color; waveCtx.beginPath();
      waveCtx.arc(x, y, radius, 0, 2 * Math.PI); waveCtx.fill();
    };

    label('Price gap', left, 13, 'left');
    label(echoMs + ' ms echo', right, 13, 'right', echo.color, 13);
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, y - 1, right - left, 2);
    waveCtx.fillStyle = knock.color;
    waveCtx.fillRect(Math.min(center, marker), y - 1, Math.abs(marker - center), 2);
    waveCtx.fillStyle = '#a4b6d4'; waveCtx.fillRect(center - 1, y - 6, 2, 12);
    circle(marker, y, 4, knock.color);
    for (const [event, x] of [[knock, center], [echo, marker]]) {
      const age = elapsed - event.at;
      if (age < 0 || age >= .12) continue;
      waveCtx.strokeStyle = event.color; waveCtx.globalAlpha = 1 - age / .12;
      waveCtx.lineWidth = 2; waveCtx.beginPath();
      waveCtx.arc(x, y, 6 + age * 48, 0, Math.PI * 2); waveCtx.stroke();
      waveCtx.globalAlpha = 1;
    }
    label('Below', left, 49, 'left', '#afbed5', 11);
    label('On the line', center, 49, 'center', '#afbed5', 11);
    label('Above', right, 49, 'right', '#afbed5', 11);

    const bars = meterBar.pulseBars;
    const { level } = pulseTempo(meterBar);
    const color = persistenceColor(level);
    const beat = meterPulses.some(pulse => elapsed >= pulse.at && elapsed < pulse.at + pulse.duration + Math.min(.018, pulse.duration / 2));
    label('Persistence', left, persistenceLabelY, 'left');
    label(bars + (bars === 1 ? ' candle' : ' candles'), right, persistenceLabelY, 'right', color);
    const barY = persistenceBarY, fillWidth = (right - left) * level;
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, barY, right - left, 5);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    for (let i = 0; i < trackingPalette.length; i++) {
      const stop = i / (trackingPalette.length - 1);
      gradient.addColorStop(stop, persistenceColor(stop));
    }
    waveCtx.fillStyle = gradient;
    waveCtx.fillRect(left, barY - (beat ? 2 : 0), fillWidth, beat ? 9 : 5);
    if (beat) circle(left + fillWidth, barY + 2.5, 5, color);
  }

  function renderSonar(bar, play = false, previous = null) {
    const events = sonarEvents(bar), timing = options.timings;
    timing.replaceChildren();
    if (play) checkAudioClock();
    const audible = play && !mute.checked && soundReady();
    const lead = audioLead, start = audible ? audio.currentTime + lead : 0;
    const visualStart = performance.now() / 1000 + lead;
    meterEvents = events; meterBar = bar;
    options.title.textContent = bar.compressed ? 'Two-wall sonar' : bar.frozen ? 'Breakout sonar' : 'Outside compression · live sonar';
    waveform.setAttribute('aria-label', bar.compressed ? 'Sonar chamber with price, two walls, and compression persistence' : bar.frozen ? 'Breakout sonar showing price relative to the line, echo delay, and persistence' : 'Live price gap from the Keltner center, as a percentage of the range; consecutive completed candles outside compression before the first release');
    const ctxAtStart = audio;
    meterClock = play ? () => audible && audio === ctxAtStart && soundReady() ? ctxAtStart.currentTime - start : performance.now() / 1000 - visualStart : null;
    cancelAnimationFrame(waveFrame); waveFrame = 0;
    meterPulses = [];
    if (play) playPulses(bar, start, audible);
    drawWave();
    // Reduced motion: the meter is drawn once per candle without the animated rings.
    if (play && events.length && !reducedMotion()) waveFrame = requestAnimationFrame(animateWave);
    function playEvent(event) {
      if (audible) note(start + event.at, event.freq, event.gain);
    }
    const cue = transitionCue(bar, previous);
    if (cue) {
      const label = document.createElement('span');
      label.style.color = bar.release ? '#ff66bc' : '#d5bfff';
      label.textContent = cue.label;
      if (play) label.classList.add('chime-flash');
      timing.append(label);
      cue.pitches.forEach((freq, i) => playEvent({ freq, at: i * .036, gain: .47 }));
    }
    for (const event of events) {
      playEvent(event);
      if (play && event.wall) {
        wallTimers.push(setTimeout(() => onWall(event.wall), (lead + event.at) * 1000));
      }
    }
    if (play && bar.compressed) wallTimers.push(setTimeout(() => onWall(null), 320));
  }

  function enableSound(gesture = false) {
    if (!soundWanted() || (!gesture && document.hidden)) return Promise.resolve(false);
    if (soundReady()) return Promise.resolve(true);
    if (audioAttempt && !gesture) return audioAttempt.promise;
    if (!gesture && performance.now() < audioRetryAt) return Promise.resolve(false);
    // A fresh trusted click can supersede a stalled resume, but background events cannot.
    if (audioAttempt && gesture && audioAttempt.gesture && !audioNeedsReplacement) return audioAttempt.promise;
    if (!gesture && (!audio || audioNeedsReplacement || audio.state === 'closed')) {
      updateSoundControl(); return Promise.resolve(false);
    }
    const attempt = { gesture }; audioAttempt = attempt; audioRetryAt = performance.now() + 1500;
    let ctx, resume;
    try {
      ctx = !audio ? makeAudio() : audioNeedsReplacement || audio.state === 'closed' ? replaceAudio() : audio;
      resume = ctx.resume(); // called synchronously inside the user gesture when required by Safari
    } catch (error) { resume = Promise.reject(error); }
    let timeout;
    attempt.promise = Promise.race([
      Promise.resolve(resume).then(() => ctx?.state === 'running', () => false),
      new Promise(resolve => { timeout = setTimeout(() => resolve(false), 750); })
    ]).then(ok => {
      clearTimeout(timeout);
      if (audioAttempt !== attempt) return false;
      audioAttempt = null;
      if (ok && audio === ctx) { audioNeedsReplacement = false; resetAudioClock(); }
      else if (gesture && audio === ctx && !soundReady()) audioNeedsReplacement = true;
      updateSoundControl(); return !!ok;
    });
    return attempt.promise;
  }
  function recoverForeground() {
    if (!document.hidden && soundWanted()) { resetAudioClock(); void enableSound(); updateSoundControl(); }
  }
  function stop() {
    for (const source of [...liveNotes]) if (!activePulses.has(source)) releaseNote(source);
    clearPulses();
    wallTimers.forEach(clearTimeout); wallTimers = []; onWall(null);
    cancelAnimationFrame(waveFrame); waveFrame = 0; meterClock = null;
    drawWave(); updateSoundControl();
  }
  function beforeCandle() {
    wallTimers.forEach(clearTimeout); wallTimers = []; onWall(null);
  }
  function reset() {
    stop(); meterEvents = []; meterBar = null; drawWave();
  }

  mute.addEventListener('change', () => {
    clearPulses();
    if (mute.checked) silenceNotes();
    else if (isPlaying()) {
      // Explicit mute/unmute also repairs a context that reports running but is silent.
      if (audio) audioNeedsReplacement = true;
      void enableSound(true);
    }
    updateSoundControl();
  });
  document.addEventListener('visibilitychange', recoverForeground);
  root.addEventListener('pageshow', recoverForeground);
  root.addEventListener('focus', recoverForeground);
  if (root.ResizeObserver) new ResizeObserver(drawWave).observe(waveform);

  return {
    render: renderSonar, enableSound, soundReady, soundWanted, updateSoundControl,
    stop, reset, beforeCandle, redraw: drawWave,
    // Test hook: which context is in use and whether a replacement is pending.
    debug: () => ({ state: audio?.state ?? 'none', needsReplacement: audioNeedsReplacement, liveNotes: liveNotes.size })
  };
}

const SonarV14 = {
  candleInterval, strikeOffset, audioLead, echoCap,
  trackingGap, calculate, strike, pulseTempo, planPulses, delay, paletteColor,
  trackingPosition, trackingPalette, trackingPaletteColor, compressionColor, trackingColor,
  persistenceColor, echoColor, sonarEvents, transitionCue, createPlayer
};
if (typeof module === 'object' && module.exports) module.exports = SonarV14;
else root.SonarV14 = SonarV14;
})(typeof window !== 'undefined' ? window : globalThis);

;

const assets=[['SOL','solana','Solana','Ecosystem benchmark'],['JUP','jupiter-exchange-solana','Jupiter','Trading aggregation'],['BONK','bonk','Bonk','Community token'],['RAY','raydium','Raydium','Decentralized exchange'],['PYTH','pyth-network','Pyth Network','Market data oracles'],['PENGU','pudgy-penguins','Pudgy Penguins','Consumer ecosystem'],['JTO','jito-governance-token','Jito','Staking infrastructure'],['ORCA','orca','Orca','Decentralized exchange'],['HNT','helium','Helium','Wireless infrastructure'],['DRIFT','drift-protocol','Drift','Derivatives infrastructure']];
// All shipped recordings work even if the optional transcript request is slow or offline.
const recordings=Object.fromEntries(assets.map(([symbol])=>[symbol,{file:'briefings/'+symbol.toLowerCase()+'.mp3'}]));
const el=id=>document.getElementById(id),usd=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:7}):'—',compact=v=>Number.isFinite(v)?'$'+Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(v):'—';
let active=assets[0],markets=new Map(),cache=new Map(),controller,seq=0,current=null,windowDays=10;
let chartGeometry=null,standoutSelectionRevision=0;
let chartLoadState={state:'loading',detail:''};
function stats(refreshRanks=true){const m=markets.get(active[1]);el('price').textContent=usd(m?.price);el('change').textContent=Number.isFinite(m?.change)?signed(m.change)+'% / 24h':'—';el('cap').textContent=compact(m?.cap);el('volume').textContent=compact(m?.volume);el('updated').textContent=m?.updated?new Date(m.updated).toLocaleString():'—';el('snapshotTime').textContent=m?.updated?'Snapshot '+new Date(m.updated).toLocaleString():'Snapshot unavailable';renderRadio();if(refreshRanks)renderDiscovery();}
function svg(tag,attrs,text){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;el('chart').append(n)}
function drawVolatility(all,start,end,W,right,origin=start){const root=el('volChart');root.replaceChildren();root.setAttribute('viewBox','0 0 '+W+' 64');const values=[];for(let i=start;i<end;i++)values.push(volatilityRadar(all.slice(0,i+1),chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000));const valid=values.filter(Boolean);const max=Math.max(.01,...valid.map(v=>Math.max(v.latest,v.mean??0)));const step=(right-8)/viewCount,left=8+(start-origin)*step;const add=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);root.append(e)};values.forEach((v,i)=>{if(!v)return;const height=44*v.latest/max;add('rect',{x:left+step*i,y:56-height,width:Math.max(.5,step*.7),height,fill:v.z===null?'#a0afbf':v.z>=2?'#ff36c7':v.z>=1?'#9945ff':v.z<=-1?'#00e5ff':'#a0afbf'})});if(valid.some(v=>v.mean!==null)){let path='';values.forEach((v,i)=>{if(v&&v.mean!==null)path+=(path?' L':'M')+(left+step*(i+.5))+' '+(56-44*v.mean/max)});add('path',{d:path,stroke:'#a0afbf','stroke-dasharray':'3 3',fill:'none'})}const slider=el('historyPosition');slider.max=Math.max(0,all.length-viewCount);slider.value=Number(slider.max)-Math.max(0,viewOffset);slider.disabled=Number(slider.max)===0}
function axisPrice(v,step){const digits=Math.min(12,Math.max(0,Math.ceil(-Math.log10(Math.max(step,1e-12)))+1));return '$'+v.toFixed(digits)}
// Preview framing: 30 real candles plus five future slots, newest candle at 75% of chart width.
const CHART_INITIAL_CANDLES=30, CHART_INITIAL_FUTURE=5, CHART_INITIAL_COUNT=CHART_INITIAL_CANDLES+CHART_INITIAL_FUTURE, CHART_INITIAL_OFFSET=-CHART_INITIAL_FUTURE, CHART_LATEST_X=.75;
function chartPlotRight(width){
  const right=8+(width*CHART_LATEST_X-8)/((CHART_INITIAL_CANDLES-.5)/CHART_INITIAL_COUNT);
  return Math.max(10,Math.min(right,width-24));
}
function chartAxisLabel(value,step,width){
  const full=axisPrice(value,step);
  if(full.length*6.5<=width)return full;
  if(Math.abs(value)>0&&Math.abs(value)<.001){
    const digits=Math.min(6,Math.max(1,Math.ceil(Math.log10(Math.abs(value)/Math.max(step,1e-12)))+1));
    return '$'+value.toExponential(digits).replace('e-0','e-').replace('e+','e');
  }
  return full;
}
function draw(d,fast=false){current=d;const chart=el('chart'),W=chart.clientWidth||160,H=chart.clientHeight||120,top=Math.min(18,H*.12),bottom=Math.max(top+1,H-Math.min(32,H*.22)),plotHeight=bottom-top,right=chartPlotRight(W);chart.setAttribute('viewBox',`0 0 ${W} ${H}`);chart.setAttribute('preserveAspectRatio','xMidYMid meet');const all=d.candles;const replayEnd=window.sonarChart?.replayEnd;const win=Number.isInteger(replayEnd)?window.ChartNavigation.replayWindow(replayEnd,all.length):window.ChartNavigation.fluidWindow(viewOffset,viewCount,all.length);viewCount=win.count;viewOffset=win.offset;const {start,end,axisEnd}=win,origin=win.origin??start,c=all.slice(start,end),scaleCandles=!Number.isInteger(replayEnd)&&viewOffset<0&&!(viewCount===CHART_INITIAL_COUNT&&viewOffset===CHART_INITIAL_OFFSET)?all.slice(-viewCount):c;if(!fast){drawVolatility(all,start,end,W,right,origin);const vr=volatilityRadar(all.slice(0,end),chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000);el('volatilityReading').textContent=vr?'Volatility · '+volatilityLabel(vr)+' · '+vr.latest.toFixed(2)+'% per '+chartTf+' candle (6-candle window)':'Volatility · insufficient history';}const prior=Number.isInteger(replayEnd)?all.slice(Math.max(0,end-21),end-1):all.slice(-21,-1),s=Math.min(...prior.map(x=>x[3])),r=Math.max(...prior.map(x=>x[2]));const low=Math.min(...scaleCandles.map(x=>x[3])),high=Math.max(...scaleCandles.map(x=>x[2])),pad=(high-low||high*.01)*.08;const y=v=>bottom-(v-low+pad)/(high-low+2*pad)*plotHeight;const step=(right-8)/viewCount,left=8+(start-origin)*step;chartGeometry={W,H,top,bottom,right,step,start,end,axisEnd,origin,count:viewCount,left,y,priceAt:py=>low-pad+(bottom-py)*(high-low+2*pad)/plotHeight};el('chart').replaceChildren();for(let i=0;i<5;i++){const v=low+(high-low)*i/4;svg('line',{x1:8,x2:right,y1:y(v),y2:y(v),stroke:'#49e9ff','stroke-opacity':.23,'stroke-dasharray':'3 5'});const labelWidth=Math.max(1,W-right-6),label=chartAxisLabel(v,(high-low)/4,labelWidth),fontSize=Math.min(12,Math.max(9,labelWidth/(label.length*.61))),attrs={x:right+3,y:y(v)+4,fill:'#a0afbf','font-size':fontSize};if(label.length*fontSize*.61>labelWidth){attrs.textLength=labelWidth;attrs.lengthAdjust='spacingAndGlyphs'}svg('text',attrs,label)}
for(let i=1;i<5;i++){const x=8+(right-8)*i/5;svg('line',{x1:x,x2:x,y1:top,y2:bottom,stroke:'#49e9ff','stroke-opacity':.10,'stroke-dasharray':'3 5'})}svg('defs',{});const defs=chart.lastChild,clip=document.createElementNS('http://www.w3.org/2000/svg','clipPath'),clipRect=document.createElementNS('http://www.w3.org/2000/svg','rect');clip.id='fluidPlotClip';for(const [k,v] of Object.entries({x:8,y:top,width:right-8,height:plotHeight}))clipRect.setAttribute(k,v);clip.append(clipRect);defs.append(clip);const first=chart.children.length;if(window.sonarChart?.enabled)window.sonarChart.overlay(all,end,c.length,step,y,left);
c.forEach((a,i)=>{const x=left+step*(i+.5),color=a[4]>=a[1]?'#00e5ff':'#ff36c7',edge=a[4]>=a[1]?'#2456dc':'#c61048';svg('line',{x1:x,x2:x,y1:y(a[2]),y2:y(a[3]),stroke:color,'stroke-width':Math.min(1,step*.6)});svg('rect',{class:'candle-body',x:x-step*.32,y:Math.min(y(a[1]),y(a[4])),width:step*.64,height:Math.max(1,Math.abs(y(a[1])-y(a[4]))),fill:color,stroke:edge,'stroke-width':Math.min(1.5,step*.19)})});

for(const n of Array.from(chart.children).slice(first))n.setAttribute('clip-path','url(#fluidPlotClip)');svg('text',{x:8,y:H-6,fill:'#a0afbf','font-size':12},new Date(c[0][0]).toLocaleDateString());svg('text',{x:right,y:H-6,fill:'#a0afbf','font-size':12,'text-anchor':'end'},new Date(all[Math.min(axisEnd,end)-1][0]+(axisEnd-Math.min(axisEnd,end))*(chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000)).toLocaleDateString());
el('support').textContent='Recent low '+usd(s);el('resistance').textContent='Recent high '+usd(r);el('chartStatus').textContent=c.length+' of '+all.length+' candles · Last candle '+new Date(all[all.length-1][0]).toLocaleString()+' · Retrieved '+new Date(d.retrievedAt).toLocaleString();if(!fast)renderRadio();window.chartTools?.render();window.microHistory?.render?.();window.chartVolume?.draw();window.chartElastic?.apply();window.chartScrubUI?.draw();window.chartScrubUI?.resetEvent();}
window.drawScrubChart=draw;
// Lightweight free cursor overlay; do not rebuild the chart on mouse movement.
(()=>{const chart=el('chart'),surface=el('chartTouch');let id=0,last=null;function clear(){last=null;cancelAnimationFrame(id);id=0;chart.querySelector('#fluidCursor')?.remove()}function paint(){id=0;chart.querySelector('#fluidCursor')?.remove();if(!last||!chartGeometry||window.chartTools?.mode()!=='pan'||last.buttons||window.sonarChart?.playing)return;const g=chartGeometry,m=chart.getScreenCTM();if(!m)return;const p=chart.createSVGPoint();p.x=last.x;p.y=last.y;const q=p.matrixTransform(m.inverse());if(q.x<8||q.x>g.right||q.y<g.top||q.y>g.bottom)return;const ns='http://www.w3.org/2000/svg',group=document.createElementNS(ns,'g');group.id='fluidCursor';group.setAttribute('pointer-events','none');for(const coords of [[q.x,q.x,g.top,g.bottom],[8,g.right,q.y,q.y]]){const line=document.createElementNS(ns,'line');for(const [k,v] of Object.entries({x1:coords[0],x2:coords[1],y1:coords[2],y2:coords[3],stroke:'#a6c4d4','stroke-opacity':.7,'stroke-dasharray':'3 4'}))line.setAttribute(k,v);group.append(line)}chart.append(group)}surface.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;last={x:e.clientX,y:e.clientY,buttons:e.buttons};if(!id)id=requestAnimationFrame(paint)});surface.addEventListener('pointerleave',clear);surface.addEventListener('pointerdown',clear);window.addEventListener('blur',clear)})();
let chartTf='1d',chartWait=null,chartDeferred=true;async function loadChart(a){chartDeferred=false;window.chartElastic?.cancel();const tf=chartTf,token=++seq;chartWait?.();controller?.abort();controller=new AbortController();current=null;chartGeometry=null;window.sonarChart?.clear('Loading Sonar data…');window.microHistory?.render?.();window.chartTools?.resetForMarket();chartLoadState={state:'loading',detail:''};window.prototypeUI?.chartMessage('loading');el('chart').replaceChildren();el('volChart').replaceChildren();el('chartVolume')?.replaceChildren();el('volatilityReading').textContent='Loading '+tf+' candles…';el('chartStatus').textContent='Loading '+tf+' candles…';try{if(el('chartSection').hidden&&recordings[a[0]]){await new Promise(resolve=>{const timer=setTimeout(done,165);function done(){clearTimeout(timer);chartWait=null;resolve()}chartWait=done});if(token!==seq)return;}const key=tf==='4h'?a[1]:a[1]+':'+tf;let d=cache.get(key);if(!d||Date.now()-d.saved>900000){const res=await fetch('/api/candles?id='+encodeURIComponent(a[1])+'&tf='+tf,{signal:controller.signal});d=await res.json();if(!res.ok)throw Error(d.error||'Chart request failed');d.saved=Date.now();cache.set(key,d)}if(token===seq){if(el('chartSection').hidden){current=d;if(el('source').value==='device')renderRadio()}else draw(d);chartLoadState={state:'ready',detail:''};window.prototypeUI?.chartMessage('ready')}}catch(e){if(token===seq){window.sonarChart?.clear('Sonar unavailable · chart request failed');el('chartStatus').textContent='Chart unavailable: '+e.message;el('volatilityReading').textContent=tf+' unavailable · try another timeframe';chartLoadState={state:'error',detail:e.message};window.prototypeUI?.chartMessage('error',e.message)}}}function tune(a,play=false){
  endGesture();
  stopRadio();
  if(window.sonarChart?.playing)window.sonarChart.stop();
  standoutSelectionRevision++;
  active=a;
  window.mfRadioSync?.();
  el('source').value='recorded';
  el('recorded').hidden=false;
  if(play)listenRadio(true);else scheduleSelectedWarm();
  el('assetSelect').value=a[1];el('radioAssetSelect').value=a[1];for(const b of el('radar').children)b.setAttribute('aria-pressed',String(b.dataset.asset===a[0]));el('dockAsset').textContent=a[0];current=null;for(const b of el('dial').children)b.setAttribute('aria-pressed',String(b.dataset.id===a[1]));el('symbol').textContent=a[0];el('name').textContent=a[2];el('role').textContent=a[3];el('brief').textContent='Exploring '+a[2]+' · '+a[3];stats(false);el('chart').replaceChildren();el('volatilityReading').textContent='Volatility · loading';el('support').textContent='Support —';el('resistance').textContent='Resistance —';el('chartStatus').textContent='Loading '+a[0]+' candles…';if(document.body.dataset.view!=='chartSection'&&el('source').value==='recorded'){chartWait?.();controller?.abort();++seq;chartGeometry=null;chartDeferred=true;chartLoadState={state:'loading',detail:''};return Promise.resolve()}return loadChart(a)}
for(const a of assets){const b=document.createElement('button');b.textContent=a[0];b.dataset.id=a[1];b.setAttribute('aria-label','Tune into '+a[2]);b.addEventListener('click',()=>selectAsset(a));el('dial').append(b)}
const signed=v=>(v>0?'+':'')+v.toFixed(2);
function metrics(){const c=current?.candles;if(!c||c.length<2)return {};const last=c[c.length-1],first=c[0],target=last[0]-7*86400000;const old=c.filter(x=>x[0]<=target).pop();const prior=c.slice(-21,-1),lo=Math.min(...prior.map(x=>x[3])),hi=Math.max(...prior.map(x=>x[2]));const returns=c.slice(1).map((x,i)=>Math.log(x[4]/c[i][4]));const mean=returns.reduce((a,b)=>a+b,0)/returns.length;return {week:old?100*(last[4]/old[4]-1):null,span:100*(last[4]/first[4]-1),lo,hi,vol:100*Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length),position:hi>lo?100*(last[4]-lo)/(hi-lo):null};}
function renderRadio(){
const rec=recordings[active[0]];
if(el('source').value==='recorded'&&!rec?.lines){
  el('radioTitle').textContent='Recorded '+active[0]+' briefing';
  el('recorded').textContent='Recorded '+active[0]+' snapshot';
  el('dialogue').replaceChildren();
  el('brief').textContent=active[2]+' · Recorded snapshot · Transcript unavailable';
  return;
}
if(rec?.lines&&el('source').value==='recorded'){const title='Recorded '+active[0]+' briefing';if(el('radioTitle').textContent!==title||renderRadio.lastRecording!==rec){el('radioTitle').textContent=title;renderRadio.lastRecording=rec;el('recorded').textContent='Market snapshot '+new Date(rec.timestamp).toLocaleString()+' · recorded briefing';el('dialogue').replaceChildren(...rec.lines.map((line,i)=>{const p=document.createElement('div'),head=document.createElement('strong');p.className='speech';head.textContent=rec.speakers?.[i]||(i%2?'Dusty':'Slushy');p.append(head,document.createTextNode(line));return p}))}el('brief').textContent=active[2]+' · Recorded snapshot '+new Date(rec.timestamp).toLocaleString()+' · Not live chart data';return}renderRadio.lastRecording=null;el('radioTitle').textContent=recordings[active[0]]&&el('source').value==='recorded'?'Recorded '+active[0]+' briefing':'Current '+active[0]+' · device voices';const m=markets.get(active[1]),sol=markets.get('solana'),q=metrics();const change=Number.isFinite(m?.change)?signed(m.change)+'% over 24 hours':'unavailable';const rel=Number.isFinite(m?.change)&&Number.isFinite(sol?.change)?signed(m.change-sol.change)+' percentage points versus SOL':'unavailable';const ratio=Number.isFinite(m?.volume)&&m?.cap>0?(100*m.volume/m.cap).toFixed(1)+'%':'unavailable';const week=Number.isFinite(q.week)?signed(q.week)+'%':'unavailable';const vol=Number.isFinite(q.vol)?q.vol.toFixed(2)+'%':'unavailable';const range=Number.isFinite(q.lo)?usd(q.lo)+' to '+usd(q.hi):'unavailable';const span=Number.isFinite(q.span)?signed(q.span)+'%':'unavailable';const pos=Number.isFinite(q.position)?q.position.toFixed(0)+'% of the prior range (values outside 0–100% are outside that range)':'unavailable';
const scripts={
SOL:['Is the whole ecosystem moving together, Dusty?','SOL is our benchmark. Its 24-hour change is '+change+'. Across the retrieved historical dataset, close-to-close performance is '+span+'.','How does that compare with the past week?','The seven-day close-to-close return is '+week+'. Different time horizons answer different questions.'],
JUP:['Jupiter routes swaps. Does that mean its token must follow SOL?','Not necessarily. JUP is '+rel+' in 24-hour return difference. That measures token performance, not routing activity.','What would tell us about the actual service?','We would need protocol swap data. Token trading volume here is '+compact(m?.volume)+', not Jupiter protocol volume.'],
BONK:['Community tokens can move quickly. How jumpy has BONK been?','The standard deviation of successive candle log returns is '+vol+' per candle, not annualized.','And where is it relative to its recent trading range?','The prior range is '+range+'. Its latest candle close sits at '+pos+'. This is descriptive, not a forecast.'],
RAY:['Raydium is an exchange. Is its token volume the same as exchange activity?','No. RAY token volume is '+compact(m?.volume)+'. Its volume-to-market-cap ratio is '+ratio+'.','Can we call that liquidity?','No. Pool reserves and price impact require separate on-chain measurements. The ratio only compares reported turnover with market capitalization.'],
PYTH:['Pyth delivers price data. What does its own price tell us?','The PYTH token has a 24-hour change of '+change+'. That is not a measure of oracle accuracy or adoption.','What about the longer picture?','Its seven-day candle return is '+week+'. To evaluate the oracle itself we would need usage and feed-quality data.'],
PENGU:['A consumer brand and a token are two different things, right?','Right. PENGU market capitalization is '+compact(m?.cap)+'. That is not the value of the brand or its sales.','What is the token market doing?','Its close-to-close return across the historical dataset is '+span+'. We cannot infer consumer demand from that alone.'],
JTO:['Does buying JTO mean I am measuring staking yields?','No. JTO token performance is '+rel+' in 24-hour return difference. It is distinct from liquid staking returns.','What would we need to assess staking?','Staking-specific data. Here we can observe the token’s seven-day return of '+week+', not staking yield.'],
ORCA:['Concentrated liquidity sounds like a narrow trading lane. Is that what this chart shows?','This chart shows ORCA token prices, not liquidity positions. Its prior candle range is '+range+'.','So the lines are not liquidity walls?','Correct. They are observed price extremes. Pool-level data would be needed to locate actual liquidity.'],
HNT:['Helium is about wireless infrastructure. Can the chart tell us how much the network is used?','No. HNT market capitalization is '+compact(m?.cap)+' and its seven-day candle return is '+week+'.','What would measure network use?','Network-specific usage metrics, not token prices. The market chart is only one part of the story.'],
DRIFT:['Derivatives can involve leverage. Does DRIFT token volatility measure that leverage?','No. Its historical per-candle log-return volatility is '+vol+'. That describes token price variability.','What about trading activity?','Reported token volume is '+compact(m?.volume)+'. We would need separate derivatives open interest and liquidation data to assess protocol leverage.']};
if(active[0]==='SOL'&&Number.isFinite(m?.change)&&Number.isFinite(q.span)){scripts.SOL[2]=m.change*q.span<0?'Those time horizons point in opposite directions. What about the past week?':'How does that compare with the past week?'}const day=Math.floor(Date.now()/86400000),rotation=((day+assets.indexOf(active))%3+3)%3;
const alternatives={
SOL:[['What does a week of trading reveal that a single day cannot?','The seven-day candle return is '+week+', compared with a market snapshot change of '+change+'.','Are those measurements directly interchangeable?','No. They cover different periods and may end at different timestamps.'],['How wide has Solana’s recent trading range been?','The preceding candle extremes are '+range+'.','Does that establish a floor or ceiling?','No. Those are observed extremes, not guaranteed barriers.']],
JUP:[['How much JUP changes hands compared with its market cap?','Reported daily turnover relative to capitalization is '+ratio+'.','Does that measure Jupiter swap activity?','No. Token turnover and protocol swap activity are separate.'],['Is Jupiter moving with our benchmark today?','Its return difference is '+rel+'.','Can that explain why traders are using Jupiter?','No. We would need routing and usage data.']],
BONK:[['Can a single daily return hide a volatile market?','BONK’s per-candle log-return variability is '+vol+'.','Does that tell us which direction comes next?','No. Variability measures dispersion, not direction.'],['How much BONK trading is reported today?','Token volume is '+compact(m?.volume)+', relative to capitalization of '+compact(m?.cap)+'.','Is that the amount available to buy or sell at one price?','No. That requires order-book or pool-depth information.']],
RAY:[['What does RAY’s performance look like beside SOL?','The daily return difference is '+rel+'.','Does that tell us how much Raydium earns?','No. Protocol revenue requires separate evidence.'],['Can we use the token chart to study recent price behavior?','The preceding range is '+range+'.','Are those actual pool boundaries?','No. They are token price observations.']],
PYTH:[['How does a data network’s token compare with SOL?','PYTH’s daily return difference is '+rel+'.','Does that measure the quality of its price feeds?','No. Feed accuracy and availability require separate measurements.'],['What is the market paying attention to in PYTH?','We can observe reported volume of '+compact(m?.volume)+', but not traders’ motives.','Can volume tell us how many applications use Pyth?','No. Application usage needs separate data.']],
PENGU:[['How active is the PENGU token market?','Its reported volume-to-cap ratio is '+ratio+'.','Does that measure merchandise sales?','No. Token turnover is distinct from consumer sales.'],['How has PENGU behaved over the past week?','Its seven-day candle return is '+week+'.','Can we infer community growth from that?','Not from price alone.']],
JTO:[['How variable has JTO’s token price been?','Historical per-candle log-return volatility is '+vol+'.','Is that the variability of staking rewards?','No. Those rewards require staking-specific data.'],['What does JTO’s market capitalization represent?','Reported token capitalization is '+compact(m?.cap)+'.','Is that the total value staked through Jito?','No. Those are different measurements.']],
ORCA:[['How active is ORCA’s token market?','Reported daily volume is '+compact(m?.volume)+'.','Does that show how much liquidity is concentrated near the current price?','No. We need pool-level liquidity data for that.'],['How has ORCA moved relative to Solana?','Its daily return difference is '+rel+'.','Does that tell us whether its exchange is efficient?','No. Execution quality needs separate measurements.']],
HNT:[['What does HNT’s recent price range look like?','The preceding candle extremes are '+range+'.','Can we read wireless coverage from that chart?','No. Coverage requires network data.'],['How does Helium’s token behave relative to SOL?','The daily return difference is '+rel+'.','Does that measure demand for wireless connectivity?','No. Token performance and network demand are distinct.']],
DRIFT:[['How does DRIFT compare with SOL today?','The daily return difference is '+rel+'.','Does that reveal traders’ leverage?','No. We need derivatives position data.'],['What can we learn from DRIFT’s recent price range?','The preceding extremes are '+range+'.','Are those liquidation levels?','No. Actual liquidation levels require position-specific data.']]
};
if(rotation) scripts[active[0]]=alternatives[active[0]][rotation-1];
if(Number.isFinite(m?.change)&&Number.isFinite(q.week)){const contrast=m.change*q.week<0?'The daily snapshot and weekly candle return point in opposite directions.':m.change===0||q.week===0?'At least one measured return is flat.':'The daily snapshot and weekly candle return have the same sign.';scripts[active[0]].push('What about the difference between today and the past week?','The daily snapshot is '+change+', and the seven-day candle return is '+week+'. '+contrast+' Neither establishes what happens next.');}
el('dialogue').replaceChildren();scripts[active[0]].forEach((line,i)=>{const p=document.createElement('div');p.className='speech';const s=document.createElement('strong');s.textContent=i%2?'Dusty':'Slushy';p.append(s,document.createTextNode(line));el('dialogue').append(p)});el('brief').textContent=active[2]+' · Market snapshot '+(m?.updated?new Date(m.updated).toLocaleString():'unavailable')+' · Historical close '+(current?new Date(current.candles[current.candles.length-1][0]).toLocaleString():'unavailable');}
function logoFor(id){const u=markets.get(id)?.image;if(typeof u==='string'&&u.startsWith('https://'))return u;const r=radarToken.byId?.get(id)?.logo;return typeof r==='string'&&r.startsWith('https://')?r:null}
function radarToken(a){const token=document.createElement('span');token.className='radarToken';const url=logoFor(a[1]);if(typeof url==='string'&&url.startsWith('https://')){const img=document.createElement('img');img.src=url;img.alt='';img.onerror=()=>img.remove();token.append(img)}const name=document.createElement('span'),symbol=document.createElement('strong'),full=document.createElement('small');symbol.textContent=a[0];full.textContent=a[2];name.append(symbol,full);token.append(name);return token}
function compactRadarRow(a,label,value,scale,color,detail){const b=document.createElement('button');b.className='radarRow';const score=document.createElement('span');score.className='radarScore';score.textContent=label;score.style.color=color;const bar=document.createElement('span');bar.className='diffbar';if(Number.isFinite(value)){const fill=document.createElement('i');fill.style.width=Math.min(100,Math.abs(value)/scale*100)+'%';fill.style.left='0';fill.style.background=color;bar.append(fill)}b.append(radarToken(a),score,bar);b.title=detail;b.setAttribute('aria-label',a[2]+' '+detail);b.onclick=()=>selectAsset(a);return b}
let perfWindow=7;
function renderDiscovery(){const root=el('discover');root.replaceChildren();if(radarData){const rows=radarData.tokens.map(t=>({a:assets.find(x=>x[1]===t.id),p:t.performance.find(p=>p.window===perfWindow)})).filter(x=>x.a&&x.p).sort((a,b)=>Math.abs(b.p.vsSolPts)-Math.abs(a.p.vsSolPts));const solP=radarData.tokens.map(t=>t.performance.find(p=>p.window===perfWindow)).find(Boolean);el('perfBaseline').textContent=solP?'SOL baseline: 0 pp · SOL actual '+perfWindow+'D return '+signed(solP.solChangePct)+'% · '+solP.fromDay+' to '+solP.toDay:'Not enough shared days for '+perfWindow+'D';const scale=Math.max(1,Math.ceil(Math.max(0,...rows.map(x=>Math.abs(x.p.vsSolPts)))));el('perfAxis').textContent='Magnitude / '+scale+' pp';for(const {a,p} of rows)root.append(compactRadarRow(a,signed(p.vsSolPts)+' pp',p.vsSolPts,scale,p.vsSolPts>=0?'#00e5ff':'#ff36c7',perfWindow+'D return '+signed(p.tokenChangePct)+'% versus SOL '+signed(p.solChangePct)+'%, a difference of '+signed(p.vsSolPts)+' percentage points'));if(!rows.length)root.textContent='Insufficient historical data';return}const sol=markets.get('solana');if(!Number.isFinite(sol?.change)){root.textContent='Benchmark unavailable';return}el('perfBaseline').textContent='Market snapshot until the scan finishes · SOL actual 24h return '+signed(sol.change)+'%';const rows=assets.filter(a=>a[0]!=='SOL'&&Number.isFinite(markets.get(a[1])?.change)).map(a=>({a,d:markets.get(a[1]).change-sol.change})).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d));const scale=Math.max(1,Math.ceil(Math.max(0,...rows.map(x=>Math.abs(x.d)))));el('perfAxis').textContent='Magnitude / '+scale+' pp';for(const x of rows)root.append(compactRadarRow(x.a,signed(x.d)+' pp',x.d,scale,x.d>=0?'#00e5ff':'#ff36c7','24h return difference versus SOL '+signed(x.d)+' percentage points'))}
for(const b of document.querySelectorAll('.windowPills button'))b.onclick=()=>{perfWindow=Number(b.dataset.window);for(const x of document.querySelectorAll('.windowPills button'))x.setAttribute('aria-pressed',String(x===b));renderDiscovery()};
function setWindow(n){windowDays=n;viewCount=n===30?180:CHART_INITIAL_COUNT;viewOffset=n===30?0:CHART_INITIAL_OFFSET;if(current)draw(current)}
let viewCount=CHART_INITIAL_COUNT,viewOffset=CHART_INITIAL_OFFSET,manualView=true,gesture=null,frame=0;
const touch=el('chartTouch');
function readChartPref(key,fallback){try{return localStorage.getItem('slushy.chart.'+key)??fallback}catch{return fallback}}
function saveChartPref(key,value){try{localStorage.setItem('slushy.chart.'+key,value)}catch{}}
let navigationMode=readChartPref('navigationMode',window.matchMedia('(pointer: coarse)').matches?'touch':'desktop');if(!['touch','joystick','desktop'].includes(navigationMode))navigationMode='touch';
let reversePan=readChartPref('reversePan','false')==='true',reverseZoom=readChartPref('reverseZoom','false')==='true';
function navigationHint(){if(navigationMode==='tilt')return 'Steer left/right to pan · forward/back to zoom · tap Steer to stop';if(navigationMode==='touch')return 'Drag left/right · Pinch either chart or across both';if(navigationMode==='desktop')return '← → move through candles · ↑ ↓ zoom · Shift for faster · Drag and scroll wheel work too';return 'Touch to center + zoom · Hold: '+(reverseZoom?'↑ zoom out · ↓ zoom in':'↑ zoom in · ↓ zoom out')+' · '+(reversePan?'← later · → earlier':'← earlier · → later')+'. Diagonal: pan + zoom. Move farther to accelerate.'}
for(const [id,key] of [['invertPan','reversePan'],['invertZoom','reverseZoom']]){const input=el(id);input.checked=key==='reversePan'?reversePan:reverseZoom;input.addEventListener('change',()=>{endGesture();if(key==='reversePan')reversePan=input.checked;else reverseZoom=input.checked;saveChartPref(key,String(input.checked));if(window.chartTools?.mode()==='pan')el('chartHint').textContent=navigationHint()})}
const clampNav=(v,a,b)=>Math.max(a,Math.min(b,v));
let navTurbo=readChartPref('turboDefault','true')==='true';const navRate=(v,axis)=>window.ChartNavigation.rate(v,axis,navTurbo);
// QA57: discrete, optional touch-only joystick learning feedback. No continuous motor or timer.
const qa57JoySelect=el('joyHapticMode');
const qa65MasterOff=typeof location!=='undefined'&&((new URLSearchParams(location.hash.slice(1)).get('haptic')??new URLSearchParams(location.search).get('haptic'))==='off');
const qa67HapticsOff=()=>typeof window.mfHapticsEnabled==='function'?!window.mfHapticsEnabled():qa65MasterOff;
let qa57JoyMode=readChartPref('joyHapticMode','rumble');
if(!['off','contact','training','light','rumble'].includes(qa57JoyMode))qa57JoyMode='rumble';
if(qa57JoySelect){qa57JoySelect.value=qa57JoyMode;qa57JoySelect.addEventListener('change',()=>{qa61JoyStop(gesture);qa57JoyMode=qa57JoySelect.value;saveChartPref('joyHapticMode',qa57JoyMode)})}
const qa57JoyStats={contact:0,pan:0,zoom:0,diagonal:0,boost:0,accepted:0,rumbleUpdates:0,rumbleStops:0,rumbleLevel:0};
function qa57JoyPulse(kind,ms){
 if(qa67HapticsOff()||qa57JoyMode==='off'||document.hidden||typeof navigator.vibrate!=='function')return false;
 try{qa57JoyStats[kind]++;if(navigator.vibrate(ms))qa57JoyStats.accepted++;return true}catch{return false}
}
function qa57JoyContact(g,e){
 if(navigationMode!=='joystick'||e.pointerType!=='touch'||!e.isPrimary)return;
 if(qa67HapticsOff()||qa57JoyMode==='off')return;
 g.qa57Haptic={last:performance.now(),sector:'',boost:false};
 qa57JoyPulse('contact',qa57JoyMode==='rumble'?[55,25,85]:qa57JoyMode==='light'?20:70);
}
function qa57JoyMotion(g,vx,vy){
 const h=g.qa57Haptic;if(!h||!['training','light'].includes(qa57JoyMode)||navigationMode!=='joystick'||g.direct||g.overview)return;
 const now=performance.now();const light=qa57JoyMode==='light';if(now-h.last<(light?140:240))return;
 const ax=Math.abs(vx),ay=Math.abs(vy),max=Math.max(ax,ay);if(max<.015)return;
 // Classify actual effective pan/zoom rates (including the configured dead zone).
 // A pulse occurs only on a new motion sector or the upper speed band, never per candle/frame.
 const sector=Math.min(ax,ay)>=max*.30?'diagonal':ax>ay?'pan':'zoom';
 if(!h.boost&&max>=.55){h.boost=true;h.sector=sector;h.last=now;qa57JoyPulse('boost',light?28:[55,25,55]);return}
 if(max<.35)h.boost=false;
 if(sector!==h.sector){h.sector=sector;h.last=now;qa57JoyPulse(sector,light?(sector==='pan'?12:sector==='zoom'?18:22):(sector==='pan'?40:sector==='zoom'?55:[35,25,35]))}
}
// QA61: intensity illusion via duty cycle, not hardware amplitude. Reuse the existing joystick rAF.
// 360 ms bounded leases; 240 ms renewal aligned to two 120 ms cycles.
const qa61RumblePatterns=[[65,55,65,55,65,55],[90,30,90,30,90,30],[110,10,110,10,110,10],360];
function qa61JoyStop(g){
 const h=g?.qa57Haptic;if(!h?.rumbleLevel)return;
 h.rumbleLevel=0;qa57JoyStats.rumbleLevel=0;qa57JoyStats.rumbleStops++;
 try{navigator.vibrate(0)}catch{}
}
function qa61JoyRumble(g,vx,vy){
 const h=g?.qa57Haptic;
 if(!h||qa67HapticsOff()||qa57JoyMode!=='rumble'||navigationMode!=='joystick'||g.direct||g.overview||document.hidden||!(vx||vy)||typeof navigator.vibrate!=='function'){
  qa61JoyStop(g);return;
 }
 const N=window.ChartNavigation;
 const distance=Math.min(1,Math.hypot(N.joystickTravel(g.dx,'x',navTurbo),N.joystickTravel(g.dy,'y',navTurbo)));
 let level=distance<.25?1:distance<.5?2:distance<.75?3:4;const now=performance.now(),previous=h.rumbleLevel||0;
 // Schmitt band avoids rapid motor restarts near boundaries; skip tiny, fast reversals.
 if(previous&&level!==previous){
  const boundary=level>previous?previous*.25:(previous-1)*.25;
  if((level>previous&&distance<boundary+.025)||(level<previous&&distance>boundary-.025))level=previous;
 }
 if(previous&&level!==previous&&now-h.rumbleAt<48)return;
 // Refresh a bounded pattern only at a level transition or a 240ms lease renewal.
 if(h.rumbleLevel===level&&now-h.rumbleAt<240)return;
 h.rumbleLevel=level;h.rumbleAt=now;qa57JoyStats.rumbleLevel=level;
 qa57JoyPulse('rumbleUpdates',qa61RumblePatterns[level-1]);
}
window.mfJoystickHapticsReport=()=>({version:'QA89',radiusX:window.ChartNavigation.joystickRadius('x',navTurbo),radiusY:window.ChartNavigation.joystickRadius('y',navTurbo),speedCap:window.ChartNavigation.JOY_SPEED_CAP,mode:qa57JoyMode,masterOff:qa67HapticsOff(),hardwareAmplitude:false,leaseMs:240,patterns:qa61RumblePatterns,supported:typeof navigator.vibrate==='function',...qa57JoyStats});

const fingers=new Map();let pinch=null;
function hideFloatingJoy(){const j=el('floatingJoy');if(j)j.hidden=true}
function paintFloatingJoy(g){const j=el('floatingJoy');if(!j)return;if(!g||navigationMode!=='joystick'||g.direct||window.chartTools?.mode()!=='pan'){hideFloatingJoy();return}const N=window.ChartNavigation,rx=N.joystickRadius('x',navTurbo),ry=N.joystickRadius('y',navTurbo),dx=g.dx*90/rx,dy=g.dy*75/ry,m=Math.max(1,Math.hypot(dx/90,dy/75)),x=dx/m,y=dy/m; j.style.left=g.x+'px';j.style.top=g.y+'px';el('joyPuck').setAttribute('transform','translate('+x+' '+y+')');el('joyVector').setAttribute('x2',x);el('joyVector').setAttribute('y2',y);el('joyHalo').setAttribute('opacity',String(.1+.65*Math.max(Math.abs(navRate(g.dx,'x')),Math.abs(navRate(g.dy,'y')))/N.JOY_SPEED_CAP));j.hidden=false}
// Boundary feedback is purely visual; the data viewport stays within its legal range.
let elasticX=0,elasticFrame=0;
function elasticAllowed(){return !matchMedia('(prefers-reduced-motion: reduce)').matches&&!window.sonarChart?.playing&&!document.hidden;}
function elasticLayer(root,clipId,dx){if(!root)return;let layer=root.querySelector('[data-elastic-layer]');if(!layer&&dx){const nodes=Array.from(root.children).filter(n=>n.getAttribute('clip-path')==='url(#'+clipId+')');if(!nodes.length)return;const ns='http://www.w3.org/2000/svg',outer=document.createElementNS(ns,'g');layer=document.createElementNS(ns,'g');outer.setAttribute('clip-path','url(#'+clipId+')');layer.setAttribute('data-elastic-layer','');root.insertBefore(outer,nodes[0]);outer.append(layer);for(const n of nodes){n.removeAttribute('clip-path');layer.append(n)}}if(layer)layer.setAttribute('transform','translate('+dx+' 0)');}
function applyElastic(){const g=chartGeometry;if(!g)return;const dx=elasticAllowed()?elasticX:0;elasticLayer(el('chart'),'fluidPlotClip',dx);const volume=el('chartVolume');elasticLayer(volume,'fluidVolumeClip',dx*(volume?.clientWidth||g.W)/g.W);}
function setElastic(x){elasticX=elasticAllowed()&&Number.isFinite(x)?x:0;applyElastic()}
function cancelElastic(){cancelAnimationFrame(elasticFrame);elasticFrame=0;setElastic(0)}
function returnElastic(x){cancelElastic();if(!x||!elasticAllowed())return;const start=performance.now(),d=current;setElastic(x);function spring(t){if(current!==d||document.body.dataset.view!=='chartSection'||!elasticAllowed()){cancelElastic();return}const dx=window.ChartNavigation.elasticReturn(x,t-start);setElastic(dx);if(Math.abs(dx)>.1)elasticFrame=requestAnimationFrame(spring);else cancelElastic()}elasticFrame=requestAnimationFrame(spring)}
window.chartElastic={apply:applyElastic,cancel:cancelElastic};
let glideFrame=0;function stopGlide(){cancelAnimationFrame(glideFrame);glideFrame=0;cancelElastic()}function glide(v,joystick=false){if(matchMedia('(prefers-reduced-motion: reduce)').matches||Math.abs(v)<.05)return;const d=current,N=window.ChartNavigation,scale=viewCount/Math.max(1,(chartGeometry?.right||touch.clientWidth)-8);let last=performance.now(),elapsed=0;function step(t){if(current!==d||document.hidden||document.body.dataset.view!=='chartSection'||window.chartTools?.mode()!=='pan'||window.sonarChart?.playing){glideFrame=0;return}const timing=N.glideFrameTiming(t-last);last=t;if(timing.stop){glideFrame=0;draw(d);return}if(!timing.dt){glideFrame=requestAnimationFrame(step);return}const dt=timing.dt;elapsed+=dt;const raw=viewOffset+N.glideDistance(v,dt,joystick)*scale,o=N.fluidWindow(raw,viewCount,d.candles.length).offset;const excess=N.edgePull(raw,o,viewCount,chartGeometry.right-8);if(Math.abs(excess)>.01){viewOffset=o;glideFrame=0;draw(d);returnElastic(N.elasticPixels(excess+Math.sign(excess)*Math.abs(v)*45,chartGeometry.right-8));return}v=N.momentum(v,dt,joystick);if(elapsed>(joystick?N.JOY_MAX_MS:N.GLIDE_MAX_MS)||Math.abs(v)<.025||Math.abs(o-viewOffset)<1e-6){glideFrame=0;draw(d);return}viewOffset=o;draw(d,true);glideFrame=requestAnimationFrame(step)}glideFrame=requestAnimationFrame(step)}
function endGesture(){qa61JoyStop(gesture);stopGlide();hideFloatingJoy();const changed=!!(gesture?.changed||pinch?.changed);gesture=null;pinch=null;fingers.clear();cancelAnimationFrame(frame);if(changed&&current)draw(current)}
function tick(t){if(!gesture)return;const g=gesture,dt=Math.min(.15,Math.max(0,(t-(g.last||t))/1000));g.last=t;paintFloatingJoy(g);if(current&&(g.overview||window.chartTools?.mode()==='pan')){
const ax=Math.abs(g.dx),ay=Math.abs(g.dy);if(Math.max(ax,ay)>=4)g.engaged=true;const vx=(g.engaged?navRate(g.dx,'x'):0)*(reversePan?-1:1),vy=(g.engaged?navRate(g.dy,'y'):0)*(reverseZoom?1:-1),n=current.candles.length;
if(document.body.dataset.view==='chartSection')qa61JoyRumble(g,vx,vy);else qa61JoyStop(g);
if(!g.overview){g.joySampleAt=performance.now();g.joyVelocity=0;}if(vx||vy){const oldCenter=n-viewOffset-viewCount/2;manualView=true;g.moved=true;g.count=clampNav(g.count*Math.exp(-vy*dt*(navTurbo?9:2.5)),Math.min(8,n),n);const desired=g.center+vx*dt*(navTurbo?Math.max(g.count*8,n*2.5):g.count*1.8);g.center=clampNav(desired,g.count/2,n+g.count/2-1);const w=window.ChartNavigation.fluidWindow(n-g.center-g.count/2,g.count,n),{count,offset}=w;if(!g.overview){const N=window.ChartNavigation,plot=Math.max(1,(chartGeometry?.right||touch.clientWidth)-8),pull=N.edgePull(n-desired-g.count/2,offset,count,plot);g.edgePull=Math.abs(pull)>.01&&Math.abs(vx)>0?Math.max(-plot,Math.min(plot,(Math.sign(pull)===Math.sign(g.edgePull)?g.edgePull:0)+pull)):0;setElastic(N.elasticPixels(g.edgePull,plot));}if(!g.overview&&vx&&dt>0){g.joyVelocity=-(n-offset-count/2-oldCenter)*Math.max(1,(chartGeometry?.right||touch.clientWidth)-8)/count/(dt*1000);}if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;g.changed=true;draw(current,true);qa57JoyMotion(g,vx,vy)}}}else qa61JoyStop(g);
frame=requestAnimationFrame(tick)}
function beginSingle(e){const n=current.candles.length;let focus=null;
if(navigationMode==='joystick'&&chartGeometry){const chart=el('chart'),m=chart.getScreenCTM(),g=chartGeometry;if(m){const p=chart.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse());if(q.y>=g.top&&q.y<=g.bottom)focus=window.ChartNavigation.focusAt(g,(q.x-8)/Math.max(1,g.right-8),n);}}
if(focus){manualView=true;viewCount=focus.count;viewOffset=focus.offset;draw(current,true);}
const count=Math.min(n,viewCount);gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,last:0,count,center:n-viewOffset-count/2,moved:false,axis:null,changed:!!focus,focusIndex:focus?.index};cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
function pinchMetrics(){const [a,b]=[...fingers.values()];return {distance:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2}}
touch.addEventListener('pointerdown',e=>{if(!current||e.button!==0||window.chartTools?.mode()!=='pan'||fingers.size>=2)return;stopGlide();if(window.sonarChart?.playing){window.sonarChart.stop();draw(current,true)}fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(e.cancelable)e.preventDefault();try{touch.setPointerCapture(e.pointerId)}catch{}if(fingers.size===1){beginSingle(e);qa57JoyContact(gesture,e);if(navigationMode!=='joystick'){cancelAnimationFrame(frame);gesture.direct=true;gesture.offset=viewOffset;gesture.plot=Math.max(1,(chartGeometry?.right||touch.clientWidth)-8);gesture.sampleAt=performance.now();gesture.sampleOffset=viewOffset;gesture.sampleX=e.clientX}return}qa61JoyStop(gesture);gesture=null;cancelElastic();hideFloatingJoy();cancelAnimationFrame(frame);const p=pinchMetrics(),n=current.candles.length,count=Math.min(n,viewCount),rect=el('chart').getBoundingClientRect(),fraction=clampNav((p.x-rect.left-8)/Math.max(1,(chartGeometry?.right||rect.width)-8),0,1);pinch={distance:p.distance,x:p.x,count,anchor:n-viewOffset-count+count*fraction,fraction};manualView=true});
touch.addEventListener('pointermove',e=>{if(!fingers.has(e.pointerId))return;if(e.cancelable)e.preventDefault();fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&fingers.size===2&&current){const p=pinchMetrics(),n=current.candles.length,count=clampNav(pinch.count*pinch.distance/p.distance,Math.min(8,n),n),rect=el('chart').getBoundingClientRect(),plot=Math.max(1,(chartGeometry?.right||rect.width)-8),fraction=clampNav(pinch.fraction-(p.x-pinch.x)/plot,0,1),offset=window.ChartNavigation.fluidWindow(n-(pinch.anchor-count*fraction)-count,count,n).offset;if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;pinch.changed=true;draw(current,true)}return}if(!gesture||gesture.id!==e.pointerId)return;gesture.dx=e.clientX-gesture.x;gesture.dy=e.clientY-gesture.y;if(Math.hypot(gesture.dx,gesture.dy)>(gesture.direct?8:4))gesture.moved=true;if(gesture.direct&&gesture.moved&&current){const n=current.candles.length,N=window.ChartNavigation,raw=gesture.offset+gesture.dx*gesture.count/gesture.plot,offset=N.fluidWindow(raw,gesture.count,n).offset;setElastic(N.elasticPixels(N.edgePull(raw,offset,gesture.count,gesture.plot),gesture.plot));manualView=true;const now=performance.now();if(gesture.sampleAt!==undefined&&now>gesture.sampleAt)gesture.velocity=window.ChartNavigation.sampleVelocity(gesture.velocity,e.clientX-gesture.sampleX,now-gesture.sampleAt);gesture.sampleAt=now;gesture.sampleOffset=offset;gesture.sampleX=e.clientX;if(offset!==viewOffset){viewOffset=offset;gesture.changed=true;draw(current,true)}}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])touch.addEventListener(event,e=>{if(!fingers.has(e.pointerId))return;if(pinch){endGesture();return}if(!gesture||gesture.id!==e.pointerId){fingers.delete(e.pointerId);return}if(event==='pointerup'&&!gesture.moved&&current&&chartGeometry){const chart=el('chart'),p=chart.createSVGPoint(),m=chart.getScreenCTM();if(m){p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse()),g=chartGeometry;if(q.x>=8&&q.x<=g.right&&q.y>=g.top&&q.y<=g.bottom){const i=gesture.focusIndex??Math.floor(g.origin+(q.x-8)/g.step),a=current.candles[i];if(i<g.end&&a)el('chartToolStatus').textContent=new Date(a[0]).toLocaleDateString()+' · O '+usd(a[1])+' · H '+usd(a[2])+' · L '+usd(a[3])+' · C '+usd(a[4]);}}}const joy=!gesture.direct,N=window.ChartNavigation,now=performance.now();if(event==='pointerup'&&!joy&&gesture.moved&&Number.isFinite(gesture.sampleX)&&now>gesture.sampleAt&&Math.abs(e.clientX-gesture.sampleX)>=1){gesture.velocity=N.sampleVelocity(gesture.velocity,e.clientX-gesture.sampleX,now-gesture.sampleAt);gesture.sampleAt=now;}const v=event==='pointerup'&&e.pointerType==='touch'&&gesture.moved?(joy?N.joystickRelease(gesture.joyVelocity,now-gesture.joySampleAt,gesture.dx,gesture.dy):N.releaseVelocity(gesture.velocity,now-gesture.sampleAt)):0;const edge=event==='pointerup'?elasticX:0;endGesture();if(edge)returnElastic(edge);else if(v)glide(v,joy)});
// Scope native gesture suppression to the joystick chart, not the rest of the page.
for(const type of ['touchstart','touchmove'])touch.addEventListener(type,e=>{if(navigationMode==='joystick'&&window.chartTools?.mode()==='pan'&&current&&e.cancelable)e.preventDefault()},{passive:false});
touch.addEventListener('contextmenu',e=>{if(navigationMode==='joystick'&&window.chartTools?.mode()==='pan')e.preventDefault()});
touch.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!touch.hasPointerCapture(e.pointerId))endGesture()});
window.addEventListener('blur',endGesture);window.addEventListener('pagehide',endGesture);document.addEventListener('visibilitychange',()=>{if(document.hidden)endGesture()});
let wheelTimer=0;touch.addEventListener('wheel',e=>{if(navigationMode==='joystick'||!current||window.chartTools?.mode()!=='pan')return;e.preventDefault();if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();const n=current.candles.length,rect=el('chart').getBoundingClientRect(),fraction=clampNav((e.clientX-rect.left-8)/Math.max(1,(chartGeometry?.right||rect.width)-8),0,1),count=clampNav(Math.round(viewCount*Math.exp(clampNav(e.deltaY*(e.deltaMode===1?16:1),-250,250)*.0025)),Math.min(8,n),n),anchor=n-viewOffset-viewCount+viewCount*fraction;viewOffset=window.ChartNavigation.offsetFor(n-anchor-count*(1-fraction),count,n);viewCount=count;manualView=true;draw(current,true);clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>{if(current)draw(current)},100)},{passive:false});
function jumpHistory(offset){if(!current)return;endGesture();if(window.sonarChart?.playing)window.sonarChart.stop();manualView=true;viewOffset=Math.max(0,Math.min(offset,Math.max(0,current.candles.length-viewCount)));draw(current)}el('oldest').onclick=()=>jumpHistory(current?current.candles.length-viewCount:0);el('latest').onclick=()=>jumpHistory(0);el('historyPosition').oninput=()=>jumpHistory(Number(el('historyPosition').max)-Number(el('historyPosition').value));el('timeframe').onchange=()=>{chartTf=el('timeframe').value;viewCount=CHART_INITIAL_COUNT;viewOffset=CHART_INITIAL_OFFSET;manualView=true;loadChart(active)};el('resetChart').onclick=()=>{if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();window.microHistory?.cancelNavigation?.();manualView=true;setWindow(10)};
touch.tabIndex=0;touch.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0)touch.focus({preventScroll:true})},true);touch.setAttribute('aria-label','Chart navigation. Arrow keys pan and zoom; Home and End jump to history and latest.');document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||document.body.dataset.view!=='chartSection'||!current?.candles?.length||document.querySelector('dialog[open]'))return;const target=e.target;if(target?.closest?.('input,select,textarea,button,a,[contenteditable]:not([contenteditable="false"]),[role="slider"],#microHistoryMap'))return;if(window.chartTools?.mode()!=='pan'){if(touch.contains(target))window.chartTools?.handleKey(e);return;}if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();window.microHistory?.cancelNavigation?.();const w=window.ChartNavigation.keyWindow(e.key,viewOffset,viewCount,current.candles.length,e.shiftKey);if(!w)return;manualView=true;viewCount=w.count;viewOffset=w.offset;draw(current);});

let speechRun=0,mode='',paused=false,utterance=null,context=null,tuningOscillator=null;
let audioEnabled=false,muted=false;
const radio=createRadioPlayer(el('authentic'),{
  latency(sample){window.mfAudioTiming=sample;window.dispatchEvent(new Event("mf:audio-latency"));scheduleSelectedWarm();},
  status(message){
    el('playing').textContent=message==='Tuning…'?'Tuning '+active[0]+'…':message;
    window.prototypeUI?.syncRadio();
    window.mfRadioSync?.();
  },
  progress(media){
    const p=el('progress'),t=media.currentTime,d=media.duration;
    p.disabled=mode!=='recorded'||!Number.isFinite(d)||d<=0;
    if(p.disabled)return;
    p.value=t/d;
    const fmt=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0');
    el('elapsed').textContent=fmt(t)+' / '+fmt(d)+' · −'+fmt(Math.max(0,d-t));
  },
  ended(){finish(speechRun)},
  interrupted(){paused=true;el('pause').textContent='Resume';window.prototypeUI?.syncRadio()},
  failed(blocked){
    stopRadio();
    const retry=el('radioRetry');
    retry.textContent=blocked?'Tap to play '+active[0]:'Retry '+active[0]+' audio';
    el('playing').textContent=blocked?'Tap Play to enable audio':'Audio unavailable · Tap to retry';
    retry.hidden=false;
  }
});
let warmTimer=0,lastWarmTap=0;
const warmTried=new Map(),warmAttempts=new Map(),warmRetryAt=new Map();
const audioCache=createBriefingCache({
  limit:5*1024*1024,
  pinned:url=>radio.references(url),
  onChange(result){if(result.retryable&&warmTried.get(result.path)===result.revision&&(warmAttempts.get(result.path)||0)<2){warmTried.delete(result.path);warmRetryAt.set(result.path,Date.now()+1200);}window.mfAudioCache=audioCache.stats();window.dispatchEvent(new Event("mf:audio-latency"));scheduleSelectedWarm();}
});
function scheduleSelectedWarm(delay=120){
  if(warmTimer)return;
  if(document.hidden||navigator.connection?.saveData||/^(slow-)?2g$/.test(navigator.connection?.effectiveType||""))return;
  if(!window.mfStartup?.marks["radar-usable-paint"]&&document.body.dataset.view==="radarCard")return;
  warmTimer=setTimeout(()=>{
    warmTimer=0;
    const run=()=>{
      if(document.hidden||el('source').value!=='recorded')return;
      if(radio.waiting()||Date.now()-lastWarmTap<350){scheduleSelectedWarm(350);return}
      if(audioCache.stats().busy)return;
      audioCache.reap();
      const selected=recordings[active[0]],path='/'+selected.file;
      const cached=audioCache.get(path,selected.timestamp);
      if(cached&&!mode&&Date.now()>=(window.mfRadarPriorityUntil||0))radio.prepare(path,cached);
      const order=[active[0],...assets.map(a=>a[0]).filter(s=>s!==active[0])];
      let nextRetry=Infinity;
      for(const symbol of order){
        const rec=recordings[symbol],url='/'+rec.file,revision=rec.timestamp;
        if(!revision||audioCache.get(url,revision)||warmTried.get(url)===revision)continue;
        const retryAt=warmRetryAt.get(url)||0;
        if(retryAt>Date.now()){nextRetry=Math.min(nextRetry,retryAt);continue;}
        warmRetryAt.delete(url);
        warmTried.set(url,revision);warmAttempts.set(url,(warmAttempts.get(url)||0)+1);
        void audioCache.warm(url,revision);
        return;
      }
      if(Number.isFinite(nextRetry))scheduleSelectedWarm(Math.max(120,nextRetry-Date.now()));
    };
    run(); // Only low-priority encoded fetch; no audio decoding on this path.
  },delay);
}
window.addEventListener("message",e=>{
  if(e.origin===location.origin&&e.source===el("radarFrame").contentWindow&&e.data?.type==="mf:usable-paint")scheduleSelectedWarm();
});
document.addEventListener("visibilitychange",()=>{if(document.hidden)audioCache.cancel();else {void loadManifest();scheduleSelectedWarm()}});
window.addEventListener("pagehide",()=>audioCache.cancel());
el('radioRetry').onclick=()=>listenRadio();
function clearFocus(){el('chart').classList.remove('range-focus','history-focus');for(const id of ['price','change','cap','volume'])el(id).classList.remove('metric-focus');for(const p of el('dialogue').children)p.classList.remove('active')}
function stopRadio(immediate=false){
  speechRun++;
  const voice=mode==='device';
  mode='';paused=false;
  radio.stop(!immediate);
  if(tuningOscillator){try{tuningOscillator.stop()}catch{}tuningOscillator=null}
  if(voice&&'speechSynthesis' in window){window.speechSynthesis.cancel();window.speechSynthesis.resume()}
  clearFocus();
  el('radioRetry').hidden=true;
  el('progress').value=0;el('progress').disabled=true;
  el('elapsed').textContent='Ready';el('playing').textContent='Ready';
  el('pause').textContent='Pause';
  window.prototypeUI?.syncRadio();
  scheduleSelectedWarm();
}
function tone(){if(muted||!el('tones').checked)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;context=context||new C();context.resume().catch(()=>{});const o=context.createOscillator(),g=context.createGain();o.frequency.value=440+assets.indexOf(active)*35;g.gain.setValueAtTime(.035,context.currentTime);g.gain.exponentialRampToValueAtTime(.001,context.currentTime+.18);o.connect(g);g.connect(context.destination);tuningOscillator=o;o.onended=()=>{if(tuningOscillator===o)tuningOscillator=null;try{o.disconnect();g.disconnect()}catch{}};o.start();o.stop(context.currentTime+.2)}catch{}}
function queue(){if(el('order').value==='sequence')return assets;if(discoveryRows.length){const ranked=discoveryRows.map(r=>r.a);return [...ranked,...assets.filter(a=>!ranked.includes(a))]}const sol=markets.get('solana')?.change;if(!Number.isFinite(sol))return assets;return [...assets].sort((a,b)=>(Number.isFinite(markets.get(b[1])?.change)?Math.abs(markets.get(b[1]).change-sol):-1)-(Number.isFinite(markets.get(a[1])?.change)?Math.abs(markets.get(a[1]).change-sol):-1))}
function finish(run){if(run!==speechRun)return;mode='';window.prototypeUI?.syncRadio();clearFocus();el('progress').disabled=true;el('progress').value=1;el('playing').textContent='Briefing complete';if(el('continuous').checked){const q=queue(),a=q[(q.indexOf(active)+1)%q.length];tune(a,true)}}
function focusLine(line,i){if(!manualView&&/30-day|historical dataset/i.test(line)&&windowDays!==30)setWindow(30);else if(!manualView&&/recent range|prior range|seven-day/i.test(line)&&windowDays!==10)setWindow(10);clearFocus();const p=el('dialogue').children[i];if(p)p.classList.add('active');if(/range|price extremes|liquidity walls/i.test(line))el('chart').classList.add('range-focus');else if(/candle|close-to-close|historical|seven-day/i.test(line))el('chart').classList.add('history-focus');if(/market capitalization|market cap/i.test(line))el('cap').classList.add('metric-focus');if(/volume|turnover/i.test(line))el('volume').classList.add('metric-focus');if(/24-hour|percentage points/i.test(line))el('change').classList.add('metric-focus')}
function listenRadio(prepared=false){
  window.mfSilenceButtonClick?.();
  void loadManifest();
  window.chartScrubUI?.stop();
  if(window.sonarChart?.playing)window.sonarChart.stop();
  el('startOverlay').hidden=true;
  audioEnabled=true;
  if(prepared!==true)stopRadio();
  const run=speechRun;
  if(el('source').value==='recorded'){
    mode='recorded';
    const rec=recordings[active[0]],path='/'+rec.file,cached=audioCache.get(path,rec.timestamp);
    lastWarmTap=Date.now();
    if(!cached)audioCache.cancel();
    radio.start(path,cached);
    scheduleSelectedWarm();
    return;
  }
  tone();
if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){el('playing').textContent='Device speech unavailable';return}if(!current||!markets.has(active[1])){el('playing').textContent='Wait for market and chart data';return}mode='device';window.prototypeUI?.syncRadio();const lines=Array.from(el('dialogue').children).map(p=>p.lastChild.textContent),voices=window.speechSynthesis.getVoices().filter(v=>v.lang.startsWith('en'));function next(i){if(run!==speechRun)return;if(i>=lines.length){finish(run);return}const u=new SpeechSynthesisUtterance(lines[i].replace(/\bpyth\b/gi,'pith'));utterance=u;u.lang='en-US';u.rate=i%2?.92:1.04;u.pitch=i%2?.8:1.15;if(voices.length)u.voice=voices[i%2%voices.length];el('playing').textContent=(i%2?'Dusty':'Slushy')+' · '+lines[i];el('progress').value=i/lines.length;el('elapsed').textContent='Segment '+(i+1)+' of '+lines.length;focusLine(lines[i],i);u.onend=()=>next(i+1);u.onerror=()=>{if(run===speechRun){stopRadio();el('playing').textContent='Device speech interrupted. Tap Play to retry.'}};window.speechSynthesis.speak(u);if(muted)window.speechSynthesis.pause()}next(0)}
el('progress').oninput=()=>{if(mode==='recorded')radio.seek(Number(el('progress').value))};
el('source').onchange=()=>{stopRadio();el('recorded').hidden=el('source').value!=='recorded';renderRadio();if(el('source').value==='device'&&chartDeferred)void loadChart(active)};
el('listen').onclick=()=>listenRadio();
el('stop').onclick=()=>stopRadio();
el('pause').onclick=()=>{
  if(!mode)return;
  paused=!paused;
  if(!paused)window.mfSilenceButtonClick?.();
  if(mode==='recorded'){
    if(paused)radio.pause();else radio.resume();
  }else if(paused)window.speechSynthesis.pause();else if(!muted)window.speechSynthesis.resume();
  el('pause').textContent=paused?'Resume':'Pause';
  window.prototypeUI?.syncRadio();
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&mode==='recorded'&&!paused)radio.wake()});
window.addEventListener('pagehide',()=>stopRadio(true));
el('dockPause').onclick=()=>el('pause').click();el('dockStop').onclick=()=>{audioEnabled=false;el('autoTune').checked=false;stopRadio()};new MutationObserver(()=>{el('dockPause').textContent=el('pause').textContent}).observe(el('pause'),{childList:true,characterData:true,subtree:true});
function volatilityRadar(c,interval=14400000){const returns=c.slice(1).map((v,i)=>v[0]-c[i][0]===interval&&v[4]>0&&c[i][4]>0?Math.log(v[4]/c[i][4]):NaN);const sd=w=>{if(w.length!==6||!w.every(Number.isFinite))return null;const m=w.reduce((a,b)=>a+b,0)/6;return 100*Math.sqrt(w.reduce((a,b)=>a+(b-m)**2,0)/5)};const latest=sd(returns.slice(-6));const hist=[];for(let end=returns.length-6;end>=6;end-=6){const v=sd(returns.slice(end-6,end));if(v!==null)hist.push(v)}if(latest===null)return null;if(hist.length<14)return {latest,mean:null,z:null,n:hist.length,t:c[c.length-1][0]};const mean=hist.reduce((a,b)=>a+b,0)/hist.length;const sigma=Math.sqrt(hist.reduce((a,b)=>a+(b-mean)**2,0)/(hist.length-1));return {latest,mean,z:sigma>0?(latest-mean)/sigma:null,n:hist.length,t:c[c.length-1][0]}}
function volatilityLabel(v){return v.z===null?'Ranges too even to standardize':v.z>=2?'Unusually turbulent':v.z<=-2?'Unusually quiet':v.z>=1?'More turbulent than usual':v.z<=-1?'Quieter than usual':'Near typical volatility'}
let volatilityRows=[];
function renderVolatility(rows){volatilityRows=rows;const root=el('volatilityResults');root.replaceChildren();for(const {a,v} of [...rows].sort((a,b)=>Math.abs(b.v.z??0)-Math.abs(a.v.z??0))){const color=v.z===null?'#a0afbf':v.z>=1?'#ff36c7':v.z<=-1?'#00e5ff':'#9945ff';root.append(compactRadarRow(a,v.latest.toFixed(2)+'%',v.z,3,color,volatilityLabel(v)+' · '+(v.z===null?'baseline unavailable':signed(v.z)+'σ')+' · range '+v.latest.toFixed(2)+'% on '+v.day+' · typical '+v.mean.toFixed(2)+'% over '+v.n+' days'))}if(!rows.length)root.textContent='Insufficient historical data'}
let discoveryRows=[];
function renderRadarResults(results){discoveryRows=results;const root=el('radar');root.replaceChildren();for(const s of results){const b=document.createElement('button');b.className='radarRow';b.dataset.asset=s.a[0];const token=document.createElement('span');token.className='radarToken';const url=logoFor(s.a[1]);if(typeof url==='string'&&url.startsWith('https://')){const img=document.createElement('img');img.src=url;img.alt='';img.onerror=()=>img.remove();token.append(img)}const name=document.createElement('span'),symbol=document.createElement('strong'),full=document.createElement('small');symbol.textContent=s.a[0];full.textContent=s.a[2];name.append(symbol,full);token.append(name);const score=document.createElement('span');score.className='radarScore';score.textContent=signed(s.z)+'σ';score.style.color=s.z>=0?'#00e5ff':'#ff36c7';const bar=document.createElement('span');bar.className='diffbar';const fill=document.createElement('i');fill.style.width=Math.min(100,Math.abs(s.z)/3*100)+'%';fill.style.left='0';fill.style.background=score.style.color;bar.append(fill);b.append(token,score,bar);b.title='Return difference vs SOL '+signed(s.latest)+' pp; typical '+signed(s.mean)+' pp; '+s.n+' observations';b.setAttribute('aria-pressed',String(active===s.a));b.onclick=()=>selectAsset(s.a);root.append(b)}drawDiscoveryPlot()}
function drawDiscoveryPlot(){const host=el('radarPlot');host.replaceChildren();if(!discoveryRows.length){host.textContent='No radar readings yet. Press Scan.';return}const root=document.createElementNS('http://www.w3.org/2000/svg','svg');root.setAttribute('viewBox','0 0 340 270');root.setAttribute('width','100%');root.setAttribute('height','270');root.setAttribute('role','img');root.setAttribute('aria-label','Absolute deviation from typical behavior; magenta below, cyan above');host.append(root);const add=(tag,attrs,t)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(t)n.textContent=t;root.append(n);return n};const cx=170,cy=125;for(let i=1;i<=3;i++){add('circle',{cx,cy,r:i*30,fill:'none',stroke:'#526581'});add('text',{x:cx+4,y:cy-i*30+10,fill:'#a0afbf','font-size':10},i+'σ')}add('line',{x1:cx,y1:25,x2:cx,y2:225,stroke:'#526581'});add('circle',{cx,cy,r:4,fill:'#fff'});const groups=[discoveryRows.filter(s=>s.z<0),discoveryRows.filter(s=>s.z>=0)];groups.forEach((rows,g)=>rows.forEach((s,i)=>{const angle=(g===0?Math.PI/2:-Math.PI/2)+(i+1)*Math.PI/(rows.length+1),r=Math.min(3,Math.abs(s.z))*30,x=cx+Math.cos(angle)*r,y=cy+Math.sin(angle)*r,color=g===0?'#ff36c7':'#00e5ff';add('line',{x1:cx,y1:cy,x2:x,y2:y,stroke:color,opacity:.35});const dot=add('circle',{cx:x,cy:y,r:6,fill:color});const title=document.createElementNS('http://www.w3.org/2000/svg','title');title.textContent=s.a[0]+' '+signed(s.z)+'σ';dot.append(title);add('text',{x:cx+Math.cos(angle)*105,y:cy+Math.sin(angle)*105+4,'text-anchor':'middle',fill:color,'font-size':11},s.a[0])}));add('text',{x:10,y:258,fill:'#ff36c7','font-size':11},'Below typical');add('text',{x:330,y:258,'text-anchor':'end',fill:'#00e5ff','font-size':11},'Above typical')}
let radarData=null,standout=null;
// The radar picks the token furthest from its usual pattern against SOL and points the radio at it.
// Before anyone presses Play, the radio is tuned to it silently; audio only starts from a click.
let standoutScan=0;
function showStandout(rows,result,selectionRevision){
  const top=rows[0],box=el('standout');standout=top?.a??null;if(!top){box.hidden=true;return}
  const label=el('standoutText');
  if(result.mode==='combined'){
    label.textContent=(top.score>=0.25?"Today's standout: ":"Quiet day · highest combined: ")+top.a[0]+' · '+Math.abs(top.z).toFixed(2)+'σ price · '+top.multiple.toFixed(2)+'× usual volume';
    label.title='Equal weighting: closed-day absolute price anomaly vs SOL (close '+top.last+'), and current 24h turnover relative to the higher of its 7D and 30D average. Turnover '+top.turnover.toFixed(2)+'%, baseline '+top.base.toFixed(2)+'%. Combined score '+(100*top.score).toFixed(1)+'/100. Market snapshot '+result.marketAsOf+'; history through '+result.sampleThrough+'.';
  }else{
    label.textContent='Price-only standout: '+top.a[0]+' · '+Math.abs(top.z).toFixed(2)+'σ · volume ranking unavailable';
    label.title='Combined ranking unavailable: '+result.reason+'. Price-only fallback; closed-day data '+top.last+'.';
  }
  el('standoutPlay').textContent='Play the '+top.a[0]+' briefing';box.hidden=false;
  if(selectionRevision===standoutSelectionRevision&&!audioEnabled&&active===assets[0]&&top.a!==active)tune(top.a)
}
async function combinedStandout(rows,ticket,selectionRevision){
  // Do not block rendering or timeframe controls on turnover history.
  const box=el('standout');box.hidden=true;standout=null;
  const settle=(p)=>Promise.resolve().then(p).catch(()=>null);
  const [market,history]=await Promise.all([
    settle(()=>window.mfMarketSnapshot()),
    settle(async()=>{const r=await window.mfStandoutHistoryResponse();return r.ok?await r.json():null})
  ]);
  if(ticket!==standoutScan)return;
  const result=window.mfStandoutScore?.rank(rows,market,history)||{mode:'price-only',reason:'scoring module unavailable',rows};
  showStandout(result.rows,result,selectionRevision);
}

function renderOnchain(){const root=el('onchainResults');root.replaceChildren();if(!radarData)return;const rows=[radarData.baseline,...radarData.tokens].filter(t=>t.onchain).map(t=>({t,a:assets.find(x=>x[1]===t.id)})).filter(x=>x.a).sort((x,y)=>(y.t.onchain.volume24hUsd??0)-(x.t.onchain.volume24hUsd??0));for(const {t,a} of rows){const o=t.onchain,share=o.buyShare24h,b=document.createElement('button');b.className='radarRow';const score=document.createElement('span');score.className='radarScore';score.textContent=Number.isFinite(share)?Math.round(share*100)+'%':'n/a';score.style.color=!Number.isFinite(share)?'#a0afbf':share>=.5?'#00e5ff':'#ff36c7';const bar=document.createElement('span');bar.className='diffbar splitbar';if(Number.isFinite(share)){const buy=document.createElement('i');buy.style.width=share*100+'%';buy.style.left='0';buy.style.background='#00e5ff';const sell=document.createElement('i');sell.style.width=(1-share)*100+'%';sell.style.left=share*100+'%';sell.style.background='#ff36c7';bar.append(buy,sell)}const detail=(Number.isFinite(share)?Math.round(share*100)+'% of '+(o.buys24h+o.sells24h).toLocaleString('en-US')+' trades were buys ('+o.buys24h.toLocaleString('en-US')+' buys, '+o.sells24h.toLocaleString('en-US')+' sells) in the top '+o.pools+' pools':'Trade counts skipped for SOL')+(Number.isFinite(o.liquidityUsd)?' · liquidity '+compact(o.liquidityUsd):'')+' · 24h DEX volume '+compact(o.volume24hUsd);const meta=document.createElement('small');meta.className='onchainMeta';meta.textContent=Number.isFinite(o.liquidityUsd)?compact(o.liquidityUsd)+' liquidity · '+compact(o.volume24hUsd)+' volume':compact(o.volume24hUsd)+' 24h volume';const right=document.createElement('span');right.className='onchainCell';right.append(bar,meta);b.append(radarToken(a),score,right);b.title=detail;b.setAttribute('aria-label',a[2]+' '+detail);b.onclick=()=>selectAsset(a);root.append(b)}if(!rows.length)root.textContent='Onchain data unavailable'}
async function loadRadar(){const r=await fetch('/api/radar');const d=await r.json();if(!r.ok||!Array.isArray(d.tokens))throw Error(d.error||'Unavailable');radarToken.byId=new Map([d.baseline,...d.tokens].map(t=>[t.id,t]));return d}
el('scan').onclick=async()=>{const standoutTicket=++standoutScan,selectionRevision=standoutSelectionRevision;el('standout').hidden=true;standout=null;el('scan').disabled=true;el('radar').replaceChildren();el('volatilityResults').replaceChildren();el('onchainResults').replaceChildren();el('scanStatus').textContent='Scanning the Solana ecosystem…';el('openRadar').textContent='Scanning…';let results=[];try{const d=await loadRadar();radarData=d;const find=t=>assets.find(x=>x[1]===t.id);const missing=d.tokens.filter(t=>!t.unusual||!find(t)).map(t=>t.symbol);results=d.tokens.filter(t=>t.unusual&&find(t)).map(t=>({a:find(t),z:t.unusual.sigma,latest:t.unusual.latestRelativePts,mean:t.unusual.meanPts,n:t.unusual.samples,last:t.unusual.day}));results.sort((a,b)=>Math.abs(b.z)-Math.abs(a.z));renderRadarResults(results);void combinedStandout(results,standoutTicket,selectionRevision);renderVolatility([d.baseline,...d.tokens].filter(t=>t.volatility&&find(t)).map(t=>({a:find(t),v:{latest:t.volatility.dayRangePct,mean:t.volatility.typicalRangePct,z:t.volatility.rangeSigma,n:t.volatility.samples,day:t.volatility.day}})));renderDiscovery();renderOnchain();el('scanStatus').textContent=results.length+' of '+d.tokens.length+' tokens scored'+(missing.length?' · unavailable: '+missing.join(', '):'')+' · daily candles through '+d.asOfDay+' UTC · '+d.attribution+'. Scores are descriptive, not probabilities.'}catch{el('scanStatus').textContent='Radar data unavailable. Try Scan again in a minute.';el('standout').hidden=true;drawDiscoveryPlot()}finally{el('scan').disabled=false;el('openRadar').textContent='Radar · '+results.length+' results'}};
for(const b of document.querySelectorAll('.categoryTabs button'))b.onclick=()=>{for(const x of document.querySelectorAll('.categoryTabs button')){const on=x===b;x.setAttribute('aria-pressed',String(on));el(x.dataset.category+'Panel').hidden=!on}document.querySelector('.radarScroll').scrollTop=0};el('dockMute').onclick=()=>{muted=!muted;radio.setMuted(muted);if(muted&&tuningOscillator){try{tuningOscillator.stop()}catch{}tuningOscillator=null}el('dockMute').setAttribute('aria-label',muted?'Unmute radio':'Mute radio');window.prototypeUI?.syncRadio();el('dockMute').setAttribute('aria-pressed',String(muted));if(mode==='device'&&'speechSynthesis' in window){if(muted)window.speechSynthesis.pause();else if(!paused)window.speechSynthesis.resume()}};
for(const a of assets){const o=document.createElement('option');o.value=a[1];o.textContent=a[0]+' / USD';el('assetSelect').append(o);const station=document.createElement('option');station.value=a[1];station.textContent=a[0]+' · '+a[2];el('radioAssetSelect').append(station)}el('radioAssetSelect').value=active[1];el('radioAssetSelect').onchange=()=>{const a=assets.find(a=>a[1]===el('radioAssetSelect').value);if(a&&a!==active){tune(a,el('autoTune').checked||!!mode&&!paused);window.prototypeUI?.syncAsset();}};
function selectAsset(a){
  if(!a)return;
  standoutSelectionRevision++;
  const play=el('autoTune').checked;
  if(a!==active){tune(a,play);return}
  if(!play)return;
  if(paused)el('pause').click();
  else if(!mode)listenRadio();
  else if(mode==='recorded')radio.wake();
}
el('assetSelect').onchange=()=>selectAsset(assets.find(a=>a[1]===el('assetSelect').value));
el('standoutPlay').onclick=()=>{if(standout)standout===active?listenRadio():tune(standout,true)};
el('openRadar').onclick=()=>{el('radarCard').scrollIntoView({behavior:'smooth'});if(!el('scan').disabled)el('scan').click()};el('startScan').onclick=()=>{el('startOverlay').hidden=true;listenRadio();if(!el('scan').disabled)el('scan').click()};
// The manifest enriches the transcript only. Never change the selected
// station, start playback, or undo a pause when it arrives.
let manifestTask,manifestChecked=0;function loadManifest(){if(manifestTask)return manifestTask;if(Date.now()-manifestChecked<3600000)return Promise.resolve();return manifestTask=(async()=>{
  try{
    const r=await fetch('/briefings/manifest.json',{cache:'no-cache'});
    if(!r.ok)return;
    const m=await r.json();
    for(const [symbol] of assets){
      const x=m?.[symbol];
      if(x?.file!==symbol.toLowerCase()+'.mp3'||!Array.isArray(x.dialogue)||!x.dialogue.length||
         !x.dialogue.every(d=>typeof d?.text==='string')||!Number.isFinite(Date.parse(x.timestamp)))continue;
      if(recordings[symbol].timestamp!==x.timestamp){audioCache.invalidate('/briefings/'+x.file,x.timestamp);warmTried.delete('/briefings/'+x.file);warmAttempts.delete('/briefings/'+x.file);warmRetryAt.delete('/briefings/'+x.file);}
      recordings[symbol]={file:'briefings/'+x.file,timestamp:x.timestamp,
        speakers:x.dialogue.map(d=>d.voice_id==='w0wrCFJVxWAQEgNWVMsD'?'Dusty':'Slushy'),
        lines:x.dialogue.map(d=>d.text.replace(/^\[.*?\]\s*/,''))};
    }
    manifestChecked=Date.now();
    if(el('source').value==='recorded'){renderRadio();scheduleSelectedWarm();}
  }catch{/* Recordings remain playable without text metadata. */}
})().finally(()=>{manifestTask=null})}
function applyMarket(d,saved=false){
  markets=new Map(d.markets.map(m=>[m.id,m]));
  if(discoveryRows.length)renderRadarResults(discoveryRows);if(volatilityRows.length)renderVolatility(volatilityRows);stats();
  el('marketStatus').textContent=(saved?'Saved · ':'')+markets.size+' of 10 assets · Retrieved '+new Date(d.retrievedAt).toLocaleString()+(d.missing?.length?' · Missing: '+d.missing.join(', '):'');
}
(async()=>{const saved=window.mfSavedMarket();if(saved){applyMarket(saved,true);el('marketStatus').textContent+=' · Refreshing…';}
try{const d=await window.mfMarketSnapshot();if(saved&&(!d.retrievedAt||Date.parse(d.retrievedAt)<Date.parse(saved.retrievedAt)||d.missing?.length||d.markets.length<10))throw Error('Incomplete or older refresh');applyMarket(d,Date.now()-Date.parse(d.retrievedAt)>=120000)}
catch(e){el('marketStatus').textContent=saved?'Saved · refresh unavailable · Retrieved '+new Date(saved.retrievedAt).toLocaleString():'Market data unavailable: '+e.message}})();

;

(()=>{
// SOL Compression Sonar V14 on the token chart. Math, sound and audio recovery come from sonar-v14.js.
const S=window.SonarV14,toggle=el('sonarToggle'),play=el('sonarPlay'),reading=el('sonarReading'),panel=el('sonarPanel'),restore=el('sonarRestore');
let enabled=false,playing=false,timer,run=0,replayEnd=null;
const player=S.createPlayer({canvas:el('sonarWave'),title:el('sonarTitle'),timings:el('sonarTimings'),mute:el('sonarMute'),persistence:el('sonarPersistence'),isPlaying:()=>playing,onSoundControl:show=>{restore.hidden=!show}});
function stop(){run++;clearTimeout(timer);playing=false;replayEnd=null;player.stop();play.textContent='Listen replay';window.microHistory?.render?.()}
let cachedCandles=null,cachedBars=null;
function sonarBars(all){if(cachedCandles!==all){cachedCandles=all;cachedBars=S.calculate(all)}return cachedBars}
function paintSonar(all,end,count,step,y,emit,left=8){const bars=sonarBars(all),v=bars.slice(Math.max(0,end-count),end),x=i=>left+step*(i+.5);for(let i=0;i<v.length;i++){const b=v[i];if(b.compressed){const start=i;while(i+1<v.length&&v[i+1].compressed)i++;const group=v.slice(start,i+1),top=group.map((b,j)=>x(start+j)+','+y(b.top)),bottom=group.map((b,j)=>x(start+j)+','+y(b.bottom)).reverse();const a=x(start)-step*.45,r=x(i)+step*.45,c=S.compressionColor(v[i].pulseBars);emit('polygon',{points:[a+','+y((group[0].top+group[0].bottom)/2),...top,r+','+y((v[i].top+v[i].bottom)/2),...bottom].join(' '),fill:c,'fill-opacity':.20,stroke:c,'stroke-width':1.5})}else if(b.frozen){const n=v[i+1];emit('line',{x1:x(i),x2:n&&!n.compressed?x(i+1):x(i)+step*.45,y1:y(b.frozen.price),y2:y(n&&!n.compressed&&n.frozen?n.frozen.price:b.frozen.price),stroke:S.trackingColor(b),'stroke-width':2})}}return bars}
function clear(message){stop();player.reset();cachedCandles=null;cachedBars=null;reading.textContent=message;el('sonarTitle').textContent='Sonar';el('sonarTimings').replaceChildren();el('sonarWave').setAttribute('aria-label',message);play.disabled=true;restore.hidden=true;}
window.sonarChart={stop,clear,get enabled(){return enabled},get playing(){return playing},get replayEnd(){return replayEnd},paint:paintSonar,overlay(all,end,count,step,y,left=8){const bars=paintSonar(all,end,count,step,y,svg,left),b=bars[end-1];if(!b)return;reading.textContent=(b.compressed?'Compression':b.frozen?'Released · '+Math.round(S.delay(b)*1000)+' ms echo':'Outside compression')+' · '+(b.pulseBars||b.outsideBars)+' candles · '+new Date(b.date).toLocaleString();if(!playing)player.render(b,false,bars[end-2]??null);play.disabled=false}};
toggle.onclick=()=>{stop();enabled=!enabled;toggle.setAttribute('aria-pressed',String(enabled));toggle.checked=enabled;panel.hidden=!enabled;window.dispatchEvent(new Event('sonarvisibilitychange'));play.disabled=!enabled||!current;if(!enabled)player.reset();if(current)draw(current);if(enabled&&window.matchMedia('(max-width:900px), (orientation:landscape) and (max-height:650px)').matches)window.chartTools?.setIndicators(false)};
play.onclick=async()=>{if(playing){stop();if(current)draw(current);return}if(!enabled||!current||el('chartSection').hidden)return;window.chartElastic?.cancel();stopRadio();playing=true;play.textContent='Stop replay';const token=++run;
// enableSound(true) creates and resumes the AudioContext synchronously inside this click, as Safari requires.
await player.enableSound(true);if(token!==run)return;if(!current?.candles?.length){stop();return}player.updateSoundControl();
const d=current,asset=active,tf=chartTf,bars=sonarBars(d.candles);let i=Math.max(14,bars.length-60);
function tick(){if(token!==run)return;if(!enabled||el('chartSection').hidden||active!==asset||chartTf!==tf||current!==d||i>=bars.length){stop();return}replayEnd=i+1;player.beforeCandle();draw(d);player.render(bars[i],true,bars[i-1]);i++;timer=setTimeout(tick,S.candleInterval)}
tick()};
restore.onclick=()=>{void player.enableSound(true)};
el('assetSelect').addEventListener('change',stop);
})();

;

// Chart tools are independent of radio playback and reuse the existing SVG coordinates.
(()=>{
  const chart=el('chart'),surface=el('chartTouch'),status=el('chartToolStatus');
  const crosshairButton=el('chartCrosshair'),trendButton=el('chartTrendline'),measureButton=el('chartMeasure');
  const indicatorButton=el('chartIndicators'),panel=el('chartToolsPanel');
  const linesByMarket=new Map();
  let tool='pan',cursor=null,anchor=null,pointer=null,measurement=null,stroke=null;
  const key=()=>active[1]+':'+chartTf;
  const lines=()=>linesByMarket.get(key())||[];
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function hint(){
    status.textContent=tool==='crosshair'?'Move or tap on the chart to inspect a candle. Arrow keys move the crosshair.':(tool==='trend'||tool==='measure')?(anchor?'Select the second point. Escape cancels.':tool==='measure'?'Select two points to measure price change and time. Escape cancels.':'Touch and drag to draw a trend line, or tap two points. Escape cancels.'):'Tap candle to inspect · Hold either chart to navigate.';
    el('chartHint').textContent=tool==='pan'?navigationHint():'Select the active tool again to return to chart navigation.';
  }
  function setTool(next){
    endGesture();
    if(pointer!==null&&surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer);
    pointer=null;stroke=null;tool=next;cursor=null;anchor=null;if(tool!=='pan')manualView=true;if(tool==='measure')measurement=null;
    crosshairButton.setAttribute('aria-pressed',String(tool==='pan'&&navigationMode==='joystick'));el('chartPinch').setAttribute('aria-pressed',String(tool==='pan'&&['touch','desktop'].includes(navigationMode)));el('chartTilt').setAttribute('aria-pressed',String(tool==='pan'&&navigationMode==='tilt'));
    trendButton.setAttribute('aria-pressed',String(tool==='trend'));
    measureButton.setAttribute('aria-pressed',String(tool==='measure'));
    surface.dataset.tool=tool;
    surface.setAttribute('aria-label',tool==='pan'?'Chart navigation. Arrow keys pan and zoom.':tool==='crosshair'?'Candle crosshair. Arrow keys move, Escape returns to navigation.':(tool==='measure'?'Measure price and time.':'Trend line drawing.')+' Arrow keys move, Enter sets a point, Escape cancels.');
    hint();render();
  }
  function indicators(open,restoreFocus=false,moveFocus=true){
    panel.hidden=!open;indicatorButton.setAttribute('aria-expanded',String(open));
    document.querySelector('.chartWorkspace').classList.toggle('indicators-open',open);
    if(open&&moveFocus){el('startOverlay').hidden=true;el('closeChartIndicators').focus()}
    else if(!open&&restoreFocus)indicatorButton.focus();
    if(current)draw(current);
  }
  crosshairButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool('pan')};
  trendButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool(tool==='trend'?'pan':'trend')};
  measureButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool(tool==='measure'?'pan':'measure')};
  indicatorButton.onclick=()=>indicators(panel.hidden);
  el('closeChartIndicators').onclick=()=>indicators(false,true);
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!indicatorButton.contains(e.target))indicators(false)});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(!panel.hidden){e.preventDefault();indicators(false,true)}
    else if(tool!=='pan'){e.preventDefault();const button=tool==='crosshair'?crosshairButton:tool==='measure'?measureButton:trendButton;setTool('pan');button.focus()}
  });
  function pointFromEvent(e,clip=false){
    if(!current||!chartGeometry)return null;
    const matrix=chart.getScreenCTM();if(!matrix)return null;
    const p=chart.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    const q=p.matrixTransform(matrix.inverse()),g=chartGeometry;
    // Reject the price axis and SVG letterboxing; do not turn them into chart points.
    if(!clip&&(q.x<8||q.x>g.right||q.y<g.top||q.y>g.bottom))return null;
     if(clip){q.x=clamp(q.x,8,g.right);q.y=clamp(q.y,g.top,g.bottom);}
    const index=clamp(Math.floor(g.origin+(q.x-8)/g.step),g.start,g.axisEnd-1);
    let price=g.priceAt(q.y);if(tool==='trend'&&current.candles[index]){const candle=current.candles[index];const near=[candle[2],candle[3]].filter(Number.isFinite).sort((a,b)=>Math.abs(g.y(a)-q.y)-Math.abs(g.y(b)-q.y))[0];if(Number.isFinite(near)&&Math.abs(g.y(near)-q.y)<=5)price=near;}const all=current.candles,interval=chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000;return {time:all[index]?.[0]??(all[all.length-1][0]+(index-all.length+1)*interval),price,freeIndex:g.origin+(q.x-8)/g.step};
  }
  function add(tag,attrs,parent,text){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    if(text!==undefined)n.textContent=text;parent.append(n);return n;
  }
  function coordinates(p){
    const all=current.candles,last=all[all.length-1][0],interval=chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000;const index=p.time>last?all.length-1+(p.time-last)/interval:all.findIndex(c=>c[0]===p.time);
    return index<0?null:{x:8+chartGeometry.step*(index-chartGeometry.origin+.5),y:chartGeometry.y(p.price),index};
  }
  function measureText(points){
    const [a,b]=points,p=coordinates(a),q=coordinates(b);
    const delta=b.price-a.price,percent=100*delta/a.price,bars=Math.abs(q.index-p.index),ms=Math.abs(b.time-a.time);
    const duration=ms>=86400000?(ms/86400000).toFixed(ms%86400000?1:0)+' days':ms>=3600000?(ms/3600000).toFixed(ms%3600000?1:0)+' hours':Math.round(ms/60000)+' minutes';
    return (delta>=0?'+':'')+usd(delta)+' ('+(percent>=0?'+':'')+percent.toFixed(2)+'%) · '+bars+' bars · '+duration;
  }
  function render(){
    window.microHistory?.renderDrawings?.();el('chartToolsOverlay')?.remove();el('clearTrendlines').hidden=!lines().length&&!measurement;const undoButton=el('undoTrendline');if(undoButton)undoButton.hidden=!lines().length;
    if(!current||!chartGeometry)return;
    const g=chartGeometry,root=add('g',{id:'chartToolsOverlay','aria-hidden':'true'},chart);
    const defs=add('defs',{},root),clip=add('clipPath',{id:'chartToolsClip'},defs);
    add('rect',{x:8,y:g.top,width:g.right-8,height:g.bottom-g.top},clip);
    const marks=add('g',{'clip-path':'url(#chartToolsClip)'},root);
    function segment(a,b,preview=false){
      const p=coordinates(a),q=coordinates(b);if(!p||!q)return;
      add('line',{class:preview?'trend-preview':'user-trendline',x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#bc8cff','stroke-width':2,'stroke-dasharray':preview?'4 4':'none','vector-effect':'non-scaling-stroke'},marks);
      for(const point of [p,q])add('circle',{cx:point.x,cy:point.y,r:3,fill:'#111c2d',stroke:'#00e5ff','stroke-width':1.5,'vector-effect':'non-scaling-stroke'},marks);
    }
    for(const line of lines())segment(line[0],line[1]);
    if(measurement){
      const [a,b]=measurement,p=coordinates(a),q=coordinates(b);
      if(p&&q){
        add('rect',{class:'chart-measure',x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),width:Math.max(1,Math.abs(q.x-p.x)),height:Math.max(1,Math.abs(q.y-p.y)),fill:b.price>=a.price?'#00e5ff':'#ff36c7','fill-opacity':.12,stroke:b.price>=a.price?'#00e5ff':'#ff36c7','stroke-width':1,'stroke-dasharray':'4 3'},marks);
        if(tool==='pan')status.textContent=measureText(measurement);
      }
    }
    if(anchor){
      if(cursor)segment(anchor,cursor,true);
      else{const p=coordinates(anchor);if(p)add('circle',{cx:p.x,cy:p.y,r:3,fill:'#00e5ff'},marks)}
    }
    if(!cursor||tool==='pan')return;
    const p=coordinates(cursor);if(!p||p.index<g.start||p.index>=g.axisEnd)return;if(Number.isFinite(cursor.freeIndex))p.x=clamp(8+g.step*(cursor.freeIndex-g.origin),8,g.right);
    add('line',{class:'chart-crosshair',x1:p.x,x2:p.x,y1:g.top,y2:g.bottom,stroke:'#a6c4d4','stroke-dasharray':'3 4','vector-effect':'non-scaling-stroke'},marks);
    add('line',{class:'chart-crosshair',x1:8,x2:g.right,y1:p.y,y2:p.y,stroke:'#a6c4d4','stroke-dasharray':'3 4','vector-effect':'non-scaling-stroke'},marks);
    const labelY=clamp(p.y,g.top+8,g.bottom-8);
    const priceLabel=usd(cursor.price),labelWidth=Math.max(42,priceLabel.length*6.9+10),labelX=Math.max(8,Math.min(g.right+2,g.W-labelWidth-2));
    add('rect',{x:labelX,y:labelY-10,width:labelWidth,height:20,rx:3,fill:'#183845'},root);
    add('text',{x:labelX+4,y:labelY+4,fill:'#00e5ff','font-size':11},root,priceLabel);
    if(tool==='crosshair'&&current.candles[p.index]){
      const c=current.candles[p.index],date=new Date(c[0]).toLocaleString([],chartTf==='1d'?{year:'numeric',month:'short',day:'numeric'}:{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
      status.textContent=date+' · O '+usd(c[1])+' · H '+usd(c[2])+' · L '+usd(c[3])+' · C '+usd(c[4]);
    }
  }
  function placePoint(p){
    if(!anchor){anchor=p;cursor=p;hint();render();return}
    if(tool==='trend'&&anchor.time===p.time){status.textContent='Choose a different candle for the second point.';return}
    if(tool==='measure'){measurement=[anchor,p];setTool('pan');status.textContent=measureText(measurement)}
    else{linesByMarket.set(key(),[...lines(),[anchor,p]]);setTool('pan');status.textContent='Trend line added. Select Trend Line to draw another.'}
  }
  surface.addEventListener('pointerdown',e=>{
    if(tool==='pan'||e.button!==0||!e.isPrimary||pointer!==null)return;
    const p=pointFromEvent(e);if(!p)return;
    e.preventDefault();surface.focus({preventScroll:true});cursor=p;
    if(tool==='trend'&&!anchor){pointer=e.pointerId;stroke={x:e.clientX,y:e.clientY,moved:false};anchor=p;try{surface.setPointerCapture(pointer)}catch{}render()}
    else if(tool==='trend'||tool==='measure')placePoint(p);
    else{pointer=e.pointerId;surface.setPointerCapture(pointer);render()}
  });
  surface.addEventListener('pointermove',e=>{
    if(tool==='pan'||!e.isPrimary||(pointer!==null&&pointer!==e.pointerId))return;
    if(stroke&&pointer===e.pointerId&&Math.hypot(e.clientX-stroke.x,e.clientY-stroke.y)>=4)stroke.moved=true;
    const p=pointFromEvent(e,!!stroke);if(p){cursor=p;render()}
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,e=>{
    if(pointer!==e.pointerId)return;
    const id=pointer,drag=stroke;pointer=null;stroke=null;if(surface.hasPointerCapture(id))surface.releasePointerCapture(id);
    if(drag){if(event!=='pointerup'){anchor=null;cursor=null;hint();render();return}const p=pointFromEvent(e,true);if(drag.moved&&p&&anchor&&p.time!==anchor.time){placePoint(p)}else{hint();render()}}
  });
  surface.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&pointer===null){cursor=null;render()}});
  const undo=document.createElement('button');undo.type='button';undo.textContent='Undo line';undo.id='undoTrendline';el('clearTrendlines').before(undo);undo.hidden=true;undo.onclick=()=>{linesByMarket.set(key(),lines().slice(0,-1));render();status.textContent='Last trend line removed.';};
   el('clearTrendlines').onclick=()=>{linesByMarket.delete(key());anchor=null;cursor=null;measurement=null;render();hint();status.textContent='Drawings cleared for '+active[0]+' / '+chartTf+'.'};
  function handleKey(e){
    if(tool==='pan'||!current||!chartGeometry)return false;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return false;
    e.preventDefault();const g=chartGeometry;
    let index=cursor?current.candles.findIndex(c=>c[0]===cursor.time):Math.floor((g.start+g.end-1)/2);
    if(e.key==='ArrowLeft')index--;if(e.key==='ArrowRight')index++;
    index=clamp(index,g.start,g.end-1);
    let price=cursor?.price??current.candles[index][4];
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')price=current.candles[index][4];
    const delta=(g.priceAt(g.top)-g.priceAt(g.bottom))/50;
    if(e.key==='ArrowUp')price+=delta;if(e.key==='ArrowDown')price-=delta;
    cursor={time:current.candles[index][0],price:clamp(price,g.priceAt(g.bottom),g.priceAt(g.top))};
    if((tool==='trend'||tool==='measure')&&(e.key==='Enter'||e.key===' '))placePoint(cursor);else render();
    return true;
  }
  window.chartTools={mode:()=>tool,render,handleKey,setIndicators:indicators,drawingState:()=>({lines:lines(),measurement,anchor,cursor,tool}),overviewPoint(p,commit){if(tool!=='trend'&&tool!=='measure')return false;if(!p)return true;cursor=p;if(commit)placePoint(p);else render();return true},resetForMarket(){
    endGesture();anchor=null;cursor=null;measurement=null;if(tool!=='pan')manualView=true;
    if(pointer!==null&&surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer);
    pointer=null;stroke=null;el('chartToolsOverlay')?.remove();el('clearTrendlines').hidden=!lines().length;hint();
  }};
  setTool('pan');
})();

;
/*
 * Volume Aftershock (Neon Plasma Towers), designed by Slushy for Chart Labs.
 * Daily volume only. Works in the browser (window.VolumeAftershock) and in Node for tests.
 *
 * Tower height (raw), over all loaded daily candles, oldest first:
 *   baseline[t] = mean(V[t-30] ... V[t-1])
 *   excess[t]   = max(0, V[t] / baseline[t] - 1)
 *   raw[t]      = sum(0.8^k * excess[t-k]) for k = 0 ... min(12, t-30)
 * The first 30 candles are blank. Volumes must be finite and nonnegative and the baseline positive;
 * any invalid excess inside the sum makes that tower unavailable (null).
 *
 * Intensity curve: x = clamp((raw - 0.05) / 1.95, 0, 1), EMA with alpha = 2 / (smoothing + 1)
 * starting at 0; a missing raw value breaks the curve and resets the EMA to 0.
 * Level = 1 + round(14 * ema), out of 15. Smoothing never changes the towers.
 */
(function (root) {
  'use strict';
  const WINDOW = 30, DECAY = 0.8, TERMS = 13, THRESHOLD = 0.5;
  const valid = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;

  function excessSeries(volumes) {
    return volumes.map((v, t) => {
      if (t < WINDOW || !valid(v)) return null;
      let sum = 0;
      for (let i = t - WINDOW; i < t; i++) {
        if (!valid(volumes[i])) return null;
        sum += volumes[i];
      }
      const baseline = sum / WINDOW;
      return baseline > 0 ? Math.max(0, v / baseline - 1) : null;
    });
  }

  function rawSeries(volumes) {
    const excess = excessSeries(volumes);
    return excess.map((_, t) => {
      if (t < WINDOW) return null;
      let raw = 0;
      for (let k = 0; k <= Math.min(TERMS - 1, t - WINDOW); k++) {
        const e = excess[t - k];
        if (e === null) return null;
        raw += Math.pow(DECAY, k) * e;
      }
      return raw;
    });
  }

  function smoothSeries(raw, smoothing) {
    const n = Math.max(1, Math.min(40, Math.round(Number(smoothing)) || 10));
    const alpha = 2 / (n + 1);
    let ema = 0;
    return raw.map(v => {
      if (!valid(v)) { ema = 0; return null; }
      const x = Math.max(0, Math.min(1, (v - 0.05) / 1.95));
      ema += alpha * (x - ema);
      return ema;
    });
  }

  const level = ema => (valid(ema) ? 1 + Math.round(14 * ema) : null);

  function calculate(volumes, smoothing = 10) {
    const list = Array.isArray(volumes) ? volumes : [];
    const raw = rawSeries(list);
    const smooth = smoothSeries(raw, smoothing);
    return { raw, smooth, level: smooth.map(level) };
  }

  const VolumeAftershock = { WINDOW, DECAY, TERMS, THRESHOLD, calculate, rawSeries, smoothSeries, level };
  root.VolumeAftershock = VolumeAftershock;
  if (typeof module === 'object' && module.exports) module.exports = VolumeAftershock;
})(typeof window !== 'undefined' ? window : globalThis);

;
/*
 * Chart Labs volume pane: trading volume under the price chart, for the same candles and the same
 * x positions, so it follows pan, zoom, joystick and timeframe changes.
 *
 * Data: /api/candles `volumes` (CoinGecko market_chart total_volumes, USD, see lib/volume.mjs).
 * - 1D: volume of each UTC day, drawn as bars (cyan to violet by visible volume, brighter caps on up days), or, if chosen under
 *   Indicators, as Slushy's Volume Aftershock (Neon Plasma Towers, see volume-aftershock.js).
 * - 4H and 1H: CoinGecko has no volume per candle, so the pane shows the rolling 24 hour volume at
 *   each candle close as a line, and its label says so. Volume Aftershock is daily only.
 * Missing values stay empty. The pane is on by default and can be turned off under Indicators.
 */
(() => {
  'use strict';
  const PREF = 'hackathonVolumeV1';
  const STYLE_PREF = 'chartVolumeStyleV3';
  const SMOOTH_PREF = 'chartAftershockSmoothV1';
  const root = el('chartVolume');
  const toggle = el('toggleVolume');
  const NS = 'http://www.w3.org/2000/svg';
  const A = window.VolumeAftershock;
  let shown = readChartPref(PREF, 'true') === 'true';
  let style = readChartPref(STYLE_PREF, 'bars') === 'aftershock' && A ? 'aftershock' : 'bars';
  let smoothing = Math.max(1, Math.min(40, Math.round(Number(readChartPref(SMOOTH_PREF, '10'))) || 10));
  toggle.checked = shown;

  // Indicators: Volume style (daily only) and the Aftershock smoothing slider.
  const styleChoice = document.createElement('label');
  styleChoice.className = 'indicatorChoice volumeStyleChoice';
  const select = document.createElement('select');
  select.id = 'volumeStyle';
  for (const [value, name] of [['bars', 'Volume'], ['aftershock', 'Volume Aftershock']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = name;
    select.append(option);
  }
  select.value = style;
  styleChoice.append(document.createTextNode('Volume style'), select);
  const smoothChoice = document.createElement('label');
  smoothChoice.className = 'indicatorChoice volumeStyleChoice';
  const smoothText = document.createElement('span');
  const smoothInput = document.createElement('input');
  Object.assign(smoothInput, { type: 'range', min: '1', max: '40', step: '1', id: 'aftershockSmoothing', value: String(smoothing) });
  smoothChoice.append(smoothText, smoothInput);
  toggle.closest('label').after(styleChoice, smoothChoice);

  let daily = true;
  function syncControls() {
    styleChoice.hidden = !shown;
    select.disabled = !daily || !A;
    select.value = daily && A ? style : 'bars';
    select.title = daily ? 'Choose how daily volume is shown' : 'Volume Aftershock uses daily candles. Switch to 1D to choose it.';
    smoothChoice.hidden = !shown || !daily || style !== 'aftershock';
    smoothText.textContent = 'Aftershock smoothing · ' + smoothing + ' candles';
  }
  toggle.onchange = () => {
    shown = toggle.checked;
    saveChartPref(PREF, String(shown));
    syncControls();
    window.dispatchEvent(new Event('chartvolumetoggle'));
  };
  select.onchange = () => {
    style = select.value === 'aftershock' ? 'aftershock' : 'bars';
    saveChartPref(STYLE_PREF, style);
    syncControls();
    draw();
  };
  smoothInput.oninput = () => {
    smoothing = Math.max(1, Math.min(40, Number(smoothInput.value) || 10));
    saveChartPref(SMOOTH_PREF, String(smoothing));
    syncControls();
    draw();
  };
  syncControls();

  const add = (tag, attrs, text, parent = root) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    if(parent===root&&(tag==='rect'||tag==='ellipse'||tag==='path'))n.setAttribute('clip-path','url(#fluidVolumeClip)');
    parent.append(n);
    return n;
  };

  // Aftershock results depend on the candles and the smoothing only, so pan and zoom reuse them.
  let cache = { volumes: null, smoothing: 0, result: null };
  function aftershockFor(volumes) {
    if (cache.volumes !== volumes || cache.smoothing !== smoothing) {
      cache = { volumes, smoothing, result: A.calculate(volumes, smoothing) };
    }
    return cache.result;
  }

  function gradient(defs, id, colors) {
    const grad = add('linearGradient', { id, x1: '0%', x2: '0%', y1: '100%', y2: '0%' }, undefined, defs);
    colors.forEach(([offset, color]) => add('stop', { offset, 'stop-color': color }, undefined, grad));
  }

  // Solana plasma towers: raw towers on their own scale, a dashed guide at 0.5, bright violet above it
  // and muted cyan at or below it, with an icy intensity curve on a separate 0 to 1 scale.
  function drawAftershock(list, g, W, H, sx, right, step) {
    const { raw, smooth, level } = aftershockFor(list);
    const towers = raw.slice(g.start, g.end), curve = smooth.slice(g.start, g.end), levels = level.slice(g.start, g.end);
    const compactPane = W < 520;
    const top = 17, base = H - 3, h = Math.max(1, base - top);
    const max = Math.max(A.THRESHOLD, ...towers.filter(v => v !== null));
    const x = i => (g.left??8) * sx + step * (i + 0.5);
    const y = (v, scale) => base - h * Math.min(1, v / scale);
    const defs = add('defs', {});
    gradient(defs, 'plasmaActive', [['0%', '#201444'], ['65%', '#8064f2'], ['100%', '#a68aff']]);
    gradient(defs, 'plasmaQuiet', [['0%', '#081d2b'], ['65%', '#21607b'], ['100%', '#52bdd8']]);
    add('line', { x1: 8 * sx, x2: right, y1: y(A.THRESHOLD, max), y2: y(A.THRESHOLD, max), stroke: '#536474', 'stroke-dasharray': '3 3' });
    towers.forEach((v, i) => {
      if (v === null) return;
      const yy = y(v, max), hh = Math.max(0, base - yy), w = Math.max(0.5, step * 0.52), cx = x(i), active = v > A.THRESHOLD;
      if (active && hh > 0) add('rect', { x: cx - w * 0.8, y: yy, width: w * 1.6, height: hh, rx: Math.min(3, w * 0.8), fill: '#a68aff', opacity: 0.16 });
      add('rect', { x: cx - w / 2, y: yy, width: w, height: hh, rx: Math.min(3, w / 2, hh / 2), fill: active ? 'url(#plasmaActive)' : 'url(#plasmaQuiet)', 'data-aftershock-raw': v.toFixed(6) });
      if (hh > 1) add('ellipse', { cx, cy: yy + Math.min(1, hh / 2), rx: w / 2, ry: Math.min(1.6, hh / 2), fill: active ? '#d9f5ff' : '#52bdd8', opacity: active ? 1 : 0.65 });
    });
    let path = '', prev = false;
    curve.forEach((v, i) => {
      if (v === null) { prev = false; return; }
      path += (prev ? ' L' : ' M') + x(i) + ' ' + y(v, 1);
      prev = true;
    });
    if (path) add('path', { d: path.trim(), fill: 'none', stroke: '#d9f5ff', 'stroke-width': 1.5 });
    if (!compactPane) add('text', { x: right + 4, y: top + 2, fill: '#c2e7f6', 'font-size': 10 }, max.toFixed(1));
    const label = 'Volume Aftershock · daily · CoinGecko';
    const heading = add('text', { x: 8 * sx, y: 12, fill: '#c2e7f6', 'font-size': 11 }, compactPane ? 'Volume Aftershock' : label);
    const last = towers.length ? towers[towers.length - 1] : null, lastLevel = levels.length ? levels[levels.length - 1] : null;
    let reading = 'Warming up or unavailable';
    if (last !== null) {
      reading = last.toFixed(2) + ' · ' + (last > A.THRESHOLD ? 'Active' : 'Quiet') + ' · intensity ' + lastLevel + '/15';
      const edge = compactPane ? W - 4 : right;
      const value = add('text', { x: edge, y: 12, fill: '#d9f5ff', 'font-size': 11, 'text-anchor': 'end' }, last.toFixed(2) + ' · ' + lastLevel + '/15');
      if (compactPane && heading.getComputedTextLength() + value.getComputedTextLength() + 20 > W) {
        heading.textContent = 'Aftershock';
        if (heading.getComputedTextLength() + value.getComputedTextLength() + 20 > W) value.textContent = lastLevel + '/15';
      }
    }
    if (compactPane && W < 120) heading.textContent = 'VA';
    add('title', {}, 'Volume Aftershock: each tower is how far daily volume rose above its 30 day average, fading over the next 12 days. Bright violet towers are above the dashed 0.5 line; cyan towers are quiet. The icy cyan line is the smoothed intensity, from 1 to 15. Data by CoinGecko.');
    root.setAttribute('aria-label', label + ', latest ' + reading);
  }

  function draw() {
    root.replaceChildren();
    const d = current, g = chartGeometry;
    daily = chartTf === '1d';
    syncControls();
    if (!shown || root.hasAttribute('hidden')) return;
    const W = root.clientWidth, H = root.clientHeight;
    if (!d || !g || W <= 0 || H <= 0) return;
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // The pane has the chart's width, so the chart's own x positions are reused after scaling.
    const sx = W / g.W, right = g.right * sx, step = g.step * sx;
    const clipDefs=add('defs',{}),clip=add('clipPath',{id:'fluidVolumeClip'},undefined,clipDefs);add('rect',{x:8*sx,y:0,width:right-8*sx,height:H},undefined,clip);
    const label = d.volumeKind === 'daily' ? 'Volume · daily · CoinGecko' : 'Volume · rolling 24h · CoinGecko';
    const list = Array.isArray(d.volumes) && d.volumes.length === d.candles.length ? d.volumes : null;
    add('line', { x1: 8 * sx, x2: right, y1: H - 0.5, y2: H - 0.5, stroke: '#344252' });
    if (!list) {
      add('text', { x: 8 * sx, y: 12, fill: '#c2e7f6', 'font-size': 10 }, 'Volume unavailable for this chart');
      root.setAttribute('aria-label', 'Trading volume unavailable');
      return;
    }
    if (daily && style === 'aftershock' && A) return drawAftershock(list, g, W, H, sx, right, step);
    const seen = list.slice(g.start, g.end);
    const max = Math.max(0, ...seen.filter(Number.isFinite));
    const top = 14, base = H - 1, h = Math.max(1, base - top);
    if (max > 0) {
      if (daily) {
        const defs=add('defs',{});
        // Three reusable paints: no per-bar gradients or extra SVG nodes.
        const paints = [
          ['liquidLow', '#092535', '#49badb', '#8ee4f4'],
          ['liquidMid', '#172747', '#7296ee', '#b6ceff'],
          ['liquidHigh', '#261547', '#a28aff', '#dfceff']
        ];
        for (const [id, baseColor, tipColor] of paints) {
          gradient(defs, id, [['0%', baseColor], ['100%', tipColor]]);
        }
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) return;
          const c = d.candles[g.start + i];
          const up = c[4] >= c[1];
          const ratio = v / max;
          const paint = paints[ratio > 2/3 ? 2 : ratio > 1/3 ? 1 : 0];
          const bar = Math.max(1, h * v / max);
          const x=(g.left??8)*sx+step*(i+.18),w=Math.max(.6,step*.64),y=base-bar;
          add('rect',{x,y,width:w,height:bar,rx:Math.min(3,w/2,bar/2),fill:'url(#'+paint[0]+')','data-liquid-volume':v,'data-direction':up?'up':'down'});
          if(bar>1)add('ellipse',{cx:x+w/2,cy:y+Math.min(1,bar/2),rx:w*.45,ry:Math.min(1.7,bar/2),fill:paint[3],opacity:up?1:0.6});
        });
      } else {
        let path = '', area = '', prev = false, first = null, last = null;
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) { prev = false; return; }
          const x = (g.left??8) * sx + step * (i + 0.5), y = base - h * v / max;
          path += (prev ? ' L' : ' M') + x + ' ' + y;
          area += (area ? ' L' : 'M') + x + ' ' + y;
          if (first === null) first = x;
          last = x;
          prev = true;
        });
        if (area) add('path', { d: area + ` L${last} ${base} L${first} ${base} Z`, fill: '#a68aff', 'fill-opacity': 0.12 });
        add('path', { d: path.trim(), fill: 'none', stroke: '#76d7f4', 'stroke-width': 1.4 });
      }
      add('text', { x: W - 3, 'text-anchor': 'end', y: top + 9, fill: '#c2e7f6', 'font-size': 10 }, compact(max));
    }
    add('text', { x: 8 * sx, y: 10, fill: '#c2e7f6', 'font-size': 10 }, W < 210 ? (daily ? 'Volume · daily' : 'Volume · rolling 24h') : label);
    const latest = [...seen].reverse().find(Number.isFinite);
    if (daily) add('title', {}, 'Volume: cyan is low, blue is medium, and violet is high relative to the visible maximum. Brighter caps indicate up days. Data by CoinGecko.');
    root.setAttribute('aria-label', label + (Number.isFinite(latest) ? ', latest ' + compact(latest) : ''));
  }

  window.chartVolume = { shown: () => shown, draw };
})();

;
/*
 * Discovery Radar V154 (discovery-radar.html, Slushy's design) runs in the radar card as a same
 * origin frame, so its styles stay exactly as designed. This file connects it to the page:
 * - the token picked in the radar opens in Chart Labs, and the chart's token is marked in the radar;
 * - after each radar scan, each token's Solana DEX activity (CoinGecko onchain) goes to its details;
 * - the frame fits the available viewport on mobile and desktop.
 * Messages are accepted only from the frame, on this origin.
 */
(() => {
  'use strict';
  const frame = el('radarFrame');
  let ready = false, frameSymbol=null, sentScan=null;
  // The embedded radar is viewport-bound on every device; the standalone page is unchanged.
  const send = (message) => { if (ready) frame.contentWindow?.postMessage(message, location.origin) };

  function onchainRows() {
    if (!radarData) return null;
    const rows = {};
    for (const t of [radarData.baseline, ...radarData.tokens]) if (t?.symbol && t.onchain) rows[t.symbol] = t.onchain;
    return rows;
  }
  function syncVisibility(){send({type:"mf:visibility",visible:document.body.dataset.view==="radarCard"&&!document.hidden})}
  function sync() {
    if(!ready)return;
    syncVisibility();
    if(sentScan===radarData&&sentScan!==null){syncSelection();return}
    sentScan=radarData;
    send({ type: 'mf:compact', enabled: true });
    const rows = onchainRows();
    if (rows) send({ type: 'mf:onchain', rows });
    if (radarData) { const states = {}; for (const t of [radarData.baseline, ...radarData.tokens]) if(t?.symbol) states[t.symbol] = t.compression ?? null; send({type:'mf:compression',states,asOfDay:radarData.asOfDay??null}); }
    syncSelection();
  }
  function onTap(e) {
    if (e.currentTarget !== frame.contentWindow) return;
    const a = assets.find(x => x[0] === e.detail);
    if (!a) return;
    // Claim the synchronous gesture before playback to avoid a duplicate postMessage on failure.
    e.preventDefault();
    frameSymbol = a[0];
    selectAsset(a);
  }
  function bind(){try{frame.contentWindow.addEventListener('mf:user-selection',onTap,true)}catch{}}
  function syncSelection(){if(ready&&frameSymbol!==active[0]){frameSymbol=active[0];send({type:'mf:selected',symbol:frameSymbol})}}

  // The page calls this after every radar scan; the old circular plot is replaced by the frame.
  drawDiscoveryPlot = sync;

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const m = event.data || {};
    if (m.type === 'mf:ready') { ready = true; bind(); sync() }
    // Never let content-height messages expand the embedded viewport.
    else if (m.type === 'mf:select') {
      const a = assets.find((x) => x[0] === m.symbol);
      if (a) {
        // A radar tap selects the asset in both views without unexpectedly leaving the radar.
        frameSymbol=a[0];selectAsset(a);
      }
    }
  });

  // Recover if the frame announced readiness before this script installed its listener.
  const handshake = () => frame.contentWindow?.postMessage({type:'mf:hello'}, location.origin);
  frame.addEventListener('load',()=>{ready=false;frameSymbol=null;sentScan=null;bind();handshake()});bind();
  handshake();
  new MutationObserver(syncVisibility).observe(document.body,{attributes:true,attributeFilter:["data-view"]});
  document.addEventListener("visibilitychange",syncVisibility);
  frame.style.removeProperty('height');
  new MutationObserver(syncSelection)
    .observe(el('symbol'), { childList: true, characterData: true, subtree: true });
})();

;
/* Reference-inspired controls wired to the existing Market Frequencies data/audio. */
(()=>{
  'use strict';
  const chartMessageNode=el('chartMessage'),player=el('dock');
  function syncTimeframe(){
    for(const button of document.querySelectorAll('[data-timeframe]'))
      button.setAttribute('aria-pressed',String(button.dataset.timeframe===chartTf));
  }
  for(const button of document.querySelectorAll('[data-timeframe]'))button.onclick=()=>{
    if(button.dataset.timeframe===chartTf)return;
    el('timeframe').value=button.dataset.timeframe;
    el('timeframe').onchange();syncTimeframe();
  };
  function chartMessage(state,detail=''){
    chartMessageNode.hidden=state==='ready';
    if(state==='ready')return;
    chartMessageNode.replaceChildren();
    const heading=document.createElement('strong'),message=document.createElement('p');
    heading.textContent=state==='loading'?'Loading '+active[0]+' / '+chartTf.toUpperCase():'Candle data unavailable';
    message.textContent=state==='loading'?'Getting candle history…':'Could not load candle data. Please retry or try another timeframe.';
    chartMessageNode.append(heading,message);
    if(state==='error'){
      const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=()=>loadChart(active);chartMessageNode.append(retry);
      if(chartTf!=='4h'){
        const other=document.createElement('button');other.type='button';other.textContent='Try 4H';
        other.onclick=()=>document.querySelector('[data-timeframe="4h"]').click();chartMessageNode.append(other);
      }
    }
    syncTimeframe();
  }
  function syncAsset(){
    const logo=el('chartAssetLogo'),url=active[0]==='JTO'?'/jto-logo.svg':markets.get(active[1])?.image;
    if(typeof url==='string'&&(url.startsWith('https://')||url==='/jto-logo.svg')){
      if(logo.getAttribute('src')!==url){logo.src=url;logo.onerror=()=>{logo.hidden=true};logo.onload=()=>{if(logo.getAttribute('src')===url)logo.hidden=false}}
      logo.hidden=false;
    }else{logo.hidden=true;logo.removeAttribute('src')}
    const recorded=el('source').value==='recorded'&&recordings[active[0]];
    el('radioSubtitle').textContent=active[0]+' Market Briefing · '+(recorded?'Recorded':'Snapshot');
    syncTimeframe();syncRadio();
  }
  function syncRadio(){
    const playing=!!mode&&!paused;
    player.classList.toggle('is-playing',playing&&!muted);
    el('dockPlay').querySelector('.playIcon').toggleAttribute('hidden',playing);
    el('dockPlay').querySelector('.pauseIcon').toggleAttribute('hidden',!playing);
    const label=playing?'Pause Slushy Radio':paused?'Resume Slushy Radio':'Play Slushy Radio';
    el('dockPlay').setAttribute('aria-label',label);el('dockPlay').title=label;
    el('dockMute').title=muted?'Unmute radio':'Mute radio';
    const navMute=document.querySelector('.navMute');if(navMute){navMute.textContent=muted?'Unmute':'Mute';navMute.setAttribute('aria-pressed',String(muted));navMute.setAttribute('aria-label',muted?'Unmute radio':'Mute radio');}
  }
  el('dockPlay').onclick=()=>{if(mode)el('pause').click();else listenRadio();syncRadio()};
  function moveBriefing(direction){
    const order=queue(),next=order[(order.indexOf(active)+direction+order.length)%order.length];
    tune(next,!!mode&&!paused);
    syncAsset();
  }
  el('dockPrev').onclick=()=>moveBriefing(-1);
  el('dockNext').onclick=()=>moveBriefing(1);
  new MutationObserver(syncAsset).observe(el('radioTitle'),{childList:true,characterData:true,subtree:true});

  const nav=document.querySelector('.prototypeNav');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const radar=el('radarCard'), chart=el('chartSection'), radio=el('radioDesk');
  const positions=new Map(),navLinks=new Map([...nav.querySelectorAll('a')].map(a=>[a.hash.slice(1),a]));
  const modules=new Map([['radarCard',radar],['chartSection',chart],['dock',radio]]);
  // Track real scroll changes outside the navigation handler; no forced layout on tap.
  for(const [id,node] of modules)node.addEventListener('scroll',()=>{if(page===id)positions.set(id,node.scrollTop)},{passive:true});
  let viewCommit=0;
  let page='radarCard', transition, navTicket=0;
  // A first tap on a hidden module waits only for its exact stylesheet, never for market data.
  function requestNavigate(id){
    const ticket=++navTicket;
    if(id==='radarCard'||window.mfPanelStylesReady?.()!==false){navigate(id);return}
    const link=navLinks.get(id);
    if(link)link.setAttribute('aria-busy','true');
    window.mfLoadPanelStyles().then(ok=>{
      if(link)link.removeAttribute('aria-busy');
      if(ticket!==navTicket)return;
      // If the network failed, leave the current complete Radar visible; the next tap retries.
      if(ok){if(link){link.removeAttribute('aria-label');link.removeAttribute('title')}navigate(id);}
      else {if(link){link.title='Could not load panel styling. Tap again to retry.';link.setAttribute('aria-label',link.textContent+' — tap to retry');const original=link.textContent;link.textContent='Retry '+original.replace(/^Retry /,'');setTimeout(()=>{if(link.textContent.startsWith('Retry '))link.textContent=original.replace(/^Retry /,'')},1800)}}
    });
  }
  document.body.dataset.view=page;player.hidden=true;
  function navigate(id){
    if(!['radarCard','chartSection','dock'].includes(id))return;
    if(id===page)return;
    const previous=page,commit=++viewCommit;
    transition?.cancel();
    // Stop an active replay immediately, including sound; ordinary switches are write-only.
    if(previous==='chartSection'&&id!=='chartSection'&&window.sonarChart?.playing)window.sonarChart.stop();
    page=id;document.body.dataset.view=id;
    player.hidden=id!=='dock';
    modules.get(previous).hidden=true;
    modules.get(id).hidden=false;
    navLinks.get(previous)?.removeAttribute('aria-current');
    navLinks.get(id)?.setAttribute('aria-current','location');
    // Let the selected tab and module visibility paint before any scroll/layout read or data work.
    // A newer switch invalidates pending work, so rapid taps never reopen an old module.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(commit!==viewCommit||page!==id)return;
      const target=modules.get(id),position=positions.get(id)||0;
      if(position||target.scrollTop)target.scrollTop=position;
      if(id==='chartSection'){
        if(chartDeferred)void loadChart(active);else chartWait?.();
        if(current)draw(current);
      }else if(id==='dock')void loadManifest();
    }));
  }
  for(const a of nav.querySelectorAll('a'))a.addEventListener('click',e=>{
    const id=a.hash.slice(1);if(!el(id))return;e.preventDefault();requestNavigate(id);
  });
  el('radarCard').addEventListener('click',e=>{if(e.target.closest('.radarRow'))requestNavigate('chartSection')});
  el('openRadar').onclick=()=>{requestNavigate('radarCard');if(!el('scan').disabled)el('scan').click()};
  chart.hidden=true;radio.hidden=true;player.hidden=true;
  const mute=nav.querySelector('.navMute');mute.onclick=()=>{el('dockMute').click();syncRadio()};
  nav.querySelector('a[href="#radarCard"]').setAttribute('aria-current','location');
  window.prototypeUI={syncAsset,syncRadio,chartMessage,navigate:requestNavigate};
  window.chartTools.setIndicators(window.matchMedia('(min-width:1100px)').matches,false,false);
  if(!seq&&!mode)tune(active);
  syncAsset();drawDiscoveryPlot();chartMessage(chartLoadState.state,chartLoadState.detail);
  // One initial scan populates the discovery card; audio starts only on a Play action.
  let scanned=false;
  el('scan').addEventListener('click',()=>{scanned=true},{capture:true});
  let scheduled=false;
  function afterRadar(){if(scheduled)return;scheduled=true;
    // Keep audio manifest on the same post-Radar path while optional work no longer competes with startup.
    void loadManifest();
    const idle=()=>{if(Date.now()<(window.mfRadarPriorityUntil||0)){setTimeout(queueIdle,180);return}if(document.hidden){setTimeout(queueIdle,500);return}void window.mfLoadPanelStyles();if(!scanned&&!el('scan').disabled){const ready=window.mfStartup.marks['history-response'];const started=window.mfStartup.marks['history-request-init'];if(started&&!ready&&performance.now()-started<12000){setTimeout(queueIdle,400);return}el('scan').click()}};
    const queueIdle=()=>{if('requestIdleCallback' in window)requestIdleCallback(idle,{timeout:1200});else idle()};
    requestAnimationFrame(()=>setTimeout(queueIdle,100));
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==el('radarFrame').contentWindow)return;
    if(e.data?.type==='mf:usable-paint')afterRadar();
    if(e.data?.type==='mf:data-dom')window.mfStartup.mark(e.data.saved?'radar-saved-data-dom':'radar-live-data-dom');
  });
  if(window.mfStartup.marks['radar-usable-paint'])afterRadar();
  // Data failure must not disable the independent Scan, Radio, or later modules.
  setTimeout(afterRadar,4000);
})();

;
if('ResizeObserver' in window){let resizeFrame=0,lastSize='';new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{const w=el('chart').clientWidth,h=el('chart').clientHeight,key=w+'x'+h;if(!w||!h){lastSize='';return}if(current&&key!==lastSize){lastSize=key;draw(current)}})}).observe(el('chart'));}
;
(()=>{const stage=el('chartRatioStage'),surface=el('chartTouch');let pending=0;const toggle=el('toggleOverview'),prefKey='hackathonOverviewOptInV1';let shown=readChartPref(prefKey,'false')==='true';const aspectButton=el('chartAspectToggle');let fixedRatio=readChartPref('fixedChartRatioV24','false')==='true';/* Auto by default; reset previous fixed-ratio preference once. */aspectButton.setAttribute('aria-pressed',String(fixedRatio));aspectButton.onclick=()=>{endGesture();fixedRatio=!fixedRatio;saveChartPref('fixedChartRatioV24',String(fixedRatio));aspectButton.setAttribute('aria-pressed',String(fixedRatio));schedule()};function syncOverview(){document.body.classList.toggle('overview-disabled',!shown);toggle.checked=shown;schedule()}toggle.onchange=()=>{endGesture();window.microHistory?.cancelNavigation?.();window.dispatchEvent(new Event('overviewvisibilitychange'));shown=toggle.checked;saveChartPref(prefKey,String(shown));syncOverview()};function size(){if(document.body.dataset.view!=='chartSection')return;const w=stage.clientWidth,h=stage.clientHeight;if(w<=0||h<=0)return;const group=el('chartFitGroup'),map=el('microHistory'),overview=el('microHistoryMap'),vol=el('chartVolume'),immersive=document.body.classList.contains('chart-immersive'),a=16/9,gap=5;const showVolume = window.chartVolume?.shown() ?? false;
const showOverview = shown && !immersive;
const stackOverview = showVolume || !!window.sonarChart?.enabled;
const side = showOverview && !stackOverview && w > h * 1.7 && w >= 520;
const compactBelow = showOverview && stackOverview && w > h * 1.7;
const labelH = side ? 14 : compactBelow ? 12 : 26;
const below = showOverview && !side;
const overviewH = below ? (compactBelow ? Math.min(64, Math.max(32, Math.round(h * .18))) : Math.min(100, Math.round(h * .20))) : 0;
const volH = showVolume ? Math.min(96, Math.round(h * .25)) : 0;
const ow = side ? Math.round((w-gap)*.25) : below ? w : 0;
const maxW = Math.max(1,side?w-gap-ow:w);
const maxH = Math.max(1,h-(showVolume?volH+gap:0)-(below?overviewH+gap:0));
const width = fixedRatio ? Math.min(maxW,maxH*16/9) : maxW;
const height = fixedRatio ? width*9/16 : Math.min(maxH,width*2/3);
group.dataset.mapplacement=side?'side':'below';
group.dataset.compactOverview=String(compactBelow);
group.style.display='grid';
group.style.width=(side?width+gap+ow:width)+'px';stage.closest('.chartCanvas')?.style.setProperty('--chart-group-w',width+'px');
group.style.height=(side?Math.max(height+(showVolume?volH+gap:0),fixedRatio?Math.min(h,height+(showVolume?volH+gap:0)):h):height+(showVolume?volH+gap:0)+(below?overviewH+gap:0))+'px';
group.style.gridTemplateColumns=side?width+'px '+ow+'px':width+'px';
group.style.gridTemplateRows=[height+'px',...(showVolume?[volH+'px']:[]),...(below?[overviewH+'px']:[])].join(' ');
group.style.alignItems='stretch';
surface.style.width=width+'px';surface.style.height=height+'px';surface.style.gridColumn='1';surface.style.gridRow='1';
vol.toggleAttribute('hidden',!showVolume);vol.style.width=width+'px';vol.style.height=volH+'px';vol.style.gridColumn='1';vol.style.gridRow='2';
map.style.width=(below?width:ow)+'px';map.style.height=(side?height+(showVolume?volH+gap:0):overviewH)+'px';map.style.gridColumn=side?'2':'1';map.style.gridRow=side?'1 / -1':String(showVolume?3:2);
overview.style.height=Math.max(0,(side?height+(showVolume?volH+gap:0):overviewH)-labelH-2)+'px';
if(showOverview)window.microHistory?.render?.();window.chartVolume?.draw()}function schedule(){cancelAnimationFrame(pending);pending=requestAnimationFrame(size)}if('ResizeObserver' in window)new ResizeObserver(schedule).observe(stage);new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['data-view','class']});window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.addEventListener('chartvolumetoggle',schedule);window.addEventListener('sonarvisibilitychange',schedule);syncOverview()})();
;
(()=>{const enter=el('immersiveChart'),exit=el('exitImmersive');function immersive(on){endGesture();document.body.classList.toggle('chart-immersive',on);enter.setAttribute('aria-pressed',String(on));exit.hidden=!on;if(on)window.chartTools?.setIndicators(false);requestAnimationFrame(()=>{if(current)draw(current)})}enter.onclick=()=>immersive(true);exit.onclick=()=>immersive(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('chart-immersive'))immersive(false)});new MutationObserver(()=>{if(document.body.dataset.view!=='chartSection'&&document.body.classList.contains('chart-immersive'))immersive(false)}).observe(document.body,{attributes:true,attributeFilter:['data-view']})})();
;
(()=>{const turbo=el('turboNav');function speed(){turbo.setAttribute('aria-pressed',String(navTurbo));turbo.textContent=navTurbo?'⚡ Turbo':'⚡ Normal'}turbo.onclick=()=>{endGesture();navTurbo=!navTurbo;saveChartPref('turboDefault',String(navTurbo));speed()};speed()})();
;
(()=>{const map=el('microHistoryMap'),label=el('microHistoryLabel');let drag=null,geometry=null,baseData=null,baseSize='',windowGroup=null,mapPinch=null,sonarGroup=null,drawingGroup=null,sonarKey='';const mapPointers=new Map();const date=t=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'2-digit'});
function render(){const g=chartGeometry,all=Number.isInteger(window.sonarChart?.replayEnd)?current?.candles.slice(0,g?.end):current?.candles;if(!all?.length||!g){map.replaceChildren();baseData=null;windowGroup=null;sonarGroup=null;drawingGroup=null;sonarKey='';geometry=null;label.textContent='History unavailable';map.setAttribute('aria-disabled','true');return}const W=map.clientWidth,H=map.clientHeight;if(W<10||H<10)return;const p=7,right=Math.max(p+1,W-(W>210?50:34)),span=right-p,top=10,bottom=Math.max(top+1,H-20),n=all.length,lo=Math.min(...all.map(c=>c[3])),hi=Math.max(...all.map(c=>c[2])),pad=(hi-lo||hi*.01)*.07,x=i=>p+span*i/n,y=v=>bottom-(bottom-top)*(v-lo+pad)/Math.max(hi-lo+2*pad,1e-12),step=span/n,add=(tag,attrs,text,parent=map)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);if(text!==undefined)node.textContent=text;parent.append(node);return node};
geometry={p,right,span,W,H,top,bottom,y,x,step,priceAt:py=>lo-pad+(bottom-py)*(hi-lo+2*pad)/(bottom-top)};map.setAttribute('viewBox','0 0 '+W+' '+H);map.setAttribute('preserveAspectRatio','xMidYMid meet');map.setAttribute('aria-disabled','false');map.setAttribute('aria-valuenow',String(Math.round(100*g.end/n)));map.setAttribute('aria-valuetext',date(all[g.start][0])+' to '+date(all[g.end-1][0]));
if(baseData!==all||baseSize!==W+'x'+H||!windowGroup){map.replaceChildren();baseData=all;baseSize=W+'x'+H;sonarKey='';for(let i=0;i<3;i++){const v=lo+(hi-lo)*i/2;add('line',{x1:p,x2:right,y1:y(v),y2:y(v),stroke:'#20331c','stroke-dasharray':'3 4'});add('text',{x:right+3,y:y(v)+3,fill:'#96ba8e','font-size':W>210?10:8},axisPrice(v,(hi-lo)/2))}
const defs=add('defs',{}),clip=add('clipPath',{id:'overviewPlotClip'},undefined,defs);add('rect',{x:p,y:top,width:span,height:bottom-top},undefined,clip);sonarGroup=add('g',{'clip-path':'url(#overviewPlotClip)','pointer-events':'none'});for(let i=0;i<n;i++){const c=all[i],xx=x(i+.5),color=c[4]>=c[1]?'#00e5ff':'#ff36c7',edge=c[4]>=c[1]?'#2456dc':'#c61048';add('line',{x1:xx,x2:xx,y1:y(c[2]),y2:y(c[3]),stroke:color,'stroke-width':Math.min(1,step*.7)});add('rect',{x:xx-step*.33,y:Math.min(y(c[1]),y(c[4])),width:step*.66,height:Math.max(1,Math.abs(y(c[1])-y(c[4]))),fill:color,stroke:edge,'stroke-width':Math.min(1,step*.17)})}
add('text',{x:p,y:H-4,fill:'#96ba8e','font-size':W>210?9:7},date(all[0][0]));add('text',{x:right,y:H-4,fill:'#96ba8e','font-size':W>210?9:7,'text-anchor':'end'},date(all[n-1][0]));drawingGroup=add('g',{'clip-path':'url(#overviewPlotClip)','pointer-events':'none'});windowGroup=add('g',{'pointer-events':'none'});add('rect',{y:3,height:H-18,fill:'#80ff00','fill-opacity':.065,stroke:'#80ff00','stroke-width':1,rx:2},undefined,windowGroup);for(let i=0;i<2;i++)add('line',{y1:H-17,y2:H-4,stroke:'#80ff00','stroke-width':3,'stroke-linecap':'round'},undefined,windowGroup)}
const sonarEnd=window.sonarChart?.playing?g.end:n,nextSonarKey=window.sonarChart?.enabled?'on:'+sonarEnd:'off';if(sonarGroup&&sonarKey!==nextSonarKey){sonarGroup.replaceChildren();sonarKey=nextSonarKey;if(window.sonarChart?.enabled)window.sonarChart.paint(all,sonarEnd,sonarEnd,step,y,(tag,attrs)=>add(tag,attrs,undefined,sonarGroup),p)}renderDrawings();const [box,left,rightEdge]=windowGroup.children;box.setAttribute('x',x(g.start));box.setAttribute('width',Math.max(1,x(g.end)-x(g.start)));for(const [node,i] of [[left,g.start],[rightEdge,g.end]]){node.setAttribute('x1',x(i));node.setAttribute('x2',x(i))}label.textContent='Overview · '+(g.end-g.start)+'/'+n;label.title=(g.end-g.start)+' visible candles of '+n+' loaded';label.setAttribute('aria-label',label.title)}
function renderDrawings(){if(!drawingGroup||!geometry||!current?.candles)return;drawingGroup.replaceChildren();const state=window.chartTools?.drawingState();if(!state)return;const all=current.candles,g=geometry,coords=p=>{const i=all.findIndex(c=>c[0]===p.time);return i<0?null:{x:g.x(i+.5),y:g.y(p.price)}};const add=(tag,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);drawingGroup.append(n)};function line(a,b,preview=false){const p=coords(a),q=coords(b);if(!p||!q)return;add('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#bc8cff','stroke-width':1.5,'stroke-dasharray':preview?'4 3':'none'});for(const c of [p,q])add('circle',{cx:c.x,cy:c.y,r:2,fill:'#00e5ff'})}for(const [a,b] of state.lines)line(a,b);if(state.measurement){const [a,b]=state.measurement,p=coords(a),q=coords(b),color=b.price>=a.price?'#00e5ff':'#ff36c7';if(p&&q)add('rect',{x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),width:Math.max(1,Math.abs(p.x-q.x)),height:Math.max(1,Math.abs(p.y-q.y)),fill:color,'fill-opacity':.12,stroke:color,'stroke-dasharray':'4 3'})}if(state.anchor){if(state.cursor)line(state.anchor,state.cursor,true);else{const p=coords(state.anchor);if(p)add('circle',{cx:p.x,cy:p.y,r:2,fill:'#00e5ff'})}}}
function overviewDrawingPoint(e){if(!geometry||!current)return null;const m=map.getScreenCTM();if(!m)return null;const p=map.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse()),g=geometry;if(q.x<g.p||q.x>g.right||q.y<g.top||q.y>g.bottom)return null;const i=clampNav(Math.floor((q.x-g.p)/g.step),0,current.candles.length-1);return {time:current.candles[i][0],price:g.priceAt(q.y)}}
function indexAt(e){const r=map.getBoundingClientRect(),q=geometry;return clampNav((e.clientX-r.left-q.p)/q.span,0,1)*current.candles.length}
function apply(start,end){if(window.sonarChart?.playing)window.sonarChart.stop();const n=current.candles.length,min=Math.min(8,n);start=clampNav(Math.round(start),0,n-min);end=clampNav(Math.round(end),start+min,n);manualView=true;viewCount=end-start;viewOffset=n-end;draw(current,!!drag||!!mapPinch)}
function jump(e){const n=current.candles.length,count=Math.min(n,viewCount),start=clampNav(indexAt(e)-count/2,0,n-count);apply(start,start+count)}
function mapPinchMetrics(){const [a,b]=[...mapPointers.values()];return {distance:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2}}
function startMapPinch(){endGesture();drag=null;const p=mapPinchMetrics(),g=chartGeometry,n=current.candles.length,count=g.end-g.start,anchor=indexAt({clientX:p.x}),fraction=clampNav((anchor-g.start)/count,0,1);mapPinch={distance:p.distance,x:p.x,count,anchor:clampNav(anchor,g.start,g.end),fraction,data:current};manualView=true}
function updateMapPinch(){if(!mapPinch||mapPointers.size!==2||current!==mapPinch.data)return;const p=mapPinchMetrics(),n=current.candles.length,count=clampNav(Math.round(mapPinch.count*mapPinch.distance/p.distance),Math.min(8,n),n),shift=(p.x-mapPinch.x)*n/Math.max(1,geometry.span),start=clampNav(Math.round(mapPinch.anchor-count*mapPinch.fraction+shift),0,n-count);if(count!==viewCount||n-start-count!==viewOffset)apply(start,start+count)}
map.addEventListener('pointerdown',e=>{if(!current?.candles?.length||!chartGeometry||!geometry||e.button!==0||mapPointers.size>=2||mapPinch)return;if(window.chartTools?.overviewPoint(overviewDrawingPoint(e),true)){e.preventDefault();return}e.preventDefault();mapPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});map.setPointerCapture(e.pointerId);if(mapPointers.size===2){startMapPinch();return}endGesture();const n=current.candles.length,g=chartGeometry,i=indexAt(e),r=map.getBoundingClientRect(),tol=10*n/geometry.span;let mode=navigationMode==='joystick'?'joystick':'direct';if(e.clientY-r.top>=geometry.H-20){if(Math.abs(i-g.start)<=tol&&Math.abs(i-g.start)<=Math.abs(i-g.end))mode='left';else if(Math.abs(i-g.end)<=tol)mode='right'}drag={id:e.pointerId,mode,start:g.start,end:g.end,anchor:i,x:e.clientX,y:e.clientY,moved:false,data:current};if(mode==='joystick'){beginSingle(e);gesture.overview=true}});
map.addEventListener('pointermove',e=>{if(!mapPointers.has(e.pointerId)){window.chartTools?.overviewPoint(overviewDrawingPoint(e),false);return}mapPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(mapPinch){updateMapPinch();return}if(drag?.id!==e.pointerId||!current||drag.data!==current)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>8)drag.moved=true;if(drag.mode==='joystick'){if(gesture?.id===e.pointerId){gesture.dx=dx;gesture.dy=dy;if(drag.moved)gesture.moved=true}return}const n=current.candles.length,min=Math.min(8,n),delta=indexAt(e)-drag.anchor;if(drag.mode==='direct'){if(drag.moved){const count=drag.end-drag.start,start=clampNav(drag.start+delta,0,n-count);apply(start,start+count)}return}if(drag.mode==='left')apply(clampNav(drag.start+delta,0,drag.end-min),drag.end);else apply(drag.start,clampNav(drag.end+delta,drag.start+min,n))});
for(const event of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(event,e=>{if(!mapPointers.has(e.pointerId))return;mapPointers.delete(e.pointerId);if(mapPinch){if(!mapPointers.size){const data=mapPinch.data;mapPinch=null;drag=null;if(current===data)draw(current)}return}if(drag?.id!==e.pointerId)return;const d=drag;drag=null;const tap=event==='pointerup'&&['joystick','direct'].includes(d.mode)&&!d.moved&&current===d.data&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<=8;endGesture();if(tap&&geometry)jump(e);else if(d.mode!=='joystick'&&current===d.data)draw(current)});
window.addEventListener('blur',()=>{mapPointers.clear();mapPinch=null;drag=null});
map.addEventListener('keydown',e=>{if(!current||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();const n=current.candles.length;if(e.key==='ArrowUp'||e.key==='ArrowDown'){const center=n-viewOffset-viewCount/2,count=clampNav(Math.round(viewCount*(e.key==='ArrowUp'?.8:1.25)),Math.min(8,n),n),start=clampNav(center-count/2,0,n-count);apply(start,start+count)}else jumpHistory(e.key==='Home'?n-viewCount:e.key==='End'?0:viewOffset+(e.key==='ArrowLeft'?1:-1)*Math.max(1,Math.round(viewCount*.15)))});
window.microHistory={render,renderDrawings,cancelNavigation(){drag=null;mapPinch=null;mapPointers.clear()}};if('ResizeObserver' in window)new ResizeObserver(render).observe(map);render()})();
;
(()=>{const select=el('navigationMode'),joy=el('chartCrosshair'),pinchTool=el('chartPinch'),tilt=el('chartTilt'),status=el('chartToolStatus'),originalJoy=joy.onclick;
const N=window.ChartNavigation,defaultMode=()=>window.matchMedia('(pointer:coarse)').matches?'touch':'desktop';
let activeTilt=false,pending=false,token=0,raf=0,timeout=0,base=null,raw=null,velocity=null,lastSensor=0,lastFrame=0,screenAngle=0,rotationUntil=0,previousMode=defaultMode();
const qa89TiltProfile=Object.freeze({dead:2,full:21,curve:1.7,pan:.25,zoom:.38,attack:.025,release:.06});
function qa89TiltRate(degrees,axis){const p=qa89TiltProfile;return Number.isFinite(degrees)?Math.sign(degrees)*p[axis]*Math.pow(Math.max(0,Math.min(1,(Math.abs(degrees)-p.dead)/(p.full-p.dead))),p.curve):0}
function qa89TiltMotion(previous,target,dt,reduced,axis){const p=qa89TiltProfile;if(![previous,target,dt].every(Number.isFinite)||dt<=0)return {velocity:0,rate:0};dt=Math.min(dt,.05);const cap=p[axis];previous=Math.max(-cap,Math.min(cap,previous));target=Math.max(-cap,Math.min(cap,target));if(reduced)return {velocity:target,rate:target};if(previous*target<0)previous=0;if(target===0&&Math.abs(previous)<N.TILT_CUTOFF)return {velocity:0,rate:0};const tau=Math.abs(target)<Math.abs(previous)?p.release:p.attack,k=-Math.expm1(-dt/tau);let velocity=previous+(target-previous)*k;const rate=target+(previous-target)*k*tau/dt;if(target===0&&Math.abs(velocity)<N.TILT_CUTOFF)velocity=0;return {velocity,rate}}
el('qa89Recenter').addEventListener('click',()=>{resetSample();el('navPreferences').open=false;if(activeTilt){stats.state='waiting';say('Hold your phone comfortably to recalibrate…')}});
const stats={version:'QA89',profile:'Independent Zoom',panCap:.25,zoomCap:.38,curve:1.7,permission:'not-requested',state:'off',samples:0,frames:0,calibrations:0,staleStops:0,deadzoneDeg:2,fullTiltDeg:21,speedCap:.38,attackMs:25,glideDecayMs:60,glideFrames:0};
window.mfTiltReport=()=>({...stats,active:activeTilt,mode:navigationMode,screenAngle,velocityX:velocity?.x??0,velocityY:velocity?.y??0});
const angle=()=>((screen.orientation?.angle??window.orientation??0)+360)%360;
const inChart=()=>document.body.dataset.view==='chartSection'&&!document.hidden;
function sync(){document.body.dataset.navigation=navigationMode;select.value=navigationMode;const pan=window.chartTools?.mode()==='pan';joy.setAttribute('aria-pressed',String(pan&&navigationMode==='joystick'));tilt.setAttribute('aria-pressed',String(pan&&navigationMode==='tilt'));pinchTool.setAttribute('aria-pressed',String(pan&&['touch','desktop'].includes(navigationMode)));el('chartHint').textContent=navigationHint();if(pan)status.textContent=navigationHint()}
function say(msg){status.textContent=msg;el('chartHint').textContent=msg}
function resetSample(){base=raw=velocity=null;lastFrame=lastSensor=0;cancelAnimationFrame(raf);raf=0}
function rotationChanged(){
 if(!activeTilt)return;
 const a=angle();if(a===screenAngle)return;
 screenAngle=a;resetSample();rotationUntil=performance.now()+250;stats.state='rotating';say('Hold your phone comfortably to recalibrate…');
}
screen.orientation?.addEventListener?.('change',rotationChanged);
window.addEventListener('orientationchange',rotationChanged);
window.addEventListener('resize',rotationChanged);
function detach(){++token;activeTilt=pending=false;clearTimeout(timeout);window.removeEventListener('deviceorientation',sample);resetSample()}
function stop(message){if(!activeTilt&&!pending&&navigationMode!=='tilt')return;detach();stats.state='off';navigationMode=previousMode;endGesture();sync();if(message)say(message)}
function choose(mode){if(mode==='tilt'){start();return}detach();stats.state='off';endGesture();navigationMode=mode;saveChartPref('navigationMode',mode);originalJoy();sync()}
function eligible(){return activeTilt&&inChart()&&navigationMode==='tilt'&&!!current?.candles?.length&&window.chartTools?.mode()==='pan'&&!window.sonarChart?.playing&&!gesture&&!pinch&&!fingers.size&&!document.querySelector('dialog[open],#navPreferences[open],#chartToolsPanel:not([hidden])')}
function sample(e){
 if(!activeTilt)return;
 if(!eligible()){resetSample();return}
 const a=angle();if(a!==screenAngle)rotationChanged();
 if(performance.now()<rotationUntil)return;
 const v=N.tiltAngles(e.beta,e.gamma,a);
 if(!v){resetSample();return}
 const now=performance.now();stats.samples++;
 if(!base||a!==screenAngle||now-lastSensor>400){base=v;screenAngle=a;velocity={x:0,y:0};stats.calibrations++;stats.state='calibrated';clearTimeout(timeout);say(navigationHint());}
 lastSensor=now;raw={x:N.tiltDelta(v.roll,base.roll),y:N.tiltDelta(base.pitch,v.pitch)};
 // Avoid a jump if the device is turned over or orientation becomes ambiguous.
 if(Math.abs(raw.x)>80||Math.abs(raw.y)>80){resetSample();return}
 if(!raf&&(qa89TiltRate(raw.x,'pan')||qa89TiltRate(raw.y,'zoom')||velocity?.x||velocity?.y)){lastFrame=now;raf=requestAnimationFrame(step)}
}
function step(t){raf=0;if(angle()!==screenAngle){rotationChanged();return}if(!eligible()||!raw||!base){resetSample();return}
 if(t-lastSensor>400){stats.staleStops++;resetSample();stats.state='waiting';return}
 const dt=Math.max(0,Math.min(.05,(t-lastFrame)/1000));lastFrame=t;
 const tx=qa89TiltRate(raw.x,'pan')*(reversePan?-1:1),ty=qa89TiltRate(raw.y,'zoom')*(reverseZoom?-1:1);
 if(!dt){if(tx||ty||velocity?.x||velocity?.y)raf=requestAnimationFrame(step);return}
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const mx=qa89TiltMotion(velocity.x,tx,dt,reduced,'pan'),my=qa89TiltMotion(velocity.y,ty,dt,reduced,'zoom');
 velocity={x:mx.velocity,y:my.velocity};
 const vx=mx.rate,vy=my.rate;
 if(!tx&&!ty&&(vx||vy))stats.glideFrames++;
 if(vx||vy){stopGlide();const w=N.tiltWindow(viewOffset,viewCount,current.candles.length,vx,vy,dt,navTurbo);if(w&&(w.count!==viewCount||w.offset!==viewOffset)){manualView=true;viewCount=w.count;viewOffset=w.offset;draw(current,true);stats.frames++}}
 if(tx||ty||velocity.x||velocity.y)raf=requestAnimationFrame(step);
}
async function start(){
 if(activeTilt||pending){stop('Steer stopped.');return}
 if(!inChart())return;
 const E=window.DeviceOrientationEvent;if(!E){stats.permission='unsupported';say('Steer unavailable on this device. Use Joystick or Pinch.');select.value=navigationMode;return}
 previousMode=navigationMode;pending=true;const own=++token;stats.state='requesting';
 try{if(typeof E.requestPermission==='function'){const p=await E.requestPermission();if(own!==token)return;stats.permission=p;if(p!=='granted'){stop('Motion permission denied. Use Joystick or Pinch.');return}}else stats.permission='not-required'}catch{if(own===token){stats.permission='error';stop('Motion permission unavailable. Use Joystick or Pinch.')}return}
 if(own!==token||!inChart()){detach();return}
 pending=false;endGesture();navigationMode='tilt';originalJoy();activeTilt=true;screenAngle=angle();rotationUntil=0;stats.state='waiting';sync();say('Hold your phone comfortably to calibrate…');
 window.addEventListener('deviceorientation',sample,{passive:true});
 timeout=setTimeout(()=>{if(activeTilt&&!base){stats.permission='no-samples';stop('No motion data received. Check browser motion permission or use Joystick.')}},2500);
}
joy.onclick=()=>choose('joystick');pinchTool.onclick=()=>choose(defaultMode());tilt.onclick=()=>start();select.onchange=()=>choose(select.value);
window.addEventListener('pagehide',()=>stop());window.addEventListener('blur',()=>stop());document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
new MutationObserver(()=>{if(!inChart())stop()}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeTilt&&window.chartTools?.mode()==='pan')stop('Steer stopped.')});
sync()})();
;
(()=>{const stage=el('chartSection'),main=el('chartTouch'),overview=el('microHistoryMap'),points=new Map();
let cross=null,ending=false;
const capture={capture:true,passive:false};
const interactive='button,input,select,textarea,label,a,summary,[contenteditable],#chartToolsPanel,#navPreferences';
function activeChart(){return document.body.dataset.view==='chartSection'&&!stage.hidden&&!!current?.candles?.length&&window.chartTools?.mode()==='pan'}
function distance(){const [a,b]=[...points.values()];return Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))}
function block(e){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
function finish(){if(ending)return;ending=true;const d=cross?.data;cross=null;points.clear();if(d){endGesture();window.microHistory?.cancelNavigation?.();if(current===d)draw(current)}ending=false}
document.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch'||!activeChart()||navigationMode==='joystick'||!stage.contains(e.target)||e.target.closest?.(interactive))return;
 if(cross){block(e);return}
 if(points.size>=2)return;
 points.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(points.size!==2)return;
 endGesture();window.microHistory?.cancelNavigation?.();
 const n=current.candles.length,count=Math.min(n,viewCount);
 cross={data:current,distance:distance(),count,center:n-viewOffset-count/2};manualView=true;
 try{stage.setPointerCapture(e.pointerId)}catch{}
 block(e)
},capture);
document.addEventListener('pointermove',e=>{
 if(!points.has(e.pointerId))return;
 const p=points.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
 if(!cross)return;
 block(e);
 if(points.size!==2||current!==cross.data||!activeChart())return;
 const n=current.candles.length,count=clampNav(Math.round(cross.count*cross.distance/distance()),Math.min(8,n),n),offset=window.ChartNavigation.offsetFor(n-cross.center-count/2,count,n);
 if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;draw(current,true)}
},capture);
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
 if(!points.has(e.pointerId))return;
 points.delete(e.pointerId);
 if(!cross)return;
 block(e);if(!points.size)finish()
},capture);
for(const type of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(type,e=>{if(activeChart()&&navigationMode!=='joystick'&&!e.target.closest?.(interactive)&&e.cancelable)e.preventDefault()},{passive:false});
window.addEventListener('blur',finish);window.addEventListener('overviewvisibilitychange',finish);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finish()});
new MutationObserver(()=>{if(!activeChart())finish()}).observe(document.body,{attributes:true,attributeFilter:['data-view','data-navigation']});
})();
;
(()=>{const dlg=el('radarInfoDialog'),contents=el('radarInfoContents'),selected=document.querySelector('.selected'),extra=el('radarExtra'),compact=window.matchMedia('(max-width:900px), (orientation:landscape) and (max-height:650px)');function sync(){const useDialog=compact.matches||document.body.dataset.view==='radarCard';if(useDialog){if(selected.parentElement!==contents)contents.append(selected,extra)}else{if(dlg.open)dlg.close();if(selected.parentElement===contents){document.querySelector('.dashboardGrid').prepend(selected);el('radarCard').insertBefore(extra,dlg)}}}const frame=el('radarFrame'),metrics=el('radarInfoMetrics'),title=el('radarInfoTitle'),status=el('radarInfoStatus'),motion=el('radarInfoMotion');const post=type=>frame.contentWindow?.postMessage({type},location.origin);window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==frame.contentWindow)return;const m=e.data;if(!dlg.open||m?.type!=='mf:info'||!Array.isArray(m.tiles)||!['24H','7D','30D'].includes(m.period)||!assets.some(a=>a[0]===m.symbol))return;title.textContent=m.symbol+' · '+m.period+' market details';status.textContent=typeof m.status==='string'?m.status.slice(0,300):'';metrics.replaceChildren();for(const t of m.tiles.slice(0,10)){if(!t||typeof t.label!=='string'||typeof t.value!=='string')continue;const box=document.createElement('div'),label=document.createElement('small'),value=document.createElement('b');box.className='radarInfoTile';label.textContent=t.label.slice(0,100);value.textContent=t.value.slice(0,100);if(['cyan','pink'].includes(t.tone))value.className=t.tone;box.append(label,value);if(typeof t.note==='string'&&t.note){const note=document.createElement('small');note.textContent=t.note.slice(0,250);box.append(note)}metrics.append(box)}motion.textContent=m.paused?'Resume motion':'Pause motion'});el('radarInfoButton').onclick=()=>{if(!dlg.open)dlg.showModal();post('mf:request-info')};el('closeRadarInfo').onclick=()=>dlg.close();dlg.addEventListener("close",()=>post("mf:close-info"));el('radarInfoRefresh').onclick=()=>post('mf:refresh-info');motion.onclick=()=>post('mf:toggle-motion');compact.addEventListener?.('change',sync);new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-view']});sync()})();
;

(()=>{const panel=document.getElementById('navPreferences'),summary=panel.querySelector('summary'),closeButton=document.getElementById('closeNavPreferences'),mode=document.getElementById('navigationMode');
const dismiss=(restoreFocus=false)=>{if(!panel.open)return;panel.open=false;if(restoreFocus)summary.focus({preventScroll:true})};
closeButton.addEventListener('click',()=>dismiss(true));
document.addEventListener('pointerdown',e=>{if(panel.open&&!panel.contains(e.target))dismiss()},true);
mode.addEventListener('change',()=>dismiss());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open){dismiss(true);e.preventDefault();e.stopImmediatePropagation()}},true);
new MutationObserver(()=>{if(document.body.dataset.view!=='chartSection'||document.body.classList.contains('chart-immersive'))dismiss()}).observe(document.body,{attributes:true,attributeFilter:['data-view','class']});
})();

;
/* Optional chart sonification and event navigation. No network or stored secrets. */
(function(root){
'use strict';
function indexAt(g,fraction){if(!g||!Number.isFinite(fraction)||fraction<0||fraction>=1)return null;const i=Math.floor((g.origin??g.start)+(g.count??(g.axisEnd-g.start))*fraction);return i>=g.start&&i<g.end?i:null;}
function events(bars,aftershock){return bars.flatMap((b,i)=>{const kinds=[];if(b.release)kinds.push('breakout');if(b.compressed&&!bars[i-1]?.compressed)kinds.push('compression');if(aftershock?.raw[i]>.5&&!(aftershock.raw[i-1]>.5))kinds.push('volume shock');return kinds.length?[{index:i,kinds}]:[];});}
function nextEvent(list,index,direction){return direction<0?[...list].reverse().find(e=>e.index<index):list.find(e=>e.index>index);}
function cues(b,a){if(!b)return [];const out=[];if(b.release){const up=b.close>=b.open;out.push({f:up?440:440,t:0,d:.10,w:'sine',g:.065},{f:up?660:294,t:.10,d:.13,w:'sine',g:.055});}else if(b.compressed){out.push({f:180,t:0,d:.045,w:'triangle',g:.085});}else if(b.frozen){out.push({f:330,t:0,d:.055,w:'sine',g:.045},{f:b.close>=b.frozen.price?495:220,t:.075,d:.07,w:'sine',g:.035});}else{out.push({f:b.close>=b.open?380:250,t:0,d:.065,w:'sine',g:.035});}if(Number.isFinite(a)&&a>.5)out.push({f:75,t:0,d:.13,w:'sine',g:Math.min(.065,.025+a*.012)});return out;}
const api={indexAt,events,nextEvent,cues};if(typeof module==='object'&&module.exports)module.exports=api;else root.ChartScrub=api;
})(typeof window==='undefined'?globalThis:window);

;
/* Opt-in experimental audio scrub: a fixed midpoint playhead during pan. */
(()=>{'use strict';const S=window.ChartScrub,box=el('audioScrubToggle'),touch=el('chartTouch'),chart=el('chart'),status=el('scrubStatus'),prev=el('scrubPrev'),next=el('scrubNext');let ctx=null,pointer=null,last=-1,lastData=null,lastAt=-Infinity,cache=null,notes=new Set(),eventIndex=null;
function data(){if(!current?.candles?.length)return null;if(cache?.d!==current){const d=current;cache={d,bars:window.SonarV14.calculate(d.candles),after:d.volumeKind==='daily'&&Array.isArray(d.volumes)&&d.volumes.length===d.candles.length?window.VolumeAftershock.calculate(d.volumes):null};cache.events=S.events(cache.bars,cache.after);eventIndex=null;}return cache;}
function silence(){for(const n of notes){try{n.stop()}catch{}}notes.clear();}
function stop(){pointer=null;silence();last=-1;lastData=null;chart.querySelector('[data-scrub-playhead]')?.remove();}
function soundAllowed(){return !(mode&&!paused)&&box.checked&&!muted&&!el('sonarMute').checked&&!document.hidden&&!el('chartSection').hidden&&document.body.dataset.view==='chartSection'&&!window.sonarChart?.playing;}
function play(list){if(ctx?.state!=='running')return false;silence();const t=ctx.currentTime+.008;for(const c of list){const o=ctx.createOscillator(),g=ctx.createGain();o.type=c.w;o.frequency.value=c.f;const at=t+c.t;g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(c.g,at+.008);g.gain.exponentialRampToValueAtTime(.0001,at+c.d);o.connect(g);g.connect(ctx.destination);notes.add(o);o.onended=()=>{notes.delete(o);o.disconnect();g.disconnect()};o.start(at);o.stop(at+c.d+.005);}return true;}
function draw(){if(pointer===null||!soundAllowed()||!chartGeometry){if(pointer!==null)stop();return;}const d=data(),g=chartGeometry;if(!d)return;const x=8+(g.right-8)*.5;chart.querySelector('[data-scrub-playhead]')?.remove();const line=document.createElementNS('http://www.w3.org/2000/svg','line');for(const [k,v] of Object.entries({x1:x,x2:x,y1:g.top,y2:g.bottom,stroke:'#aaff50','stroke-width':1,'stroke-dasharray':'4 3','pointer-events':'none','data-scrub-playhead':''}))line.setAttribute(k,v);chart.append(line);const i=S.indexAt(g,.5);if(i===null){silence();last=-1;return;}if(last===i&&lastData===d.d)return;const now=performance.now();if(now-lastAt<120)return;if(play(S.cues(d.bars[i],d.after?.raw[i]))){lastAt=now;last=i;lastData=d.d;}}
box.addEventListener('change',()=>{if(!box.checked)stop();status.textContent=box.checked?'Audio scrub on · pan under center line':'Audio scrub off';});
touch.addEventListener('pointerdown',e=>{if(pointer!==null){stop();return;}if(!soundAllowed()||window.chartTools?.mode()!=='pan'||e.button!==0||!current)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;ctx=ctx||new C();ctx.resume().catch(()=>{});pointer=e.pointerId;lastAt=-Infinity;draw()}catch{stop();status.textContent='Sound unavailable';}});
for(const type of ['pointerup','pointercancel','lostpointercapture'])touch.addEventListener(type,e=>{if(e.pointerId===pointer)stop()});window.addEventListener('blur',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});for(const id of ['assetSelect','timeframe','sonarMute'])el(id)?.addEventListener('change',stop);new MutationObserver(()=>{if(document.body.dataset.view!=='chartSection')stop()}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
function jump(dir){const d=data(),g=chartGeometry;if(!d||!g)return;const anchor=eventIndex??(S.indexAt(g,.5)??g.end-1);const hit=S.nextEvent(d.events,anchor,dir);if(!hit){status.textContent='No further loaded event in this direction';return;}stop();endGesture();eventIndex=hit.index;manualView=true;viewOffset=window.ChartNavigation.offsetFor(d.bars.length-hit.index-1-Math.floor(viewCount/2),viewCount,d.bars.length);window.chartTools?.setIndicators(false);window.chartScrubUI.jumping=true;try{window.drawScrubChart(d.d)}finally{window.chartScrubUI.jumping=false;}status.textContent=hit.kinds.join(' + ')+' · '+new Date(d.bars[hit.index].date).toLocaleDateString();el('chartHint').textContent=status.textContent;}
prev.onclick=()=>jump(-1);next.onclick=()=>jump(1);window.chartScrubUI={draw,stop,jumping:false,resetEvent(){if(!this.jumping)eventIndex=null}};
})();

;
// QA79: one shared button feedback engine. No initialization until a user action.
(()=>{const params=new URLSearchParams(location.hash.slice(1)),query=new URLSearchParams(location.search);
const opt=k=>params.get(k)??query.get(k);
const click=opt("click")??"crisp",sound=click==="soft"||click==="mechanical"||click==="steel"||click==="crisp",requestedHaptics=opt("haptic"),haptic=requestedHaptics==="off"?"tap":requestedHaptics??"tap",pulse=haptic==="tap"?15:haptic==="rumble"?360:haptic==="steady"?260:haptic==="snap"?105:haptic==="strong"?100:haptic==="1"?16:0;
const pattern=haptic==="snap"?[40,24,65]:pulse;
let hapticsEnabled=requestedHaptics!=="off";try{if(localStorage.getItem("slushy.haptics.enabled")==="0")hapticsEnabled=false}catch{}
const stats={version:"QA89",hapticsEnabled,hapticMode:haptic,pattern,hardwareAmplitude:false,click:sound?click:"off",pulseMs:pulse,activations:0,soundsStarted:0,soundsSuppressed:0,radioSuppressed:0,vibrationRequests:0,vibrationAccepted:0,bySection:{radar:0,chart:0,radio:0,nav:0,other:0}};
let ctx=null,buffer=null,source=null,ticket=0;
function qa52MakeClick(ctx,mechanical){
      // Original short synthesized keycap sound, zero network assets, smooth envelope.
      const enhanced=mechanical==="steel"||mechanical==="crisp",steel=mechanical==="steel";
      const duration=enhanced?(steel?.026:.018):mechanical?.014:.024,rate=ctx.sampleRate,n=Math.ceil(duration*rate);
      const buffer=ctx.createBuffer(1,n,rate),data=buffer.getChannelData(0);
      let seed=12583,last=0;
      for(let i=0;i<n;i++){const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;
        const high=noise-last;last=noise;
        if(enhanced){
          // Two dry mechanical contacts, with speaker-friendly midrange and a brief metallic ring.
          // No low-frequency thud, no compressors or audio assets; bounded peak at synthesis time.
          const transient=(u,decay)=>u<0?0:Math.min(1,u/.00028)*Math.exp(-u/decay);
          const second=t-(steel?.0061:.0044),a=transient(t,steel?.00265:.00165),
            b=(steel?.63:.40)*transient(second,steel?.0017:.00105);
          const tail=Math.min(1,(duration-t)/.0015);
          const primary=.26*high+.44*Math.sin(2*Math.PI*1920*t)+.29*Math.sin(2*Math.PI*3380*t)+.15*Math.sin(2*Math.PI*5100*t);
          const rebound=.19*high+.45*Math.sin(2*Math.PI*2600*Math.max(0,second))+.31*Math.sin(2*Math.PI*4100*Math.max(0,second));
          const raw=(steel?.64:.56)*tail*(a*primary+b*rebound);
          data[i]=Math.max(-.72,Math.min(.72,raw));
        }else if(mechanical){
          // Dry key-switch snap: two short high-frequency contact transients, no bass body.
          const transient=(u,decay)=>u<0?0:Math.min(1,u/.00022)*Math.exp(-u/decay);
          const snap=transient(t,.00145)+.34*transient(t-.0044,.00085);
          const end=Math.min(1,(duration-t)/.001);
          data[i]=.205*snap*end*(.30*high+.42*Math.sin(2*Math.PI*2850*t)+.25*Math.sin(2*Math.PI*4650*t));
        }else{
          const env=Math.min(1,t/.0012)*Math.exp(-t/.0045)*Math.min(1,(duration-t)/.003);
          data[i]=env*.12*(.30*high+.38*Math.sin(2*Math.PI*1050*t)+.22*Math.sin(2*Math.PI*2300*t));
        }
      }return buffer;
    }

const muted=()=>document.hidden||document.querySelector(".navMute")?.getAttribute("aria-pressed")==="true";
// Playback mode covers buffered, recorded and device speech, even while another tab is visible.
const radioActive=()=>{try{return Boolean(mode&&!paused)}catch{return Boolean(document.querySelector("#dock.is-playing"))}};
function silenceClick(){++ticket;try{source?.stop()}catch{}}
function feedback(touch,section="other",radioStart=false){
 stats.activations++;stats.bySection[section]=(stats.bySection[section]||0)+1;
 if(touch&&hapticsEnabled&&pulse&&!document.hidden&&typeof navigator.vibrate==="function"){try{stats.vibrationRequests++;if(navigator.vibrate(pattern))stats.vibrationAccepted++}catch{}}
 if(!sound)return;if(muted()||radioStart||radioActive()){stats.soundsSuppressed++;if(radioStart||radioActive())stats.radioSuppressed++;silenceClick();return}
 try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 ctx ||= new C({latencyHint:"interactive"});buffer ||= qa52MakeClick(ctx,click==="steel"||click==="crisp"?click:click==="mechanical");
 const own=++ticket,requested=performance.now();
 const play=()=>{if(own!==ticket||performance.now()-requested>80||muted()||radioActive()||ctx.state!=="running")return;
  try{source?.stop()}catch{}const node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;
  gain.gain.value=1;
  node.connect(gain);gain.connect(ctx.destination);source=node;
  node.onended=()=>{node.disconnect();gain.disconnect();if(source===node)source=null};node.start();stats.soundsStarted++;
 };
 if(ctx.state==="running")play();else ctx.resume().then(play).catch(()=>{});
 }catch{}
}
window.mfButtonFeedback=feedback;
// QA89: chart-surface contact is silent. Button feedback and joystick vibration remain unchanged.
// One master browser vibration toggle (on by default, so the joystick and Steer haptics are noticed).
// Web button taps use a very short 15 ms pulse; ?haptic=rumble etc. still selects the older profiles.
window.mfHapticsEnabled=()=>hapticsEnabled;
window.mfSetHapticsEnabled=on=>{hapticsEnabled=!!on;stats.hapticsEnabled=hapticsEnabled;try{localStorage.setItem("slushy.haptics.enabled",hapticsEnabled?"1":"0")}catch{}if(!hapticsEnabled){try{navigator.vibrate?.(0)}catch{}}};
{const toggle=document.getElementById("hapticsToggle");if(toggle){if(typeof navigator.vibrate!=="function")toggle.closest("label").hidden=true;toggle.checked=hapticsEnabled;toggle.addEventListener("change",()=>window.mfSetHapticsEnabled(toggle.checked))}}
window.mfSilenceButtonClick=silenceClick;
window.mfButtonFeedbackReport=()=>({...stats,bySection:{...stats.bySection},audioContextState:ctx?.state??"not-created"});
// Match Radar timeframe controls: suppress callouts/selection/drag, never intercept activation.
const qa62Controls='button,summary,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],.prototypeNav a';
const qa62IsControl=e=>Boolean(e.target?.closest?.(qa62Controls));
const qa62SetInput=kind=>{if(document.documentElement.dataset.mfInput!==kind)document.documentElement.dataset.mfInput=kind};
document.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")qa62SetInput("touch");else if(e.pointerType==="mouse"||e.pointerType==="pen")qa62SetInput("pointer")},true);
document.addEventListener("keydown",e=>{if(e.key==="Tab"||e.key==="Enter"||e.key===" "||e.key.startsWith("Arrow"))qa62SetInput("keyboard")},true);
for(const event of ["contextmenu","selectstart","dragstart"])document.addEventListener(event,e=>{
 if(qa62IsControl(e)&&(event!=="contextmenu"||document.documentElement.dataset.mfInput!=="keyboard"))e.preventDefault();
},true);
document.addEventListener("click",e=>{
 if(!e.isTrusted)return;const b=e.target?.closest?.(qa62Controls+",a");
 if(!b||b.hasAttribute?.("data-mf-manual-haptic")||b.disabled||b.getAttribute("aria-disabled")==="true"||b.closest("[hidden],[inert]")||b.getAttribute("role")==="slider")return;
 if(b.tagName==="A"&&!b.closest(".prototypeNav"))return;
 const section=b.closest(".prototypeNav")?"nav":b.closest("#chartSection,#chartToolsPanel")?"chart":b.closest("#radioDesk,#dock")?"radio":b.closest("#radarCard")?"radar":"other";
 const radioStart=Boolean(b.closest("#hifiStations")||b.matches("#hifiPlay,#hifiPrev,#hifiNext,#dockPlay,#dockPrev,#dockNext,#standoutPlay,#listen,#pause,#dockPause"));
 feedback(e.pointerType==="touch"||e.sourceCapabilities?.firesTouchEvents===true,section,radioStart);
},true);
})();

/* Desktop keyboard navigation (Slushy, 14 Dec 2026). In Desktop navigation mode, entering Chart Labs
   puts keyboard focus on the chart, so the arrow keys work at once without clicking the chart first.
   A mouse click on a chart button (timeframe, 16:9, reset) hands focus back to the chart; keyboard
   users keep their own focus, and text fields, selects and open menus are never taken over. */
(()=>{
  const chart=document.getElementById('chartTouch');
  if(!chart)return;
  const typing='input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="slider"]';
  function focusChart(){
    if(document.body.dataset.navigation!=='desktop'||document.body.dataset.view!=='chartSection')return;
    if(document.body.classList.contains('chart-immersive')&&!chart.offsetParent)return;
    if(document.querySelector('dialog[open]'))return;
    const active=document.activeElement;
    if(active&&active!==document.body&&active.matches(typing))return;
    if(active&&active.closest&&active.closest('#chartToolsPanel:not([hidden]),#navPreferences[open]'))return;
    chart.focus({preventScroll:true});
  }
  let view=document.body.dataset.view;
  new MutationObserver(()=>{
    const next=document.body.dataset.view;
    if(next===view)return;
    view=next;
    if(next==='chartSection')requestAnimationFrame(focusChart);
  }).observe(document.body,{attributes:true,attributeFilter:['data-view']});
  document.addEventListener('click',e=>{
    if(e.detail===0)return;
    const button=e.target.closest&&e.target.closest('button');
    if(!button||!button.closest('#chartSection'))return;
    if(button.closest('#chartToolsPanel,#navPreferences,#sonarPanel,dialog')||button.hasAttribute('aria-controls'))return;
    requestAnimationFrame(focusChart);
  });
  if(view==='chartSection')requestAnimationFrame(focusChart);
})();

;

(()=>{const root=el('hifi'),desk=el('radioDesk'),select=el('radioAssetSelect'),slider=el('hifiVolume'),dial=el('hifiDial');if(!root||!desk||!select)return;
const buttons=new Map();for(const a of assets){const b=document.createElement('button');b.type='button';b.textContent=a[0];b.setAttribute('aria-label','Tune into '+a[2]);b.onclick=()=>{if(select.value!==a[1]){select.value=a[1];select.dispatchEvent(new Event('change',{bubbles:true}));sync()}};el('hifiStations').append(b);buttons.set(a[1],b)}
let volume=88;try{const v=localStorage.getItem('slushy.radio.volume');if(v!==null&&Number.isFinite(Number(v)))volume=Math.max(0,Math.min(100,Number(v)))}catch{}
function setVolume(v){volume=Math.max(0,Math.min(100,Math.round(v)));slider.value=volume;dial.setAttribute('aria-valuenow',volume);el('hifiPointer').style.transform='rotate('+(-135+2.7*volume)+'deg)';radio.setVolume(volume/100);try{localStorage.setItem('slushy.radio.volume',String(volume))}catch{}}
slider.oninput=()=>setVolume(Number(slider.value));let drag=null;dial.onpointerdown=e=>{if(e.button!==0)return;drag={id:e.pointerId,y:e.clientY,x:e.clientX,v:volume};dial.setPointerCapture(e.pointerId)};dial.onpointermove=e=>{if(drag?.id===e.pointerId)setVolume(drag.v+(drag.y-e.clientY+e.clientX-drag.x)*.65)};dial.onpointerup=dial.onpointercancel=()=>{drag=null};dial.onlostpointercapture=()=>{drag=null};dial.onkeydown=e=>{const v={ArrowUp:volume+5,ArrowRight:volume+5,ArrowDown:volume-5,ArrowLeft:volume-5,Home:0,End:100}[e.key];if(v!==undefined){e.preventDefault();setVolume(v)}};
el('hifiPlay').onclick=()=>el('dockPlay').click();el('hifiPrev').onclick=()=>el('dockPrev').click();el('hifiNext').onclick=()=>el('dockNext').click();el('hifiMute').onclick=()=>{el('dockMute').click();sync()};el('hifiSeek').oninput=()=>{if(mode==='recorded')radio.seek(Number(el('hifiSeek').value))};
const txt=(n,v)=>{if(n.textContent!==v)n.textContent=v},attr=(n,k,v)=>{if(n.getAttribute(k)!==v)n.setAttribute(k,v)};
function sync(){const a=active;for(const [id,b] of buttons)attr(b,'aria-pressed',String(id===a[1]));txt(el('hifiName'),a[2]);txt(el('hifiSymbol'),a[0]);txt(el('hifiFallback'),a[0]);const img=el('hifiLogo'),url=logoFor(a[1]);if(typeof url==='string'&&(url.startsWith('https://')||url.startsWith('/'))){if(img.getAttribute('src')!==url){img.hidden=true;el('hifiFallback').hidden=false;img.onload=()=>{img.hidden=false;el('hifiFallback').hidden=true};img.onerror=()=>{img.hidden=true;el('hifiFallback').hidden=false};img.src=url}}else{img.removeAttribute('src');img.hidden=true;el('hifiFallback').hidden=false}const p=!!mode&&!paused;attr(el('hifiPlay'),'aria-label',p?'Pause':'Play');attr(el('hifiMute'),'aria-pressed',String(muted));attr(el('hifiMute'),'aria-label',muted?'Unmute':'Mute');txt(el('hifiMute'),muted?'◖×':'◖))');const seek=el('hifiSeek');if(seek.disabled!==el('progress').disabled)seek.disabled=el('progress').disabled;if(document.activeElement!==seek&&seek.value!==el('progress').value)seek.value=el('progress').value;const status=el('playing').textContent;txt(el('hifiTime'),mode==='recorded'&&!seek.disabled?el('elapsed').textContent:status==='Slushy Radio · recorded briefing'?'Playing':status);}
const ns='http://www.w3.org/2000/svg';function meter(id){const svg=el(id),make=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);return n};for(let i=0;i<=24;i++){const a=(-58+i*116/24)*Math.PI/180,r=i%4===0?65:70;make('line',{x1:90+Math.sin(a)*r,y1:87-Math.cos(a)*r,x2:90+Math.sin(a)*77,y2:87-Math.cos(a)*77,stroke:'currentColor','stroke-width':i%4===0?1.5:.8})}make('path',{d:'M25 46 Q90 -4 155 46',stroke:'currentColor',fill:'none',opacity:'.5'});return make('line',{x1:90,y1:87,x2:90,y2:11,stroke:'#fff','stroke-width':2,transform:'rotate(-58 90 87)'})}
let needles=null;let smooth=0,raf=0,last=0;function frame(t){if(document.hidden||document.body.dataset.view!=='dock'){raf=0;return}if(t-last>32){last=t;const wave=radio.readSignal();let rms=0,peak=0;if(wave){for(const v of wave){const x=(v-128)/128;rms+=x*x;peak=Math.max(peak,Math.abs(x))}rms=Math.sqrt(rms/wave.length)}smooth=.72*smooth+.28*Math.min(1,rms*4);needles[0].setAttribute('transform','rotate('+(-58+116*smooth)+' 90 87)');needles[1].setAttribute('transform','rotate('+(-58+116*Math.min(1,peak*1.5))+' 90 87)');el('hifiWavePath').setAttribute('d',wave?Array.from(wave,(v,i)=>(i?'L':'M')+(i*240/(wave.length-1)).toFixed(1)+' '+(12-(v-128)/128*11).toFixed(1)).join(' '):'M0 12H240');sync()}raf=requestAnimationFrame(frame)}
function visibility(){if(!document.hidden&&document.body.dataset.view==='dock'&&!raf){needles ||= [meter('hifiMeterA'),meter('hifiMeterB')];raf=requestAnimationFrame(frame);}else if(document.hidden||document.body.dataset.view!=='dock'){cancelAnimationFrame(raf);raf=0}}
window.mfRadioSync=sync;new MutationObserver(visibility).observe(document.body,{attributes:true,attributeFilter:['data-view']});document.addEventListener('visibilitychange',visibility);setVolume(volume);sync();root.hidden=false;select.closest('label').hidden=true;desk.classList.add('hifiActive');visibility();
})();

;

(()=>{function startPlasma(){(()=>{const root=document.getElementById('hifi');if(!root)return;
const ranges=['hifiSeek','hifiVolume'].map(id=>{const input=el(id),wrap=document.createElement('div'),canvas=document.createElement('canvas');wrap.className='plasmaRange';canvas.setAttribute('aria-hidden','true');input.before(wrap);wrap.append(canvas,input);return {input,canvas}});
const meters=[...root.querySelectorAll('.hifiMeter')].map((host,i)=>{const canvas=document.createElement('canvas');canvas.className='meterPlasma';canvas.setAttribute('aria-hidden','true');host.prepend(canvas);return {canvas,violet:i===1}});
const reduced=matchMedia('(prefers-reduced-motion: reduce)');let raf=0,last=0;
function setup(c){const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return null;const native=Math.max(1,devicePixelRatio||1),d=Math.min(native,Math.max(1,Math.sqrt(360000/(w*h))));if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}const ctx=c.getContext('2d');if(!ctx)return null;ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h}}
const filamentTables=new Map();
function filamentTable(n){
  if(filamentTables.has(n))return filamentTables.get(n);
  const layers=[];
  for(let j=0;j<4;j++){
    const a=new Float64Array((n+1)*7);
    for(let i=0;i<=n;i++){const u=i/n,k=i*7;a[k]=Math.sin(Math.PI*u)**.45;
      const p=u*17+j*1.9,q=u*43-j*2.2,r=u*97+j;
      a[k+1]=Math.sin(p);a[k+2]=Math.cos(p);a[k+3]=Math.sin(q);a[k+4]=Math.cos(q);a[k+5]=Math.sin(r);a[k+6]=Math.cos(r);}
    layers.push(a);
  }
  if(filamentTables.size>=32)filamentTables.delete(filamentTables.keys().next().value);
  filamentTables.set(n,layers);return layers;
}
function filament(ctx,x0,x1,y,amp,time,violet=false){
  if(x1<=x0)return;const hue=violet?'#9a6bff':'#49e9ff',core=violet?'#e9ddff':'#dff8ff';
  ctx.save();ctx.globalCompositeOperation='lighter';const n=Math.max(2,Math.ceil((x1-x0)/4)),layers=filamentTable(n);
  const s1=Math.sin(time*1.6),c1=Math.cos(time*1.6),s2=Math.sin(-time*2.1),c2=Math.cos(-time*2.1),s3=Math.sin(time*3),c3=Math.cos(time*3);
  for(let j=0;j<4;j++){const a=layers[j];ctx.beginPath();for(let i=0;i<=n;i++){const k=i*7,x=x0+(x1-x0)*i/n;
    const dy=a[k]*amp*(.52*(a[k+1]*c1+a[k+2]*s1)+.27*(a[k+3]*c2+a[k+4]*s2)+.13*(a[k+5]*c3+a[k+6]*s3));
    if(i===0)ctx.moveTo(x,y+dy);else ctx.lineTo(x,y+dy);}
    ctx.strokeStyle=j===0?core:hue;ctx.globalAlpha=j===0?1:.48;ctx.lineWidth=j===0?1.8:1.35;ctx.shadowColor=hue;ctx.shadowBlur=j===0?8:12;ctx.stroke();
  }ctx.restore();
}
function draw(t){if(document.hidden||document.body.dataset.view!=='dock'){raf=0;return}const interval=reduced.matches?40:1000/60;if(!last||t-last>=interval-.75){last=t;const time=reduced.matches?0:t/1000;for(const {input,canvas} of ranges){const z=setup(canvas);if(!z)continue;const {ctx,w,h}=z,y=h/2,x0=8,x1=w-8,f=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min)),end=x0+(x1-x0)*Math.max(0,Math.min(1,f));ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x1,y);ctx.strokeStyle='#353b39';ctx.lineWidth=4;ctx.stroke();if(!input.disabled){ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(end,y);ctx.strokeStyle='#49e9ff';ctx.lineWidth=4;ctx.stroke();filament(ctx,x0,end,y,6,time)}}for(const {canvas,violet} of meters){const z=setup(canvas);if(!z)continue;const {ctx,w,h}=z;filament(ctx,2,w-2,h*.75,Math.min(12,h*.3),time*.7,violet)}}raf=requestAnimationFrame(draw)}
function visible(){if(!document.hidden&&document.body.dataset.view==='dock'&&!raf)raf=requestAnimationFrame(draw);else if(document.hidden||document.body.dataset.view!=='dock'){cancelAnimationFrame(raf);raf=0;last=0}}
new MutationObserver(visible).observe(document.body,{attributes:true,attributeFilter:['data-view']});document.addEventListener('visibilitychange',visible);visible();
})(); }
if(document.body.dataset.view==='dock')startPlasma();
else{const observer=new MutationObserver(()=>{if(document.body.dataset.view==='dock'){observer.disconnect();startPlasma()}});observer.observe(document.body,{attributes:true,attributeFilter:['data-view']})}
})();

;

(()=>{if(new URLSearchParams(location.search).get("perf")!=="1"&&new URLSearchParams(location.hash.slice(1)).get("perf")!=="1")return;
const out=document.createElement("div");out.style.cssText="position:fixed;top:44px;right:2px;z-index:99999;pointer-events:none;background:#08111e;color:#a7f3c5;font:10px system-ui;padding:4px;max-width:85vw;border:1px solid #326";document.body.append(out);
function update(){const n=performance.getEntriesByType("navigation")[0],p=performance.getEntriesByType("paint").find(x=>x.name==="first-contentful-paint"),m=window.mfStartup?.marks||{},ms=x=>Number.isFinite(x)?Math.round(x)+" ms":"…";
const start=m["market-request-init"],response=m["market-response"];
out.textContent="TTFB "+ms(n?.responseStart>0?n.responseStart:NaN)+" | Head "+ms(start)+" | FCP "+ms(p?.startTime)+" | Market "+ms(response)+" (+"+ms(response-start)+") | Radar "+ms(m["radar-usable-paint"])+" | HTML "+ms(n?.responseEnd)+" | pre-request "+ms(n?.requestStart>0?n.requestStart:NaN)+" | request wait "+ms(n?.requestStart>0&&n?.responseStart>=n.requestStart?n.responseStart-n.requestStart:NaN)+(window.mfAudioTiming?" | "+window.mfAudioTiming.station+" play "+ms(window.mfAudioTiming.ms)+" ("+(window.mfAudioTiming.cached?"cache":"network")+", ready "+window.mfAudioTiming.ready+", retries "+window.mfAudioTiming.retries+")":"")+(window.mfAudioCache?" | Audio cache "+window.mfAudioCache.count+"/10":"");
out.title="DNS "+ms(n?.domainLookupEnd-n?.domainLookupStart)+" | connect "+ms(n?.connectEnd-n?.connectStart)+" | request "+ms(n?.requestStart)+" | Frame loaded "+ms(m["radar-frame-load"])+" | Hidden panel styles "+ms(m["panel-styles-ready"])+" | Radar painted "+ms(m["radar-painted"]);}
const copy=document.createElement("button");copy.type="button";copy.textContent="Copy QA89 diagnostics";copy.style.cssText="display:block;margin-top:2px;pointer-events:auto;font:inherit;min-height:30px;padding:4px 8px;color:#a7f3c5;background:#08111e;border:1px solid #326";
copy.addEventListener("click",async()=>{
 const n=performance.getEntriesByType("navigation")[0];const hapticsEnabled=window.mfHapticsEnabled?.()??true;
const stats={version:"QA89",press:{parent:window.mfQa86PressReport?.(),radar:document.getElementById("radarFrame")?.contentWindow?.mfQa86PressReport?.()},hapticsEnabled,timestamp:new Date().toISOString(),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},navigation:n?Object.fromEntries(["type","domainLookupStart","domainLookupEnd","connectStart","connectEnd","secureConnectionStart","requestStart","responseStart","responseEnd","domInteractive","domContentLoadedEventEnd","loadEventEnd","transferSize","encodedBodySize","decodedBodySize"].map(k=>[k,n[k]])):null,marks:{...window.mfStartup?.marks},audio:window.mfAudioTiming?{ms:window.mfAudioTiming.ms,cached:window.mfAudioTiming.cached,ready:window.mfAudioTiming.ready,retries:window.mfAudioTiming.retries}:null};
 try{stats.radar=document.getElementById("radarFrame").contentWindow.mfQa58Report?.()}catch{}
 stats.feedback=window.mfButtonFeedbackReport?.();stats.joystickHaptics=window.mfJoystickHapticsReport?.();stats.tilt=window.mfTiltReport?.();const json=JSON.stringify(stats,null,2);
 try{await navigator.clipboard.writeText(json);copy.textContent="Copied QA89 diagnostics"}catch{const blob=new Blob([json],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="QA89-diagnostics.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);copy.textContent="Saved diagnostics"}
});
out.after(copy);copy.style.cssText+=";position:fixed;bottom:2px;right:2px;z-index:99999";
window.addEventListener("mf:audio-latency",update);update();let count=0;const t=setInterval(()=>{update();if(++count===12)clearInterval(t)},1000);
})();

// Laser Eye preview bridge: intentionally shares the existing keyboard window math;
// never changes the user's navigation preference or synthesizes pointer input.
let laserSteeredData=null;
window.mfLaserEyeChart=Object.freeze({
  ready(){return document.body.dataset.view==='chartSection'&&!document.hidden&&!!current?.candles?.length&&!!chartGeometry&&window.chartTools?.mode()==='pan'&&!window.sonarChart?.playing&&navigationMode!=='tilt'&&!gesture&&!pinch&&!fingers.size&&!document.querySelector('dialog[open],#navPreferences[open],#chartToolsPanel:not([hidden])')},
  steer(x,y,dt){
    if(!this.ready()||![x,y,dt].every(Number.isFinite)||dt<=0||dt>.085||Math.abs(x)>1||Math.abs(y)>1)return false;
    if(!x&&!y){this.finish();return false}
    if(laserSteeredData!==current){endGesture();window.microHistory?.cancelNavigation?.();laserSteeredData=current}
    const n=current.candles.length,center=n-viewOffset-viewCount/2,count=clampNav(viewCount*Math.exp(-y*dt*1.0),Math.min(8,n),n);
    const nextCenter=center+x*dt*Math.max(4,count*.85);
    // AI gaze only: bound blank space to one quarter of the viewport.
    const w=window.ChartNavigation.fluidWindow(Math.max(-count*.25,n-nextCenter-count/2),count,n);
    if(Math.abs(w.count-viewCount)<1e-6&&Math.abs(w.offset-viewOffset)<1e-6)return false;
    viewCount=w.count;viewOffset=w.offset;manualView=true;draw(current,true);return true;
  },
  // Face joystick uses the same continuous center/zoom geometry as the touch
  // joystick; profiles limit maximum speed independently of touch preferences.
  faceSteer(x,y,dt,profile='sensitive'){
    if(!this.ready()||![x,y,dt].every(Number.isFinite)||dt<=0||dt>.05||Math.abs(x)>1||Math.abs(y)>1)return false;
    if(!x&&!y){this.finish();return false}
    if(laserSteeredData!==current){endGesture();window.microHistory?.cancelNavigation?.();laserSteeredData=current}
    const rates={gentle:[1.5,.25,1.8],normal:[2.7,.55,2.9],sensitive:[4.8,1,4.8],turbo:[8,2.5,9]};
    const [pan,history,zoom]=rates[profile]||rates.sensitive;
    const n=current.candles.length,center=n-viewOffset-viewCount/2,count=clampNav(viewCount*Math.exp(-y*dt*zoom),Math.min(8,n),n);
    const nextCenter=center+x*dt*Math.max(count*pan,n*history);
    const w=window.ChartNavigation.fluidWindow(Math.max(-count*.25,n-nextCenter-count/2),count,n);
    if(Math.abs(w.count-viewCount)<1e-6&&Math.abs(w.offset-viewOffset)<1e-6)return false;
    viewCount=w.count;viewOffset=w.offset;manualView=true;draw(current,true);return true;
  },
  finish(){const d=laserSteeredData;laserSteeredData=null;if(d&&d===current&&document.body.dataset.view==='chartSection'&&!document.hidden)draw(d)},
  command(direction){
    if(!this.ready())return false;
    const key={left:'ArrowLeft',right:'ArrowRight',in:'ArrowUp',out:'ArrowDown'}[direction];
    if(!key)return false;
    const w=window.ChartNavigation.keyWindow(key,viewOffset,viewCount,current.candles.length,true);
    if(!w)return false;
    endGesture();window.microHistory?.cancelNavigation?.();
    const changed=w.count!==viewCount||w.offset!==viewOffset;
    if(changed){manualView=true;viewCount=w.count;viewOffset=w.offset;draw(current)}
    return changed;
  }
});
