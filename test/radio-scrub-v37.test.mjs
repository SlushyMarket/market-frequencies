import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../chart-scrub-ui.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../qa09-core.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('../qa09-controls.js',import.meta.url),'utf8');
function setup(mode,paused=false){
 const nodes=new Map();let resumed=0,stopped=0;
 const el=id=>{if(!nodes.has(id))nodes.set(id,{checked:id==='audioScrubToggle',hidden:false,handlers:{},addEventListener(n,f){this.handlers[n]=f},querySelector(){return null}});return nodes.get(id)};
 class AudioContext{constructor(){this.state='running'}resume(){resumed++;return Promise.resolve()}}
 const ctx={el,mode,paused,muted:false,current:{},chartGeometry:null,stopRadio(){stopped++},window:{ChartScrub:{},chartTools:{mode:()=> 'pan'},AudioContext,addEventListener(){}},document:{hidden:false,body:{dataset:{view:'chartSection'}},addEventListener(){}},MutationObserver:class{observe(){} }};
 runInNewContext(source,ctx);return {touch:()=>el('chartTouch').handlers.pointerdown({pointerId:1,button:0}),resumed:()=>resumed,stopped:()=>stopped};
}
test('active recorded or device radio survives a chart touch with scrubbing enabled',()=>{for(const m of ['recorded','device']){const x=setup(m);x.touch();assert.equal(x.stopped(),0);assert.equal(x.resumed(),0)}});
test('paused radio or no station allows scrubbing without resetting radio',()=>{for(const [m,p] of [['recorded',true],['',false]]){const x=setup(m,p);x.touch();assert.equal(x.stopped(),0);assert.equal(x.resumed(),1)}});
test('starting radio explicitly stops scrub tones and Sonar toggle triggers layout',()=>{assert.match(html,/function listenRadio\(prepared=false\)\{\s*(?:window\.mfSilenceButtonClick\?\.\(\);\s*)?(?:void loadManifest\(\);\s*)?window\.chartScrubUI\?\.stop\(\)/);assert.match(html,/dispatchEvent\(new Event\('sonarvisibilitychange'\)\)/);assert.match(html,/addEventListener\('sonarvisibilitychange',schedule\)/)});
