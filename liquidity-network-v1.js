/* Liquidity Network V1 — real token-level USD reserves, no direction-of-funds claim. */
(function(root,factory){const e=factory();if(typeof module==="object"&&module.exports)module.exports=e;if(typeof document!=="undefined")root.LiquidityNetwork=e.mount(root,document)})(typeof window!=="undefined"?window:globalThis,function(){
"use strict";
const KEY="mf:liquidity-network:v1:solana-token-total-reserve",SCOPE="solana-token-total-reserve-v1",HOUR=3600000,TTL=45*60000,DAY=24*HOUR;
const symbols=["JUP","BONK","PYTH","HNT","PENGU","JTO","RAY","ORCA","DRIFT"];
const valid=(v)=>Number.isFinite(v)&&v>=0;
function point(row,now=Date.now()){const t=Date.parse(row?.liquidityAsOf);return row?.liquidityScope===SCOPE&&valid(row.liquidityUsd)&&Number.isFinite(t)&&t<=now+120000&&now-t<TTL?{t,v:row.liquidityUsd}:null}
function clean(history,now){return (Array.isArray(history)?history:[]).filter(p=>Number.isFinite(p?.t)&&valid(p?.v)&&p.t<=now+120000&&p.t>=now-32*DAY).sort((a,b)=>a.t-b.t).slice(-800)}
function record(history,p,now){const list=clean(history,now);if(!p)return list;const bucket=Math.floor(p.t/HOUR),last=list.find(x=>Math.floor(x.t/HOUR)===bucket);if(!last)list.push(p);else if(p.t>last.t){list[list.indexOf(last)]=p}return clean(list,now)}
function change(history,p,period){if(!p)return null;const days={"24H":1,"7D":7,"30D":30}[period];if(!days)return null;const target=p.t-days*DAY,tolerance=days===1?2*HOUR:days===7?12*HOUR:DAY;let best=null;for(const old of history||[]){if(!valid(old.v)||old.v===0||!Number.isFinite(old.t)||Math.abs(old.t-target)>tolerance)continue;if(!best||Math.abs(old.t-target)<Math.abs(best.t-target))best=old}return best?{pct:100*(p.v/best.v-1),from:best.t,to:p.t}:null}
function ratio(value,cap){return valid(value)&&Number.isFinite(cap)&&cap>0?100*value/cap:null}
function volumeHue(v){return valid(v)?Math.round(265-85*Math.min(1,Math.sqrt(v/50))):null}
function load(storage){try{const h=JSON.parse(storage.getItem(KEY));return h&&typeof h==="object"?h:{}}catch{return {}}}
function mount(win,doc){
let stored;try{stored=win.localStorage}catch{}let history=load(stored),rows={},market=null,period="24H",enabled=true,orbit=null,base=null,motion=null,ctx=null,paths=[],sig="",pending=0,frame=0,last=0,until=0,expire=0,samples=[],count=0,staticCount=0;
const stage=doc.getElementById("stage"),reduced=win.matchMedia("(prefers-reduced-motion: reduce)"),resize=new ResizeObserver(()=>sync());
const off=(()=>{try{return new URLSearchParams(win.parent.location.search).get("liquidity")==="off"}catch{return false}})();
function get(symbol){const p=point(rows[symbol]),m=market&&Date.now()-market.at<3600000?market.rows?.find(r=>r.n===symbol):null;return {p,liquidity:ratio(p?.v,m?.cap),volume:valid(m?.vol)?m.vol:null,change:change(history[symbol],p,period)}}
function legend(){const metrics=symbols.map(get);return "Corona: "+period+" liquidity change "+metrics.filter(x=>x.change).length+"/9 · Currents: reserve/cap "+metrics.filter(x=>x.liquidity!==null).length+"/9"}
function applyBubble(b,a,m=market,p=period,on=enabled){market=m;period=p;const active=on&&a.n!=="SOL";b.classList.toggle("liquidity-network",active);if(!active)return;const x=get(a.n),h=volumeHue(x.volume),c=x.change?.pct??null;
const key=[h,c,period].join(":");if(b.dataset.liquidityKey===key)return;b.dataset.liquidityKey=key;
b.dataset.liquidityVolume=h===null?"unavailable":String(x.volume);b.dataset.liquidityChange=c===null?"unavailable":String(c);
b.classList.toggle("liq-volume-missing",h===null);if(h!==null)b.style.setProperty("--liq-hue",String(h));
b.classList.toggle("liq-change-up",c!==null&&c>0);b.classList.toggle("liq-change-down",c!==null&&c<0);b.classList.toggle("liq-change-known",c!==null&&c!==0);
b.style.setProperty("--liq-strength",String(c===null?0:Math.min(1,Math.sqrt(Math.abs(c)/30))));
}
function setRows(next){rows=next||{};const now=Date.now();for(const s of symbols)history[s]=record(history[s],point(rows[s],now),now);try{stored.setItem(KEY,JSON.stringify(history))}catch{}clearTimeout(expire);const times=symbols.map(s=>point(rows[s],now)).filter(Boolean).map(p=>p.t+TTL-now);if(times.length)expire=setTimeout(()=>sync(),Math.min(...times)+100);sync();}
function canvas(cls){const c=doc.createElement("canvas");c.className=cls;c.setAttribute("aria-hidden","true");c.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0";return c}
function stop(){if(frame)win.cancelAnimationFrame(frame);frame=0;last=0}
function bind(o){if(o===orbit)return;stop();resize.disconnect();base?.remove();motion?.remove();orbit=o;base=motion=null;sig="";if(o){base=canvas("liquidity-current");motion=canvas("liquidity-sparks");o.prepend(motion);o.prepend(base);resize.observe(o)}}
function validNow(){return !off&&enabled&&orbit?.isConnected&&stage.classList.contains("orbit-view")&&!doc.hidden&&!doc.documentElement.classList.contains("mf-inactive")}
function trace(g,pts){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))}
function draw(w,dpr,items){const begin=performance.now(),n=Math.max(1,Math.round(w*dpr));for(const c of [base,motion]){if(c.width!==n)c.width=n;if(c.height!==n)c.height=n}const g=base.getContext("2d");ctx=motion.getContext("2d");for(const c of [g,ctx]){c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,w)}paths=[];const max=Math.max(0,...items.map(x=>x.liquidity??0)),mid=w/2;
g.lineCap="round";g.lineJoin="round";for(const [k,x] of items.entries()){if(!(x.liquidity>0)||!max)continue;const b=orbit.querySelector('.bubble[data-asset="'+x.symbol+'"]');if(!b)continue;const dx=(Number(b.dataset.orbitX)-50)*w/100,dy=(Number(b.dataset.orbitY)-50)*w/100,len=Math.hypot(dx,dy);if(!Number.isFinite(len)||len<1)continue;const e=Math.sqrt(x.liquidity/max),weight=(.55+2.1*e)*w/365,ux=dx/len,uy=dy/len;let main;
for(let f=0;f<3;f++){const pts=[];for(let j=0;j<=32;j++){const t=j/32,long=w*.105+(len-w*.035-w*.105)*t,off=Math.sin(t*Math.PI)*w*(.009+.008*e)*(Math.sin(t*16+k+f*2.094)+.22*Math.sin(t*31+k));pts.push([mid+ux*long-uy*off,mid+uy*long+ux*off])}if(!f)main=pts;for(const [width,alpha,color] of [[weight*3.5,.08+.13*e,"145,91,255"],[weight*(f===0?1:.56),.28+.58*e,"180,151,255"],[weight*.32,.33+.55*e,"247,239,255"]]){trace(g,pts);g.lineWidth=Math.max(.3,width);g.strokeStyle="rgba("+color+","+alpha+")";g.stroke()}}
paths.push({pts:main,e,weight,k})}
base.dataset.streams=String(paths.length);base.dataset.staticMs=(performance.now()-begin).toFixed(2);base.dataset.renderCount=String(++staticCount);
}
function animate(){return validNow()&&!reduced.matches&&!stage.classList.contains("paused")&&paths.length>0}
function tick(t){frame=0;if(!animate()){stop();return}if(t-last>=33&&t>=until){const start=performance.now();last=t;ctx.clearRect(0,0,motion.width,motion.height);ctx.fillStyle="#f3eaff";for(const p of paths){for(let i=0;i<2;i++){const f=(t*.00025*(.6+p.e*.6)+i*.5+p.k*.13)%1,j=f*(p.pts.length-1),n=Math.floor(j),v=j-n,a=p.pts[n],b=p.pts[Math.min(n+1,p.pts.length-1)];ctx.globalAlpha=.32+.6*p.e;ctx.beginPath();ctx.arc(a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v,Math.max(.6,p.weight*.55),0,Math.PI*2);ctx.fill()}}ctx.globalAlpha=1;samples.push(performance.now()-start);if(samples.length>120)samples.shift();if(++count%30===0){const sorted=samples.slice().sort((a,b)=>a-b);motion.dataset.paintP95=sorted[Math.floor((sorted.length-1)*.95)].toFixed(2)}}frame=win.requestAnimationFrame(tick)}
function commit(){pending=0;bind(enabled?stage.querySelector(".orbit"):null);const breadth=stage.querySelector(".breadth[data-base-legend]");if(breadth&&enabled){const t=breadth.dataset.baseLegend+"\n"+legend();if(breadth.textContent!==t)breadth.textContent=t;breadth.title="24h turnover uses global trading volume / market cap. Currents show Solana token total reserve / market cap, not SOL transfers. Corona is signed USD reserve change from matched local snapshots; price moves can change USD reserves."}if(!validNow()){stop();return}const items=symbols.map(symbol=>({symbol,...get(symbol)}));for(const b of orbit.querySelectorAll(".bubble"))applyBubble(b,{n:b.dataset.asset});const w=orbit.clientWidth,dpr=Math.min(1.5,win.devicePixelRatio||1);if(w<1)return;const next=JSON.stringify([w,dpr,items.map(x=>x.liquidity),[...orbit.querySelectorAll(".bubble")].map(b=>[b.dataset.orbitX,b.dataset.orbitY])]);if(next!==sig){sig=next;draw(w,dpr,items)}if(animate()){if(!frame)frame=win.requestAnimationFrame(tick)}else{stop();ctx?.clearRect(0,0,motion.width,motion.height)}}
function sync(m,p,on){if(m!==undefined)market=m;if(p!==undefined)period=p;if(on!==undefined)enabled=on;if(!pending)pending=win.requestAnimationFrame(commit)}
doc.addEventListener("visibilitychange",()=>sync());reduced.addEventListener?.("change",()=>sync());doc.addEventListener("pointerdown",()=>{until=performance.now()+220},{passive:true,capture:true});doc.addEventListener("pointerup",()=>{until=performance.now()+180},{passive:true,capture:true});win.addEventListener("pagehide",()=>{stop();resize.disconnect();clearTimeout(expire)});sync();return {sync,setRows,applyBubble,get,legend};
}
return {point,record,change,ratio,volumeHue,load,mount,KEY,SCOPE,TTL,DAY};
});
