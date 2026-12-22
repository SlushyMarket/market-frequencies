const {test}=require('node:test');
const a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const path of ['qa91-parent.js','qa09-core.js']){
  const src=fs.readFileSync(path,'utf8');
  const helper=src.slice(src.indexOf('let playingEditorial=null;'),src.indexOf('const el=id=>'));
  const manifestFn=src.slice(src.indexOf('let manifestTask,manifestChecked=0;'),src.indexOf('function applyMarket'));
  function fixture(search="?utm_source=mission_control"){
    const nodes={source:{value:'recorded'},radioSubtitle:{textContent:'',title:''},hifiEditorialMode:{textContent:'',title:'',dataset:{},hidden:true}};
    const active=['SOL'],assets=[['SOL'],['JUP']],recordings={SOL:{file:'briefings/sol.mp3'},JUP:{file:'briefings/jup.mp3'}};
    let reply={}, renders=0;
    const ctx=vm.createContext({location:{search},URLSearchParams,active,assets,recordings,el:id=>nodes[id],Date,fetch:async()=>({ok:true,json:async()=>reply}),audioCache:{invalidate(){}},warmTried:new Map(),warmAttempts:new Map(),warmRetryAt:new Map(),renderRadio:()=>{renders++;ctx.syncRadioEditorial()},scheduleSelectedWarm(){}});
    vm.runInContext(helper+'\n'+manifestFn+'\nthis.pin=()=>{playingEditorial={symbol:active[0],recording:recordings[active[0]]}};this.unpin=()=>{playingEditorial=null};this.resetFetch=()=>{manifestChecked=0};',ctx);
    return {ctx,nodes,active,recordings,fetchManifest:async m=>{reply=m;ctx.resetFetch();await ctx.loadManifest()},renders:()=>renders};
  }
  const entry=(symbol,mode,stamp='2026-12-22T00:51:55Z')=>({file:symbol.toLowerCase()+'.mp3',timestamp:stamp,dialogue:[{voice_id:'x',text:'Observed fact.'}],...(mode===undefined?{}:{editorial:{mode}})});
  test(path+' all known modes and unrecorded metadata are distinct',()=>{
    const {ctx,nodes,recordings}=fixture();
    for(const [mode,label] of [['adaptive-v2','Adaptive V2.3'],['adaptive','Adaptive V1'],['approved-fallback','Adaptive V1 fallback'],['legacy-fallback','Standard fallback'],[null,'Mode unrecorded'],['unexpected','Mode unrecorded'],['toString','Mode unrecorded']]){
      recordings.SOL.editorialMode=mode;ctx.syncRadioEditorial();
      a.equal(nodes.radioSubtitle.textContent,'SOL · '+label);a.equal(nodes.hifiEditorialMode.textContent,label);
    }
  });
  test(path+' public visits preserve ordinary label and hide every diagnostic mode',async()=>{
    for(const query of ['', '?utm_source=twitter','?utm_source=mission_control_fake','?radioEditorialDiagnostics=1']){
      const f=fixture(query);
      for(const mode of ['adaptive-v2','adaptive','approved-fallback','legacy-fallback',undefined]){
        await f.fetchManifest({SOL:entry('SOL',mode)});
        a.equal(f.nodes.radioSubtitle.textContent,'SOL Market Briefing · Recorded');
        a.equal(f.nodes.radioSubtitle.title,'');
        a.equal(f.nodes.hifiEditorialMode.hidden,true);a.equal(f.nodes.hifiEditorialMode.textContent,'');
      }
      f.nodes.source.value='device';f.ctx.syncRadioEditorial();a.equal(f.nodes.radioSubtitle.textContent,'SOL Market Briefing · Snapshot');
    }
  });
  test(path+' Mission Control test link opts into diagnostics',async()=>{
    const f=fixture('?utm_source=mission_control&utm_medium=qa');
    await f.fetchManifest({SOL:entry('SOL','adaptive-v2')});
    a.equal(f.nodes.hifiEditorialMode.hidden,false);
    a.equal(f.nodes.radioSubtitle.textContent,'SOL · Adaptive V2.3');
  });
  test(path+' actual manifest ingestion, mixed token mode, and invalid metadata',async()=>{
    const f=fixture();
    await f.fetchManifest({SOL:entry('SOL','adaptive-v2'),JUP:entry('JUP','legacy-fallback')});
    a.equal(f.nodes.hifiEditorialMode.textContent,'Adaptive V2.3');
    f.active[0]='JUP';f.ctx.syncRadioEditorial();a.equal(f.nodes.hifiEditorialMode.textContent,'Standard fallback');
    await f.fetchManifest({JUP:entry('JUP',undefined,'2026-12-23T00:00:00Z')});
    a.equal(f.nodes.hifiEditorialMode.textContent,'Mode unrecorded');
    await f.fetchManifest({JUP:{...entry('JUP','adaptive-v2'),file:'wrong.mp3'}});
    a.equal(f.nodes.hifiEditorialMode.textContent,'Mode unrecorded');
  });
  test(path+' ongoing playback preserves the mode it started with on refresh',async()=>{
    const f=fixture();
    await f.fetchManifest({SOL:entry('SOL','legacy-fallback')});f.ctx.pin();
    await f.fetchManifest({SOL:entry('SOL','adaptive-v2','2026-12-23T00:00:00Z')});
    a.equal(f.nodes.hifiEditorialMode.textContent,'Standard fallback');
    f.ctx.unpin();f.ctx.syncRadioEditorial();a.equal(f.nodes.hifiEditorialMode.textContent,'Adaptive V2.3');
  });
  test(path+' device speech never labeled as adaptive',async()=>{
    const f=fixture();await f.fetchManifest({SOL:entry('SOL','adaptive-v2')});
    f.nodes.source.value='device';f.ctx.syncRadioEditorial();a.equal(f.nodes.hifiEditorialMode.textContent,'Device voices');
    f.nodes.source.value='recorded';f.ctx.syncRadioEditorial();a.equal(f.nodes.hifiEditorialMode.textContent,'Adaptive V2.3');
  });
  test(path+' production playback paths wire label capture and clear',()=>{
    a.match(src,/playingEditorial=\{symbol:active\[0\],recording:rec\};syncRadioEditorial\(\)/);
    a.match(src,/mode='';paused=false;playingEditorial=null;syncRadioEditorial\(\)/);
    a.match(src,/if\(run!==speechRun\)return;mode='';playingEditorial=null;syncRadioEditorial\(\)/);
    a.match(src,/function renderRadio\(\)\{\nsyncRadioEditorial\(\)/);
  });
}
test('actual HTML starts with public subtitle and hidden blank diagnostics',()=>{
  const html=fs.readFileSync('index.html','utf8');
  a.equal((html.match(/id="hifiEditorialMode"/g)||[]).length,1);
  a.match(html,/id="hifiEditorialMode" data-edition="other" hidden><\/small>/);
  a.match(html,/#hifiEditorialMode\[hidden\]\{display:none!important\}/);
  a.match(html,/id="radioSubtitle">SOL Market Briefing · Recorded/);
});
