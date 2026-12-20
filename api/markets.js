const {createGuard}=require('../lib/api-guard.cjs');
const guard=createGuard({ttl:60000,maxKeys:1,maxLoads:4});
const ids = ['solana','jupiter-exchange-solana','bonk','raydium','pyth-network','pudgy-penguins','jito-governance-token','orca','helium','drift-protocol'];
module.exports = async function(req,res) {
 if(req.method !== 'GET') return res.status(405).end();
 if(Object.keys(req.query||{}).length)return res.status(400).json({error:'Unexpected query parameters'});
 const key=process.env.COINGECKO_API_KEY;
 if(!key) return res.status(503).json({error:'Server API key not configured'});
 try {
 const body=await guard.get('markets',async()=>{
 const url=new URL('https://pro-api.coingecko.com/api/v3/coins/markets');
 url.search=new URLSearchParams({vs_currency:'usd',ids:ids.join(','),per_page:'50',price_change_percentage:'24h,7d,30d'});
 const response=await fetch(url,{headers:{'x-cg-pro-api-key':key},signal:AbortSignal.timeout(10000)});
 if(!response.ok){const e=new Error('Market provider request failed');e.providerStatus=response.status;throw e;}
 const rows=await response.json();
 if(!Array.isArray(rows)) throw new Error('Invalid response');
 return {source:'CoinGecko',retrievedAt:new Date().toISOString(),missing:ids.filter(id=>!rows.some(r=>r.id===id)),markets:rows.map(r=>({id:r.id,name:r.name,symbol:r.symbol,image:r.image,price:r.current_price,cap:r.market_cap,volume:r.total_volume,change:r.price_change_percentage_24h,updated:r.last_updated,
 // Same field names as CoinGecko for the Discovery Radar (discovery-radar.html), which reads them as in its V154 design.
 market_cap:r.market_cap,total_volume:r.total_volume,price_change_percentage_24h_in_currency:r.price_change_percentage_24h_in_currency,price_change_percentage_7d_in_currency:r.price_change_percentage_7d_in_currency,price_change_percentage_30d_in_currency:r.price_change_percentage_30d_in_currency}))};});
 res.setHeader('Cache-Control',body.missing.length===0&&body.markets.length===ids.length&&body.markets.every(m=>Number.isFinite(m.price))?'public, max-age=15, s-maxage=60, stale-while-revalidate=60':'public, s-maxage=60, stale-while-revalidate=60');return res.status(200).json(body);
 } catch(e){if(e.localLimit){res.setHeader('Retry-After','60');return res.status(429).json({error:'Temporarily busy'});}return res.status(502).json({error:'Market data unavailable',providerStatus:e.providerStatus});}
};