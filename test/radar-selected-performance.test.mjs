import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../discovery-radar.html',import.meta.url),'utf8');
const helper=html.match(/function selectedPerformance\(a\) \{[\s\S]*?\n    \}/)?.[0];
assert.ok(helper);
function reading(asset,{snapshot=false,metric='vs SOL',period='24H'}={}){
  return JSON.parse(JSON.stringify(runInNewContext(helper+'\nselectedPerformance(asset)',{asset,snapshot,metric,period})));
}
test('changing the radar graph to turnover never changes the selected token return',()=>{
  const token={n:'DRIFT',v:-3.07,vol:48.37};
  for (const period of ['24H','7D','30D']) {
    for (const metric of ['vs SOL','Volume activity']) {
      assert.deepEqual(reading(token,{metric,period}),{label:'Performance vs SOL',value:-3.07});
    }
  }
});
test('SOL detail displays its own USD change even in the turnover graph',()=>{
  const sol={n:'SOL',v:0,vol:7.5,own:{'24H':-1.2,'7D':-7.22,'30D':-21.93}};
  for (const period of ['24H','7D','30D'])
    assert.deepEqual(reading(sol,{metric:'Volume activity',period}),{label:'USD change',value:sol.own[period]});
  assert.deepEqual(reading({n:'SOL',v:0},{metric:'Volume activity'}),{label:'USD change',value:null});
});
test('recorded comparison retains its unusual behavior label',()=>{
  assert.deepEqual(reading({n:'SOL',v:1.5},{snapshot:true}),{label:'Unusual behavior',value:1.5});
});
test('both selected-asset detail surfaces use the shared return helper',()=>{
  assert.match(html,/const performance = selectedPerformance\(a\);/);
  assert.match(html,/fmt\(performance.value\)/);
  assert.match(html,/const performance=selectedPerformance\(a\);/);
  assert.match(html,/\[performance.label,fmt\(performance.value\)\]/);
});
