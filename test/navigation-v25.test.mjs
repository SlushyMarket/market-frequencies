import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {rate}=createRequire(import.meta.url)('../navigation-v25.js');
test('joystick neutral zone and malformed displacement are safe',()=>{
 for(const v of [-6,0,6,NaN,Infinity])assert.equal(Math.abs(rate(v,'x',true)),0);
});
test('gentle near center with full speed at reach; symmetric response',()=>{
 for(const axis of ['x','y'])for(const turbo of [true,false]){
 assert.ok(rate(25,axis,turbo)<.03);assert.ok(rate(50,axis,turbo)>rate(25,axis,turbo));
 assert.equal(rate(200,axis,turbo),1);assert.equal(rate(-200,axis,turbo),-1);
 }
});
test('diagonal inputs remain independent and turbo is faster',()=>{
 assert.ok(rate(50,'x',true)>0);assert.ok(rate(-50,'y',true)<0);
 assert.ok(rate(50,'x',true)>rate(50,'x',false));
});
