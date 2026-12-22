const {test}=require('node:test'),a=require('node:assert/strict'),{rank}=require('../standout-score.js');
const now=Date.parse('2026-12-22T04:00:00Z'),iso=new Date(now).toISOString();
function fixture(){
 const syms=['SOL','JTO','DRIFT','JUP','RAY','BONK','PYTH','PENGU','ORCA','HNT'];
 const p=syms.slice(1).map(x=>({a:[x,x.toLowerCase()],z:0.2,last:'2026-12-20'}));
 const market={source:'CoinGecko',retrievedAt:iso,missing:[],markets:syms.map(x=>({id:x.toLowerCase(),cap:100,volume:10,updated:iso}))};
 const hist={source:'CoinGecko',asOf:iso,sampleThrough:'2026-12-22T00:00:00Z',rows:syms.map(x=>({id:x.toLowerCase(),'7D':10,'30D':10}))};
 const set=(symbol,z,turnover,seven,thirty)=>{p.find(x=>x.a[0]===symbol).z=z;market.markets.find(x=>x.id===symbol.toLowerCase()).volume=turnover;Object.assign(hist.rows.find(x=>x.id===symbol.toLowerCase()),{'7D':seven,'30D':thirty})};
 return {p,market,hist,set,run:()=>rank(p,market,hist,now)};
}
test('routine Drift 90% turnover does not win against price anomaly',()=>{const f=fixture();f.set('DRIFT',0.8,90,90,60);f.set('JTO',2.4,10,10,10);const r=f.run();a.equal(r.mode,'combined');a.equal(r.rows[0].a[0],'JTO');a.equal(r.rows.find(x=>x.a[0]==='DRIFT').volume,0)});
test('exceptional Drift turnover can win when combined',()=>{const f=fixture();f.set('DRIFT',1.6,90,25,25);f.set('JTO',2.2,10,10,10);a.equal(f.run().rows[0].a[0],'DRIFT')});
test('7D high base protects against persistently elevated activity',()=>{const f=fixture();f.set('DRIFT',0.2,90,90,20);const d=f.run().rows.find(x=>x.a[0]==='DRIFT');a.equal(d.multiple,1);a.equal(d.volume,0)});
test('negative price anomaly counts',()=>{const f=fixture();f.set('JTO',-2.8,10,10,10);a.equal(f.run().rows[0].a[0],'JTO')});
test('weak price plus turnover surge wins over weak price alone',()=>{const f=fixture();f.set('DRIFT',0.1,90,10,10);f.set('JTO',1,10,10,10);a.equal(f.run().rows[0].a[0],'DRIFT')});
test('bounded scoring and no quiet volume bonus',()=>{const f=fixture();f.set('DRIFT',30,1000,1,1);f.set('JTO',0,0,10,10);const r=f.run();a.equal(r.rows[0].score,1);a.equal(r.rows.find(x=>x.a[0]==='JTO').score,0)});
for(const [name,mutate] of [
 ['missing price row',f=>f.p.pop()],['stale market',f=>f.market.retrievedAt='2026-12-20'],['stale history',f=>f.hist.stale=true],['null history',f=>f.hist.rows[1]['7D']=null],['zero history',f=>f.hist.rows[1]['30D']=0],['invalid market cap',f=>f.market.markets[1].cap=0],['invalid volume',f=>f.market.markets[1].volume=-1],['inconsistent price dates',f=>f.p[1].last='2026-12-19'],['duplicate market row',f=>f.market.markets[1]=f.market.markets[0]],['old history sample',f=>f.hist.sampleThrough='2026-12-18T00:00:00Z'],['stale single token',f=>f.market.markets[1].updated='2026-12-20']
])test(name+' uses uniform price-only fallback',()=>{const f=fixture();mutate(f);a.equal(f.run().mode,'price-only')});
test('rank is deterministic and does not mutate inputs',()=>{const f=fixture();const before=JSON.stringify(f.p);const r=f.run();f.p.reverse();a.deepEqual(f.run().rows.map(x=>x.a[0]),r.rows.map(x=>x.a[0]));f.p.reverse();a.equal(JSON.stringify(f.p),before)});
const fs=require('node:fs'),vm=require('node:vm');
for(const file of ['qa91-parent.js','qa09-core.js'])test('actual UI function ('+file+') shows combined reason; delayed result cannot retune after selection',async()=>{
 const code=fs.readFileSync(file,'utf8');
 const src=code.slice(code.indexOf('let standoutScan=0;'),code.indexOf('\nfunction renderOnchain'));
 const f=fixture();f.set('DRIFT',1.6,90,25,25);
 const nodes={standout:{hidden:false},standoutText:{},standoutPlay:{}};
 const sol=['SOL','solana'];let tunes=0,resolveHistory;
 const ctx=vm.createContext({standout:null,standoutSelectionRevision:0,assets:[sol],active:sol,audioEnabled:false,el:id=>nodes[id],tune:()=>tunes++,window:{mfMarketSnapshot:()=>Promise.resolve(f.market),mfStandoutHistoryResponse:()=>new Promise(r=>resolveHistory=r),mfStandoutScore:{rank:(p,m,h)=>rank(p,m,h,now)}}});
 vm.runInContext(src+'\nthis.run=combinedStandout; this.setScan=n=>standoutScan=n',ctx);
 ctx.setScan(1);const pending=ctx.run(f.p,1,0);
 await new Promise(r=>setImmediate(r));a.equal(nodes.standout.hidden,true);
 ctx.standoutSelectionRevision=1;
 resolveHistory({ok:true,json:async()=>f.hist});await pending;
 a.equal(nodes.standout.hidden,false);a.match(nodes.standoutText.textContent,/DRIFT/);a.equal(tunes,0);a.match(nodes.standoutText.title,/Equal weighting/);
});
test('shared history request coalesces concurrent consumers and retains headers',async()=>{
 // QA91 owns the shared turnover request (window.mfHistoryResponse); the standout reuses it.
 const html=fs.readFileSync('index.html','utf8');
 const code=html.slice(html.indexOf('  let historyTask=null'),html.indexOf('  // The frame consumes this exact'));
 a.ok(code.includes('mfStandoutHistoryResponse'));
 let calls=0,resolve,store={};
 const ctx=vm.createContext({window:{mfStartup:{mark(){}}},ids:['a'],performance:{now:()=>0},localStorage:{getItem:k=>store[k]??null},AbortController,Response,setTimeout,clearTimeout,Date,JSON,Math,Number,fetch:()=>{calls++;return new Promise(r=>resolve=r)}});
 vm.runInContext(code,ctx);
 const frame=ctx.window.mfHistoryResponse(),x=ctx.window.mfStandoutHistoryResponse(),y=ctx.window.mfStandoutHistoryResponse();
 await new Promise(r=>setTimeout(r,0));
 a.equal(calls,1);resolve(new Response(JSON.stringify({source:'CoinGecko'}),{headers:{'X-Test':'ok'}}));
 const [f,r,t]=await Promise.all([frame,x,y]);a.equal(r.headers.get('X-Test'),'ok');a.deepEqual(await r.json(),await t.json());a.deepEqual(await f.json(),{source:'CoinGecko'});
 a.equal((await ctx.window.mfStandoutHistoryResponse()).ok,true);a.equal(calls,1);
 // A fresh snapshot the Radar already saved is used without any request.
 const now=Date.now(),through=Math.floor(now/86400000)*86400000;
 store['mf:historical-turnover:v1']=JSON.stringify({source:'CoinGecko',asOf:new Date(now-1000).toISOString(),sampleThrough:new Date(through).toISOString(),stale:false,rows:[{id:'a','7D':1,'30D':2}]});
 const c2=vm.createContext({...ctx,window:{mfStartup:{mark(){}}}});vm.runInContext(code,c2);
 const saved=await c2.window.mfStandoutHistoryResponse();a.equal((await saved.json()).rows[0].id,'a');a.equal(calls,1);
});
