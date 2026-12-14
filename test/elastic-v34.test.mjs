import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const N=createRequire(import.meta.url)('../navigation-v25.js');
test('elastic pull is bounded, symmetric and resistant',()=>{for(const plot of [240,800,1400]){assert.equal(N.elasticPixels(0,plot),0);assert.ok(N.elasticPixels(30,plot)<30);assert.ok(N.elasticPixels(100,plot)>N.elasticPixels(30,plot));assert.ok(N.elasticPixels(1e6,plot)<=Math.min(36,plot*.075));assert.equal(N.elasticPixels(-100,plot),-N.elasticPixels(100,plot));}});
test('both boundaries keep actual data within range',()=>{for(const raw of [-1000,1000]){const w=N.fluidWindow(raw,20,180),pull=N.edgePull(raw,w.offset,20,400);assert.equal(Math.sign(pull),Math.sign(raw));assert.ok(w.start>=0&&w.end<=180&&w.end>w.start);}assert.equal(N.edgePull(3,3,20,400),0);});
test('spring returns smoothly without crossing the boundary',()=>{assert.equal(N.elasticReturn(20,0),20);assert.ok(N.elasticReturn(20,100)<20);assert.ok(N.elasticReturn(20,100)>0);assert.equal(N.elasticReturn(20,260),0);assert.equal(N.elasticReturn(-20,100),-N.elasticReturn(20,100));});
