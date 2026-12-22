/* Dual Plasma Flow V1 — cached artwork + bounded 30 Hz particles, no network calls.
 * All paths signify observed 24h DEX dollar turnover on tracked top pools, not SOL transfers.
 * Canvas is inert and sits behind the existing glass and Sonar animations.
 */
(function(root,factory){
  const engine=factory();
  if(typeof module==="object"&&module.exports)module.exports=engine;
  if(typeof document==="undefined")return;
  root.DualPlasmaFlow=engine.mount(root,document);
})(typeof window!=="undefined"?window:globalThis,function(){
  "use strict";
  const symbols=["JUP","BONK","PYTH","HNT","PENGU","JTO","RAY","ORCA","DRIFT"];
  const TTL=45*60*1000;
  function pair(row,now=Date.now()){
    const b=row?.buyVolume24hUsd,s=row?.sellVolume24hUsd,at=Date.parse(row?.flowAsOf);
    const valid=Number.isFinite(b)&&b>=0&&Number.isFinite(s)&&s>=0&&Number.isInteger(row?.flowPools)&&row.flowPools>0&&row.flowPools===row.flowEligiblePools;
    if(!valid)return null;
    if(!Number.isFinite(at)||at>now+120000||now-at>=TTL)return null;
    return {buy:b,sell:s,at,pools:row.flowPools};
  }
  function normalize(rows,now=Date.now()){
    const pairs=symbols.map(symbol=>({symbol,pair:pair(rows?.[symbol],now)}));
    const max=Math.max(0,...pairs.flatMap(x=>x.pair?[x.pair.buy,x.pair.sell]:[]));
    const scale=value=>max>0&&value>0?Math.sqrt(value/max):0;
    return {max,coverage:pairs.filter(x=>x.pair).length,items:pairs.map(x=>({...x,buy:x.pair?scale(x.pair.buy):null,sell:x.pair?scale(x.pair.sell):null}))};
  }
  function mount(win,doc){
    let rows={},model=normalize(rows),orbit=null,base=null,motion=null,ctx=null,paths=[],sig="",pending=0,frame=0,last=0,until=0,expiry=0,renderCount=0,paintSamples=[],totalFrames=0;
    const reduced=win.matchMedia("(prefers-reduced-motion: reduce)");
    const disabled=(()=>{try{return new URLSearchParams(win.parent.location.search).get("flow")==="off"}catch{return false}})();
    const stage=doc.getElementById("stage");
    const resize=new ResizeObserver(()=>sync());
    const colors=[{rgb:"0,218,255",core:"#c6ffff"},{rgb:"255,21,183",core:"#ffe2f9"}];
    function legend(){return disabled?"24h DEX flow off":"24h DEX • cyan buy / magenta sell • "+model.coverage+"/9"+(model.coverage<9?" available":"");}
    function syncLegend(){
      const b=stage.querySelector(".breadth[data-base-legend]");
      if(!b)return;const text=b.dataset.baseLegend+"\n"+legend();
      if(b.textContent!==text)b.textContent=text;
      b.title="Bubble size and color: relative return vs SOL. Corona: daily Volume Aftershock. Breathing: Compression Sonar. Currents: 24h directional dollar volume from tracked Solana DEX pools only. Cyan outward buys; magenta inward sells. Shared square-root scaling. Not literal transfers between SOL and tokens.";
    }
    const validNow=()=>!disabled&&orbit?.isConnected&&stage.classList.contains("orbit-view")&&!doc.documentElement.classList.contains("mf-inactive")&&!doc.hidden;
    const animate=()=>validNow()&&!reduced.matches&&!stage.classList.contains("paused")&&paths.length>0;
    function stop(){if(frame)win.cancelAnimationFrame(frame);frame=0;last=0;}
    function makeCanvas(cls){const c=doc.createElement("canvas");c.className=cls;c.setAttribute("aria-hidden","true");c.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none";return c;}
    function bind(o){
      if(orbit===o)return;
      stop();resize.disconnect();base?.remove();motion?.remove();orbit=o;base=motion=null;sig="";
      if(!o)return;
      base=makeCanvas("dual-flow-glow");motion=makeCanvas("dual-flow-particles");o.prepend(motion);o.prepend(base);resize.observe(o);
    }
    function trace(g,pts){g.beginPath();for(let i=0;i<pts.length;i++){const [x,y]=pts[i];if(i)g.lineTo(x,y);else g.moveTo(x,y)}}
    function drawStatic(w,dpr){
      const started=performance.now();
      const width=Math.max(1,Math.round(w*dpr));
      for(const c of [base,motion]){if(c.width!==width)c.width=width;if(c.height!==width)c.height=width}
      const g=base.getContext("2d"),unit=Math.min(1.9,w/365),mid=w/2;
      ctx=motion.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,w);ctx.clearRect(0,0,w,w);paths=[];
      let k=0;
      for(const x of model.items){
        const b=orbit.querySelector('.bubble[data-asset="'+x.symbol+'"]');if(!b||!x.pair)continue;
        const dx=(Number(b.dataset.orbitX)-50)*w/100,dy=(Number(b.dataset.orbitY)-50)*w/100,len=Math.hypot(dx,dy);
        if(!Number.isFinite(len)||len<1)continue;
        const nx=-dy/len,ny=dx/len,ux=dx/len,uy=dy/len;
        const from=w*.105,to=Math.max(from+1,len-w*.034);
        [x.buy,x.sell].forEach((energy,side)=>{
          if(!Number.isFinite(energy)||energy<=0)return;
          const palette=colors[side],phase=k*.73+side*Math.PI;
          const weight=(.45+1.9*energy)*unit;
          let main=[];
          for(let filament=0;filament<3;filament++){
            const pts=[];
            for(let j=0;j<=48;j++){
              const f=j/48,long=from+(to-from)*f,env=Math.sin(f*Math.PI);
              const wave=w*(.006+.008*energy)*env*(Math.sin(f*10+phase+filament*.65)+.28*Math.sin(f*23-phase+filament));
              const spread=(side===0?1:-1)*w*.0035*env + (filament-1)*w*.003*env;
              const offset=wave+spread;
              pts.push([mid+ux*long+nx*offset,mid+uy*long+ny*offset]);
            }
            if(filament===0)main=pts;
            g.lineCap="round";g.lineJoin="round";
            for(const pass of [{width:weight*6.2,alpha:.045+.065*energy},{width:weight*3.1,alpha:.13+.13*energy},{width:weight*(filament===0?1.05:.48),alpha:.30+.61*energy}]){
              trace(g,pts);g.lineWidth=pass.width;g.strokeStyle="rgba("+palette.rgb+","+pass.alpha+")";g.stroke();
            }
            if(filament===0){trace(g,pts);g.lineWidth=Math.max(.35,weight*.33);g.globalAlpha=.28+.62*energy;g.strokeStyle=palette.core;g.stroke();g.globalAlpha=1;}
          }
          paths.push({pts:main,energy,side,phase,width:weight,symbol:x.symbol});
        });k++;
      }
      base.dataset.streams=String(paths.length);base.dataset.coverage=String(model.coverage);base.dataset.staticMs=(performance.now()-started).toFixed(2);base.dataset.renderCount=String(++renderCount);
    }
    function spark(g,x,y,r,p){
      // Two flat additive strokes, no per-frame blur, gradients, DOM or path reconstruction.
      g.globalAlpha=.16+.23*p.energy;g.fillStyle="rgb("+colors[p.side].rgb+")";g.beginPath();g.arc(x,y,r*2.6,0,Math.PI*2);g.fill();
      g.globalAlpha=.45+.52*p.energy;g.fillStyle=colors[p.side].core;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
    }
    function tick(now){
      frame=0;if(!animate()){stop();return}
      if(now-last>=32&&now>=until){
        const begin=performance.now();last=now;const w=motion.width/Math.min(1.5,win.devicePixelRatio||1);
        ctx.clearRect(0,0,w+1,w+1);ctx.globalCompositeOperation="lighter";
        for(const p of paths){
          for(let i=0;i<3;i++){
            let f=(now*.00024*(.65+.65*p.energy)+i/3+p.phase*.9)%1;if(p.side===1)f=1-f;
            const index=f*(p.pts.length-1),j=Math.min(p.pts.length-2,Math.floor(index)),v=index-j,x=p.pts[j][0]*(1-v)+p.pts[j+1][0]*v,y=p.pts[j][1]*(1-v)+p.pts[j+1][1]*v;
            spark(ctx,x,y,Math.max(.55,p.width*.52),p);
          }
        }
        ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
        const cost=performance.now()-begin;paintSamples.push(cost);if(paintSamples.length>120)paintSamples.shift();totalFrames++;
        if(totalFrames%30===0){const sorted=paintSamples.slice().sort((a,b)=>a-b);motion.dataset.paintP95=sorted[Math.floor((sorted.length-1)*.95)].toFixed(2);motion.dataset.frames=String(totalFrames);}
      }
      frame=win.requestAnimationFrame(tick);
    }
    function commit(){
      pending=0;model=normalize(rows);
      const show=stage.classList.contains("orbit-view")&&!disabled;
      const o=show?stage.querySelector(".orbit"):null;
      bind(o);syncLegend();
      if(!validNow()){stop();return}
      const w=o.clientWidth;if(w<1)return;
      const dpr=Math.min(1.5,win.devicePixelRatio||1);
      const next=JSON.stringify([w,dpr,model.items.map(x=>[x.symbol,x.buy,x.sell]),[...o.querySelectorAll(".bubble")].map(b=>[b.dataset.asset,b.dataset.orbitX,b.dataset.orbitY])]);
      if(next!==sig){sig=next;drawStatic(w,dpr);}
      if(animate()){if(!frame)frame=win.requestAnimationFrame(tick)}else{stop();if(ctx)ctx.clearRect(0,0,w,w);}
    }
    function sync(){if(!pending)pending=win.requestAnimationFrame(commit);}
    function setRows(next){rows=next||{};model=normalize(rows);clearTimeout(expiry);const dates=model.items.filter(x=>x.pair).map(x=>x.pair.at+TTL-Date.now());if(dates.length)expiry=setTimeout(sync,Math.max(1,Math.min(...dates)+30));sync();}
    doc.addEventListener("visibilitychange",sync);reduced.addEventListener?.("change",sync);
    doc.addEventListener("pointerdown",()=>{until=performance.now()+220},{passive:true,capture:true});
    doc.addEventListener("pointerup",()=>{until=performance.now()+180},{passive:true,capture:true});
    win.addEventListener("pagehide",()=>{stop();clearTimeout(expiry);resize.disconnect()});
    sync();
    return {sync,setRows,legend,pair:row=>pair(row)};
  }
  return {pair,normalize,mount,symbols,TTL};
});