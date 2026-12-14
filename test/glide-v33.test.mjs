import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const N=createRequire(import.meta.url)('../navigation-v25.js');
test('swipe and joystick have separate deceleration curves',()=>{assert.equal(N.GLIDE_MAX_MS,1100);assert.equal(N.JOY_MAX_MS,380);assert.ok(N.glideDistance(1,650)>250);assert.ok(N.glideDistance(1,380,true)<105);});
test('joystick coast is bounded and directional',()=>{assert.equal(N.joystickRelease(5,0,70,0),.85);assert.equal(N.joystickRelease(-5,0,-70,0),-.85);});
test('precise or vertical joystick motion and stale samples do not coast',()=>{for(const args of [[2,0,10,0],[2,0,30,100],[2,101,70,0],[.1,0,70,0],[undefined,0,70,0]])assert.equal(N.joystickRelease(...args),0);});
test('joystick glide displacement is frame-rate independent',()=>{let v=.8,x=0;for(let i=0;i<38;i++){x+=N.glideDistance(v,10,true);v=N.momentum(v,10,true);}assert.ok(Math.abs(x-N.glideDistance(.8,380,true))<1e-9);});
