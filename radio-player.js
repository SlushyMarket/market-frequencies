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
