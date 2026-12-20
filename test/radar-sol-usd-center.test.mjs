import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../discovery-radar.html',import.meta.url),'utf8');
test('radar keeps each token own USD change per period for the SOL center',()=>{
  assert.match(html,/own\[h\] = known\(change\) && change > -100 \? change : null;/);
  assert.match(html,/out\.own = own;/);
  assert.match(html,/own: snapshot \? null : asset\?\.own \?\? null,/);
});
test('SOL center shows its own USD change only in the vs SOL view',()=>{
  assert.match(html,/const ownUsd=a=>!snapshot&&metric==="vs SOL"&&a\.n==="SOL"&&Number\.isFinite\(a\.own\?\.\[period\]\);/);
  assert.match(html,/const shown=a=>ownUsd\(a\)\?a\.own\[period\]:val\(a\);/);
  assert.equal((html.match(/fmtRadar\(shown\(a\)\)/g)||[]).length>=3,true);
});
test('summary cards always show price performance, with SOL as its own USD change',()=>{
  assert.match(html,/const summaryOwnUsd=a=>!snapshot&&a\.n==="SOL";/);
  assert.match(html,/const summaryPerformance=a=>summaryOwnUsd\(a\)\?a\.own\?\.\[period\]\?\?null:a\.v;/);
  assert.match(html,/summaryOwnUsd\(a\)\?"USD change":includePeriod\?"performance vs SOL":"Performance vs SOL"/);
  assert.match(html,/\[summaryPerformanceLabel\(a\),fmt\(summaryPerformance\(a\)\)\]/);
});
test('saved quotes from before the change are not reused',()=>{
  assert.match(html,/discovery-radar:markets:v2/);
  assert.match(html,/p\.own && typeof p\.own === "object"/);
});
