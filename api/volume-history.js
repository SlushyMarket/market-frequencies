// Historical daily turnover: average of 24h volume / market cap at aligned daily snapshots.
const ids=['solana','jupiter-exchange-solana','bonk','raydium','pyth-network','pudgy-penguins','jito-governance-token','orca','helium','drift-protocol'];
const DAY=86400000,TTL=3600000;
let cache=null,inflight=null;
function turnover(body,now){
 const midnight=Math.floor(now/DAY)*DAY;
 const caps=new Map((Array.isArray(body.market_caps)?body.market_caps:[]).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[1]>0));
 const days=new Map();
 for(const p of Array.isArray(body.total_volumes)?body.total_volumes:[]){
  if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[1]<0||p[0]%DAY!==0||p[0]>midnight||!caps.has(p[0]))continue;
  days.set(p[0],100*p[1]/caps.get(p[0]));
 }
 function mean(n){const v=Array.from({length:n},(_,i)=>days.get(midnight-i*DAY));return v.every(Number.isFinite)?v.reduce((a,b)=>a+b,0)/n:null}
 return {'7D':mean(7),'30D':mean(30)};
}
async function load(key,now){
 const results=[];
 for(let i=0;i<ids.length;i+=4){
  const batch=await Promise.all(ids.slice(i,i+4).map(async id=>{
   try{const url=new URL('https://pro-api.coingecko.com/api/v3/coins/'+id+'/market_chart');url.search=new URLSearchParams({vs_currency:'usd',days:'32',interval:'daily'});const r=await fetch(url,{headers:{'x-cg-pro-api-key':key},signal:AbortSignal.timeout(9000)});if(!r.ok)return {id,'7D':null,'30D':null};return {id,...turnover(await r.json(),now)}}catch{return {id,'7D':null,'30D':null}}
  }));results.push(...batch)
 }
 return {source:'CoinGecko',asOf:new Date(now).toISOString(),method:'Mean daily 24h volume divided by same-time market cap; complete aligned daily samples only',rows:results};
}
module.exports=async function(req,res){
 if(req.method!=='GET')return res.status(405).end();
 if(Object.keys(req.query||{}).length)return res.status(400).json({error:'Unexpected query parameters'});
 const key=process.env.COINGECKO_API_KEY;if(!key)return res.status(503).json({error:'Market provider not configured'});
 try{const now=Date.now();if(!cache||now-cache.at>=TTL){if(!inflight)inflight=load(key,now).then(body=>{if(body.rows.some(r=>Number.isFinite(r['7D'])||Number.isFinite(r['30D'])))cache={at:now,body};return body}).finally(()=>{inflight=null});const body=await inflight; if(!body.rows.some(r=>Number.isFinite(r['7D'])||Number.isFinite(r['30D'])))return res.status(502).json({error:'Historical volume unavailable'});res.setHeader('Cache-Control','public, s-maxage=3600, stale-while-revalidate=300');return res.status(200).json(body)}res.setHeader('Cache-Control','public, s-maxage=3600, stale-while-revalidate=300');return res.status(200).json(cache.body)}catch{return res.status(502).json({error:'Historical volume unavailable'})}
};
module.exports.turnover=turnover;
