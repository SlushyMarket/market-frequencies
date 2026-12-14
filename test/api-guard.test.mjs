import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const {createGuard}=createRequire(import.meta.url)('../lib/api-guard.cjs');
test('parallel cold requests share one upstream load',async()=>{const g=createGuard();let calls=0;const result=await Promise.all(Array.from({length:25},()=>g.get('one',async()=>{calls++;return 7})));assert.equal(calls,1);assert.ok(result.every(x=>x===7));});
test('failed requests cannot exceed local cold-load budget',async()=>{const g=createGuard({maxLoads:2});for(let i=0;i<2;i++)await assert.rejects(g.get('x',async()=>{throw Error('provider')}));await assert.rejects(g.get('x',async()=>7),e=>e.localLimit===true);});
test('cached results do not consume additional cold-load allowance',async()=>{const g=createGuard({maxLoads:1});assert.equal(await g.get('x',async()=>1),1);assert.equal(await g.get('x',async()=>2),1);});
