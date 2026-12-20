import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../qa43-radar-core-a342bc0369bc.js',import.meta.url),'utf8');
test('radar keeps each token own USD change per period for the SOL center',()=>{
  assert.match(html,/own\[h\] = known\(change\) && change > -100 \? change : null;/);
  assert.match(html,/out\.own = own;/);
  assert.match(html,/own: snapshot \? null : asset\?\.own \?\? null,/);
});
test('SOL center shows its own USD change only in the vs SOL view',()=>{
  assert.match(html,/const ownUsd=a=>!snapshot&&metric==="vs SOL"&&a\.n==="SOL"&&Number\.isFinite\(a\.own\?\.\[period\]\);/);
  assert.match(html,/const shown=a=>ownUsd\(a\)\?a\.own\[period\]:val\(a\);/);
  assert.equal((html.match(/fmtRadar\(shown\(a\)\)/g)||[]).length>=3,true);
  // QA01–QA43 deliberately decouples price summaries from the selected plotted metric.
  const code=html.slice(html.indexOf('    function val(a)'),html.indexOf('    let volumeHistory='));
  const sol={n:'SOL',own:{'24H':-2.5},v:0,vol:7},jup={n:'JUP',v:3,vol:12};
  for(const metric of ['vs SOL','Volume activity']){
    const actual=runInNewContext(code+';[shown(sol),shown(jup),summaryPerformance(sol),summaryPerformance(jup),summaryPerformanceLabel(sol,true),summaryPerformanceLabel(jup,true)]',{snapshot:false,metric,period:'24H',sol,jup});
    assert.deepEqual(Array.from(actual),[metric==='vs SOL'?-2.5:7,metric==='vs SOL'?3:12,-2.5,3,'24H USD change','24H performance vs SOL']);
  }
  assert.match(html,/summaryPerformanceLabel\(a,true\)/);
});
test('saved quotes from before the change are not reused',()=>{
  assert.match(html,/discovery-radar:markets:v2/);
  assert.match(html,/p\.own && typeof p\.own === "object"/);
});
