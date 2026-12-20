import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../qa09-controls.js',import.meta.url),'utf8');
const start=html.indexOf("function size(){if(document.body.dataset.view!=='chartSection')");
const end=html.indexOf('function schedule(){cancelAnimationFrame(pending)',start);
assert.ok(start>=0&&end>start);
const source=html.slice(start,end);
function layout(w,h,{volume=true,shown=true,fixedRatio=false,immersive=false,sonar=false}={}){
  const node=()=>({style:{},dataset:{},hidden:false,toggleAttribute(k,v){if(k==='hidden')this.hidden=v;}});
  const els=Object.fromEntries(['chartFitGroup','microHistory','microHistoryMap','chartVolume'].map(k=>[k,node()]));
  const surface=node(),stage={clientWidth:w,clientHeight:h,closest:()=>({style:{setProperty(){}}})};
  runInNewContext(source+';size();',{stage,surface,shown,fixedRatio,el:k=>els[k],document:{body:{dataset:{view:'chartSection'},classList:{contains:()=>immersive}}},window:{sonarChart:{enabled:sonar},chartVolume:{shown:()=>volume,draw(){}},microHistory:{render(){}}}});
  return {...els,surface};
}
test('wide layout keeps price, volume and minimap stacked and aligned',()=>{
  for(const [w,h] of [[520,145],[620,160],[800,210],[1024,260],[1600,420]])for(const fixedRatio of [false,true]){
    const {chartFitGroup:g,chartVolume:v,microHistory:m,microHistoryMap:o,surface:s}=layout(w,h,{fixedRatio});
    assert.equal(g.dataset.mapplacement,'below');assert.equal(g.dataset.compactOverview,'true');assert.equal(s.style.gridRow,'1');assert.equal(v.style.gridRow,'2');assert.equal(m.style.gridRow,'3');assert.equal(m.style.gridColumn,'1');assert.equal(m.style.width,s.style.width);assert.equal(v.style.width,s.style.width);assert.ok(parseFloat(g.style.height)<=h+1e-8);assert.ok(parseFloat(o.style.height)>=18);assert.ok(parseFloat(s.style.height)>0);if(fixedRatio)assert.ok(Math.abs(parseFloat(s.style.width)/parseFloat(s.style.height)-16/9)<1e-8);
  }
});
test('wide layout without volume retains optional side-by-side minimap',()=>{const {chartFitGroup:g,chartVolume:v,microHistory:m}=layout(800,200,{volume:false});assert.equal(g.dataset.mapplacement,'side');assert.equal(g.dataset.compactOverview,'false');assert.equal(m.style.gridColumn,'2');assert.ok(v.hidden);});
test('portrait layout and disabled minimap remain unaffected',()=>{const p=layout(360,500);assert.equal(p.chartFitGroup.dataset.mapplacement,'below');assert.equal(p.chartFitGroup.dataset.compactOverview,'false');assert.equal(p.microHistory.style.gridRow,'3');for(const opts of [{shown:false},{immersive:true}]){const x=layout(800,200,opts);assert.equal(x.microHistory.style.height,'0px');assert.equal(x.chartFitGroup.dataset.compactOverview,'false');}});

test('Sonar keeps minimap below the price chart even with volume disabled',()=>{for(const volume of [false,true])for(const fixedRatio of [false,true]){const {chartFitGroup:g,microHistory:m,surface:s}=layout(800,200,{volume,fixedRatio,sonar:true});assert.equal(g.dataset.mapplacement,'below');assert.equal(m.style.gridColumn,'1');assert.equal(m.style.gridRow,volume?'3':'2');assert.equal(m.style.width,s.style.width);assert.ok(parseFloat(g.style.height)<=200);}});
