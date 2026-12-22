/* Descriptive ranking, not a trading signal. Browser + Node testable. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.mfStandoutScore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const DAY=86400000, MARKET_AGE=300000, FUTURE=120000;
  const finite=Number.isFinite, clamp=x=>Math.max(0,Math.min(1,x));
  const fresh=(s,now,age)=>{const t=Date.parse(s);return finite(t)&&t<=now+FUTURE&&now-t<age};
  const byId=rows=>{
    if(!Array.isArray(rows))return null;
    const map=new Map();
    for(const row of rows){if(!row||typeof row.id!=='string'||map.has(row.id))return null;map.set(row.id,row)}
    return map;
  };
  function rank(priceRows,market,history,now=Date.now()){
    const rows=priceRows.filter(r=>r?.a?.[1]&&finite(r.z));
    const priceOnly=rows.slice().sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)||a.a[0].localeCompare(b.a[0]));
    const fallback=reason=>({mode:'price-only',reason,rows:priceOnly});
    // SOL + all nine tracked comparisons must be present: no mixed scoring of incomplete rows.
    if(rows.length!==9||new Set(rows.map(r=>r.a[1])).size!==9)return fallback('price coverage');
    const markets=byId(market?.markets),hist=byId(history?.rows);
    const priceDay=Date.parse(rows[0].last);
    if(!finite(priceDay)||rows.some(r=>r.last!==rows[0].last)||priceDay>now||now-priceDay>3*DAY)return fallback('closed-day price date');
    const midnight=Math.floor(now/DAY)*DAY, through=Date.parse(history?.sampleThrough);
    if(market?.source!=='CoinGecko'||!fresh(market.retrievedAt,now,MARKET_AGE)||market.missing?.length||markets?.size!==10)return fallback('live market data');
    if(history?.source!=='CoinGecko'||history.stale||!fresh(history.asOf,now,DAY)||hist?.size!==10||!finite(through)||through%DAY!==0||through>midnight||through<midnight-DAY)return fallback('turnover history');
    const scored=[];
    for(const row of rows){
      const m=markets.get(row.a[1]),h=hist.get(row.a[1]);
      if(!m||!fresh(m.updated,now,MARKET_AGE)||!finite(m.volume)||m.volume<0||!finite(m.cap)||m.cap<=0||!finite(h?.['7D'])||h['7D']<=0||!finite(h?.['30D'])||h['30D']<=0)return fallback('incomplete comparable turnover');
      const turnover=100*(m.volume/m.cap),base=Math.max(h['7D'],h['30D']),multiple=turnover/base;
      if(!finite(turnover)||!finite(multiple))return fallback('invalid turnover');
      const price=clamp(Math.abs(row.z)/3),volume=multiple>1?clamp(Math.log2(multiple)/2):0;
      scored.push({...row,turnover,base,multiple,price,volume,score:(price+volume)/2});
    }
    scored.sort((a,b)=>b.score-a.score||Math.abs(b.z)-Math.abs(a.z)||b.multiple-a.multiple||a.a[0].localeCompare(b.a[0]));
    return {mode:'combined',rows:scored,sampleThrough:history.sampleThrough,marketAsOf:market.retrievedAt};
  }
  return {rank};
});
