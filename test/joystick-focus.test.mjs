import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {focusAt,windowFor}=createRequire(import.meta.url)('../navigation-v25.js');
const g=windowFor(0,60,180);
test('focus uses original touch coordinate then centers real candle with a tighter view',()=>{
 for(const f of [.1,.5,.9]){const w=focusAt(g,f,180);assert.equal(w.index,120+Math.floor(60*f));assert.ok(w.count<60);assert.equal(w.index+.5,w.start+w.count/2);}
});
test('latest candle centers with empty future space; no invented candles',()=>{
 const w=focusAt(g,.999,180);assert.equal(w.index,179);assert.equal(w.end,180);assert.ok(w.axisEnd>180);assert.equal(w.index+.5,w.start+w.count/2);
});
test('blank future space or outside the plot does not refocus',()=>{
 const future=windowFor(-19,20,180);for(const f of [-1,.1,1,NaN])assert.equal(focusAt(future,f,180),null);assert.equal(focusAt(future,.01,180).index,179);
});
test('earliest history is clamped and short histories do not zoom beyond bounds',()=>{
 const first=focusAt(windowFor(120,60,180),0,180);assert.equal(first.start,0);assert.equal(first.index,0);
 for(const n of [1,4,8,9]){const w=focusAt(windowFor(0,n,n),.5,n);assert.ok(w.count<=n&&w.count>=Math.min(n,8));assert.ok(w.start>=0&&w.end<=n);}
});
