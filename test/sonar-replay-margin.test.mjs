import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {replayWindow,windowFor}=createRequire(import.meta.url)('../navigation-v25.js');
test('replay reserves four empty slots, including at the latest candle',()=>{
 for(const end of [1,15,60,120,180]){const w=replayWindow(end,180);assert.equal(w.end,end);assert.equal(w.axisEnd-w.end,4);assert.equal(w.axisEnd-w.start,w.count);assert.ok(w.start>=0&&w.count<=60);}
});
test('replay advances without revealing unreplayed candles',()=>{
 for(let i=15;i<180;i++){const a=replayWindow(i,180),b=replayWindow(i+1,180);assert.equal(b.end-a.end,1);assert.equal(b.axisEnd-a.axisEnd,1);assert.equal(b.count-b.end+b.start,4);}
});
test('normal navigation remains unchanged',()=>{assert.deepEqual(windowFor(0,60,180),{count:60,offset:0,start:120,end:180,axisEnd:180});});
