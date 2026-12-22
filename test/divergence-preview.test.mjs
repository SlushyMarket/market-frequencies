import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import history from '../api/volume-history.js';
import Aftershock from '../volume-aftershock.js';
const code=readFileSync(new URL('../radar-divergence-preview-v1.js',import.meta.url),'utf8');
const size=runInNewContext(code.match(/function divergenceDiameter\(v,isSol\)\{[\s\S]*?\n    \}/)[0]+';divergenceDiameter');
test('absolute divergence is symmetric, bounded and monotonic; SOL is fixed',()=>{
 for(const v of [0,.1,1,5,10,100,1000]){assert.equal(size(v,false),size(-v,false));assert(size(v,false)>=14&&size(v,false)<=19.5);assert.equal(size(v,true),26.8);}
 assert(size(10,false)>size(5,false));assert.equal(size(null,false),14);
});
test('Radar daily aftershock equals Chart Labs raw series and rejects missing days',()=>{
 const day=86400000,through=20000*day;
 const values=Array.from({length:43},(_,i)=>i===42?300:100);
 const body={total_volumes:values.map((v,i)=>[through-(42-i)*day,v])};
 assert.equal(history.dailyAftershock(body,through),Aftershock.rawSeries(values).at(-1));
 assert.equal(history.dailyAftershock(body,through),2);
 assert.equal(history.dailyAftershock({total_volumes:body.total_volumes.slice(1)},through),null);
 assert.equal(history.dailyAftershock({total_volumes:body.total_volumes.map(([t])=>[t,100])},through),0);
});
test('aftershock is independent of the selected timeframe and Sonar remains separate',()=>{
 assert.match(code,/const visualReturn=enabled\?aftershockVisualReturn\(a.n\):0/);
 assert.match(code,/applySonarVisual\(b,a\);applyVolumePlasma\(b,a\);applyPerformanceCorona\(b,a\)/);
 assert.match(code,/const radius=35.7/);
});