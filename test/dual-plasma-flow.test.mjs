import {test} from "node:test";
import assert from "node:assert/strict";
import {parseOnchainToken} from "../lib/onchain.mjs";
import Flow from "../dual-plasma-flow-v1.js";
const mint="MINT",id="solana_MINT",other="solana_OTHER";
const pool=(address,base,quote,buy,sell)=>({type:"pool",id:"solana_"+address,attributes:{address,buy_volume_usd:{h24:buy},sell_volume_usd:{h24:sell},transactions:{h24:{buys:10,sells:20}}},relationships:{base_token:{data:{id:base}},quote_token:{data:{id:quote}}}});
const body=(...included)=>({data:{type:"token",id,attributes:{}},included});
test("directional USD sums base and reversed quote, deduplicates addresses and excludes unrelated pools",()=>{
 const p=pool("A",id,other,"100","20"),q=pool("B",other,id,"80","30"),r=pool("C",other,"solana_OTHER2","1000","1000");
 const result=parseOnchainToken(body(p,q,p,r),mint);
 assert.equal(result.buyVolume24hUsd,130);assert.equal(result.sellVolume24hUsd,100);assert.equal(result.flowPools,2);assert.equal(result.flowEligiblePools,2);
});
test("missing directional USD never inferred from trade count or partial coverage",()=>{
 const result=parseOnchainToken(body(pool("A",id,other,"100","20"),pool("B",id,other,null,"30")),mint);
 assert.equal(result.buyVolume24hUsd,null);assert.equal(result.sellVolume24hUsd,null);assert.equal(result.flowPools,1);assert.equal(result.flowEligiblePools,2);
});
test("zero is valid and negative data is rejected; baseline disabled",()=>{
 const zero=parseOnchainToken(body(pool("A",id,other,0,0)),mint);assert.equal(zero.buyVolume24hUsd,0);assert.equal(zero.sellVolume24hUsd,0);
 assert.equal(parseOnchainToken(body(pool("A",id,other,-1,2)),mint).buyVolume24hUsd,null);
 assert.equal(parseOnchainToken(body(pool("A",id,other,10,10)),mint,{countTrades:false}).buyVolume24hUsd,null);
});
test("one shared scale retains magnitude and buy/sell ratio, no flow for missing or stale",()=>{
 const now=Date.now(),row=(buy,sell,offset=0)=>({buyVolume24hUsd:buy,sellVolume24hUsd:sell,flowPools:2,flowEligiblePools:2,flowAsOf:new Date(now-offset).toISOString()});
 const result=Flow.normalize({JUP:row(100,25),BONK:row(0,100),RAY:row(1000,1000,Flow.TTL+1),PYTH:{...row(200,200),flowPools:1}},now);
 assert.equal(result.coverage,2);assert.equal(result.max,100);const j=result.items.find(x=>x.symbol==="JUP"),b=result.items.find(x=>x.symbol==="BONK");
 assert.equal(j.buy,1);assert.equal(j.sell,.5);assert.equal(b.buy,0);assert.equal(b.sell,1);assert.equal(result.items.find(x=>x.symbol==="RAY").buy,null);assert.equal(result.items.find(x=>x.symbol==="PYTH").sell,null);
});
