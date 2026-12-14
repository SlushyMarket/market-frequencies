import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setTimeout as wait } from 'node:timers/promises';

const code = readFileSync(new URL('../radio-player.js', import.meta.url), 'utf8');
const orca = '/briefings/orca.mp3', sol = '/briefings/sol.mp3';

function setup(t) {
  const all = [], pending = [], failures = [], ended = [], requests = [];
  class Media extends EventTarget {
    constructor() {
      super();
      this.volume = 1;
      this.paused = true;
      this.readyState = 0;
      this.currentTime = 0;
      this.duration = 20;
      this.parentNode = {append() {}};
      all.push(this);
    }
    getAttribute(k) { return this[k]; }
    removeAttribute(k) { delete this[k]; }
    set src(value) { this.url = value; this.load(); }
    get src() { return this.url; }
    load() {
      requests.push(this.src);
      this.readyState = this.currentTime = 0;
      this.error = null;
      this.ended = false;
    }
    pause() { this.paused = true; }
    play() {
      this.paused = false;
      return new Promise((resolve, reject) => pending.push({media:this, resolve, reject}));
    }
    emit(type) { this.dispatchEvent(new Event(type)); }
  }
  class Context {
    state = 'running';
    get currentTime() { return performance.now()/1000; }
    createGain() {
      return {connect(){},gain:{
        value:1, cancelAndHoldAtTime(){}, setValueAtTime(v){this.value=v;},
        linearRampToValueAtTime(v){this.value=v;}
      }};
    }
    createMediaElementSource(m) { return {connect(g) {m.gain=g.gain;}}; }
  }
  const make = runInNewContext(code+'\ncreateRadioPlayer', {
    performance, setTimeout, clearTimeout, setInterval, clearInterval,
    window:{AudioContext:Context}, document:{createElement:()=>new Media()}
  });
  const p = make(new Media(), {
    failed:blocked=>failures.push(blocked), ended:()=>ended.push(1),
    interrupted(){}, status(){}, progress(){}
  });
  t.after(()=>p.stop(false));
  function ready() {
    const call = pending.at(-1), m=call.media;
    m.readyState=4;
    m.emit('loadedmetadata'); m.emit('playing'); call.resolve();
    return m;
  }
  return {p, all, pending, failures, requests, ended, ready};
}

test('every token has a shipped recording even without manifest metadata', () => {
  const manifest=JSON.parse(readFileSync(new URL('../briefings/manifest.json',import.meta.url)));
  for (const symbol of 'SOL JUP BONK RAY PYTH PENGU JTO ORCA HNT DRIFT'.split(' ')) {
    const name=symbol.toLowerCase()+'.mp3';
    assert.equal(manifest[symbol].file,name);
    assert.ok(statSync(new URL('../briefings/'+name,import.meta.url)).size>1000);
  }
});

test('first tap, crossfade and late outgoing events keep the active voice audible', async t=>{
  const {p,all,requests,ended,ready}=setup(t);
  p.start(sol);
  assert.deepEqual(requests,[sol]);
  const a=ready();
  assert.ok(a.volume*a.gain.value>0);
  p.start(orca);
  const b=ready();
  assert.notEqual(a,b);
  a.error={}; a.emit('error'); a.ended=true; a.emit('ended');
  await wait(85);
  assert.equal(ended.length,0);
  assert.equal(all.filter(m=>!m.paused).length,1);
  assert.equal(b.src,orca);
  assert.ok(!b.muted && b.volume*b.gain.value>0);
  assert.equal(a.gain.value,0);
});

test('rejected old play promise cannot cancel the selected recording',async t=>{
  const {p,pending,ready,failures}=setup(t);
  p.start(sol);
  p.start(orca);
  const m=ready();
  pending[0].reject({name:'NotAllowedError'});
  await wait(0);
  assert.deepEqual(failures,[]);
  assert.equal(m.src,orca);
  assert.equal(m.paused,false);
});

test('error and play rejection schedule a single reload and preserve position', async t=>{
  const {p,requests,ready,pending}=setup(t);
  p.start(orca);
  const a=ready();
  a.currentTime=7.5; a.emit('timeupdate');
  a.error={}; a.emit('error');
  await wait(310);
  assert.deepEqual(requests,[orca,orca]);
  assert.equal(pending.length,2);
  const b=ready();
  assert.equal(b.currentTime,7.5);
  assert.ok(b.gain.value>0);
});

test('failure budget survives simultaneous media errors and rejections, then resets on tap', async t=>{
  const {p,pending,requests,failures,ready}=setup(t);
  p.start(orca);
  for (const delay of [300,540,0]) {
    const call=pending.at(-1);
    call.media.error={}; call.media.emit('error'); call.reject(new Error('offline'));
    await wait(delay);
  }
  assert.equal(requests.length,3);
  assert.deepEqual(failures,[false]);
  p.start(orca);
  assert.ok(ready().gain.value>0);
  assert.equal(requests.length,4);
});

test('pause, seek, unmute and stop cancel obsolete callbacks',async t=>{
  const {p,requests,ready}=setup(t);
  p.start(orca);
  const a=ready();
  p.setMuted(true); p.pause();
  await wait(75);
  p.seek(.5); p.resume(); ready();
  assert.equal(a.currentTime,10);
  assert.equal(a.gain.value,0);
  p.setMuted(false);
  assert.ok(a.gain.value>0);
  a.error={}; a.emit('error');
  p.stop();
  await wait(300);
  assert.deepEqual(requests,[orca]);
  assert.equal(a.paused,true);
});

test('50 rapid selections leave only the final briefing active',async t=>{
  const {p,all,pending,ready,failures}=setup(t);
  p.start(sol);ready();
  for(let i=0;i<50;i++)p.start(i%2?orca:sol);
  await wait(100);
  const m=ready();
  for(const call of pending.slice(0,-1))call.reject({name:'AbortError'});
  await wait(100);
  assert.equal(m.src,orca);
  assert.equal(all.filter(x=>!x.paused).length,1);
  assert.ok(m.gain.value>0);
  assert.deepEqual(failures,[]);
});
