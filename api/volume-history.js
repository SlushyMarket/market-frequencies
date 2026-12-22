// Historical daily turnover, from complete same-time UTC samples only.
const Aftershock=require('../volume-aftershock.js');
const ids=['solana','jupiter-exchange-solana','bonk','raydium','pyth-network','pudgy-penguins','jito-governance-token','orca','helium','drift-protocol'];
const DAY=86400000,TTL=3600000,MAX_AGE=DAY,FAIL_COOLDOWN=30000;
let cache=null,inflight=null,lastFailure=null;
function daily(body,now){
 const midnight=Math.floor(now/DAY)*DAY;
 const caps=new Map((Array.isArray(body?.market_caps)?body.market_caps:[]).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[1]>0));
 const days=new Map();
 for(const p of Array.isArray(body?.total_volumes)?body.total_volumes:[]){
  if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[1]<0||p[0]%DAY!==0||p[0]>midnight||!caps.has(p[0]))continue;
  const value=100*p[1]/caps.get(p[0]);if(Number.isFinite(value))days.set(p[0],value);
 }
 return days;
}
function dailyAftershock(body,through){
 const volumes=new Map();
 for(const p of Array.isArray(body?.total_volumes)?body.total_volumes:[]){
  if(Array.isArray(p)&&Number.isFinite(p[0])&&p[0]%DAY===0&&p[0]<=through&&Number.isFinite(p[1])&&p[1]>=0)volumes.set(p[0],p[1]);
 }
 const list=Array.from({length:Aftershock.WINDOW+Aftershock.TERMS},(_,i)=>volumes.get(through-(Aftershock.WINDOW+Aftershock.TERMS-1-i)*DAY)??null);
 return Aftershock.rawSeries(list).at(-1)??null;
}
function means(days,through){
 function mean(n){const v=Array.from({length:n},(_,i)=>days.get(through-i*DAY));return v.every(Number.isFinite)?v.reduce((a,b)=>a+b,0)/n:null}
 return {'7D':mean(7),'30D':mean(30)};
}
function turnover(body,now){return means(daily(body,now),Math.floor(now/DAY)*DAY)}
function coverage(rows){return {'7D':rows.filter(r=>Number.isFinite(r['7D'])).length,'30D':rows.filter(r=>Number.isFinite(r['30D'])).length}}
function chooseAligned(results,now){
 const midnight=Math.floor(now/DAY)*DAY;
 // Today may not yet be published. Compare today and yesterday globally; do not mix end dates or invent days.
 const candidates=[midnight,midnight-DAY].map(through=>{
  const rows=ids.map((id,i)=>({id,...means(results[i]?.days||new Map(),through),aftershock:dailyAftershock(results[i]?.body,through)}));
  const counts=coverage(rows);return {through,rows,counts,score:counts['7D']+counts['30D']};
 });
 return candidates.reduce((a,b)=>b.score>a.score?b:a);
}
function safeError(status){return status===429?'rate-limit':status===401||status===403?'provider-auth':status>=500?'provider-5xx':'provider-http'}
async function load(key,now){
 const results=new Array(ids.length);let cursor=0;
 const until=Date.now()+8000;
 async function work(){
  while(cursor<ids.length){
   const index=cursor++,id=ids[index],remaining=until-Date.now();
   if(remaining<=0){results[index]={code:'timeout'};continue}
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(3900,remaining));
   try{
    const url=new URL('https://pro-api.coingecko.com/api/v3/coins/'+id+'/market_chart');url.search=new URLSearchParams({vs_currency:'usd',days:'45',interval:'daily'});
    const r=await fetch(url,{headers:{'x-cg-pro-api-key':key},signal:controller.signal});
    if(!r.ok){results[index]={code:safeError(r.status)};continue}
    const body=await r.json(),days=daily(body,now);
    results[index]={body,days,code:days.size?'ok':'no-aligned-days'};
   }catch(e){results[index]={code:controller.signal.aborted?'timeout':e instanceof SyntaxError?'invalid-json':'network'}}
   finally{clearTimeout(timer)}
  }
 }
 // Same ten upstream calls as QA33; five at a time to bound cold response time.
 await Promise.all(Array.from({length:5},work));
 const best=chooseAligned(results,now),codes={};
 for(const r of results){const code=r?.code||'network';codes[code]=(codes[code]||0)+1}
 const body={source:'CoinGecko',asOf:new Date(now).toISOString(),sampleThrough:new Date(best.through).toISOString(),method:'Mean daily 24h volume divided by same-time market cap; complete aligned daily samples only',rows:best.rows,coverage:best.counts};
 return {body,score:best.score,codes};
}
function regresses(old,next){return old.rows.some((r,i)=>['7D','30D'].some(p=>Number.isFinite(r[p])&&!Number.isFinite(next.rows[i]?.[p])))||Date.parse(next.sampleThrough)<Date.parse(old.sampleThrough)}
function usable(now){return cache&&now-cache.at<MAX_AGE}
function respond(res,body,stale=false){
 res.setHeader('Cache-Control',stale?'public, s-maxage=30, stale-while-revalidate=30':(body.coverage?.['7D']===ids.length&&body.coverage?.['30D']===ids.length?'public, max-age=60, s-maxage=3600, stale-while-revalidate=300':'public, s-maxage=3600, stale-while-revalidate=300'));
 return res.status(200).json(stale?{...body,stale:true,refreshStatus:'refresh-unavailable'}:body);
}
function failed(res,code){res.setHeader('Cache-Control','no-store');res.setHeader('Retry-After','30');return res.status(502).json({error:'Historical volume unavailable',code})}
module.exports=async function(req,res){
 if(req.method!=='GET')return res.status(405).end();
 if(Object.keys(req.query||{}).length)return res.status(400).json({error:'Unexpected query parameters'});
 const key=process.env.COINGECKO_API_KEY;if(!key){res.setHeader('Cache-Control','no-store');return res.status(503).json({error:'Market provider not configured',code:'provider-config'})}
 const now=Date.now();
 if(cache&&now-cache.at<TTL)return respond(res,cache.body);
 if(lastFailure&&now-lastFailure.at<FAIL_COOLDOWN)return usable(now)?respond(res,cache.body,true):failed(res,lastFailure.code);
 try{
  if(!inflight)inflight=load(key,now).then(result=>{
   if(result.score&&(!usable(now)||!regresses(cache.body,result.body))){cache={at:now,body:result.body};lastFailure=null;if(result.score<ids.length*2)console.warn("QA34 historical-volume partial",JSON.stringify({codes:result.codes,coverage:result.body.coverage}));return {body:result.body}}
   const code=result.score?'partial-refresh':result.codes['rate-limit']?'rate-limit':result.codes['provider-auth']?'provider-auth':result.codes.timeout?'timeout':result.codes['provider-5xx']?'provider-5xx':result.codes.network?'network':'no-complete-window';
   lastFailure={at:Date.now(),code};console.warn('QA34 historical-volume',JSON.stringify({code,codes:result.codes,coverage:result.body.coverage}));
   return usable(Date.now())?{body:cache.body,stale:true}:{code};
  }).catch(()=>{lastFailure={at:Date.now(),code:'unexpected'};console.warn('QA34 historical-volume unexpected');return usable(Date.now())?{body:cache.body,stale:true}:{code:'unexpected'}}).finally(()=>{inflight=null});
  const result=await inflight;return result.body?respond(res,result.body,result.stale):failed(res,result.code);
 }catch{return usable(Date.now())?respond(res,cache.body,true):failed(res,'unexpected')}
};
module.exports.turnover=turnover;
module.exports.daily=daily;
module.exports.chooseAligned=chooseAligned;

module.exports.dailyAftershock=dailyAftershock;
