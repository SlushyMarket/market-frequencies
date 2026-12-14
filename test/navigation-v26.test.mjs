import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {windowFor,dragOffset}=createRequire(import.meta.url)('../navigation-v25.js');
test('drag right reveals history; drag left creates future space',()=>{
 assert.equal(dragOffset(0,100,20,200,180),10);
 assert.equal(dragOffset(0,-100,20,200,180),-10);
});
test('future panning retains one actual candle without creating any',()=>{
 assert.deepEqual(windowFor(-1000,20,180),{count:20,offset:-19,start:179,end:180,axisEnd:199});
});
test('history and reset remain bounded',()=>{
 assert.deepEqual(windowFor(0,20,180),{count:20,offset:0,start:160,end:180,axisEnd:180});
 assert.equal(windowFor(1000,20,180).start,0);
});
