import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const N=createRequire(import.meta.url)('../navigation-v25.js');
test('glide lasts longer while slowing monotonically',()=>{assert.equal(N.GLIDE_MAX_MS,1100);assert.ok(N.momentum(1,360)>.1);assert.ok(N.momentum(1,1100)<.025);});
test('glide displacement is frame-rate independent',()=>{let v=1,x=0;for(let i=0;i<60;i++){x+=N.glideDistance(v,10);v=N.momentum(v,10);}assert.ok(Math.abs(x-N.glideDistance(1,600))<1e-9);assert.equal(N.glideDistance(-1,600),-N.glideDistance(1,600));});
test('velocity is bounded in screen pixels, and stopping before release cancels momentum',()=>{assert.equal(N.sampleVelocity(undefined,100,1),2.4);assert.ok(N.sampleVelocity(1,0,16)<1);assert.equal(N.releaseVelocity(2,100),0);assert.ok(N.releaseVelocity(2,30)<2);});
