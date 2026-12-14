import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),N=require('../navigation-v25.js'),S=require('../chart-scrub.js');
test('fractional offsets preserve sub-candle motion and integer slice bounds',()=>{const w=N.fluidWindow(.25,20.5,180);assert.equal(w.origin,159.25);assert.equal(w.start,159);assert.equal(w.end,180);assert.equal(w.count,20.5);assert.equal(w.offset,.25);});
test('future and historical bounds retain real data',()=>{for(const count of [8,8.3,60,179.5,180])for(const offset of [-1000,-.7,0,12.7,1000]){const w=N.fluidWindow(offset,count,180);assert.ok(w.start>=0&&w.end<=180&&w.end>w.start);assert.ok(w.origin>=-1e-8);assert.ok(w.axisEnd-w.start>=w.count-1e-8);}});
test('scrubbing selects true candle under fractional playhead',()=>{const w=N.fluidWindow(-3.25,20.5,180);assert.equal(S.indexAt(w,.5),173);assert.equal(S.indexAt(w,.99),null);});
test('momentum decays smoothly and preserves direction',()=>{assert.equal(N.momentum(.05,0),.05);assert.ok(N.momentum(.05,100)<.04);assert.ok(N.momentum(-.05,100)<0);assert.ok(Math.abs(N.momentum(.05,1100))<.002);});
