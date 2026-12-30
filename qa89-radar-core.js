
    // Polar coordinates in tenths of a percent, clockwise from Jupiter.
    // Keep the main highlights in the gaps between the expanding bubbles.
    function drawLighting(orbit) {
      const layer = document.createElement("div");
      layer.className = "lighting";
      layer.setAttribute("aria-hidden", "true");
      const palette = { cyan: "0 244 255", pink: "255 15 194", violet: "130 27 255", blue: "75 166 255" };
      // Bearing, radius, spread, hue. Optional signed lap time gives a full orbit.
      const lights = [
        [318, 480, 115, "pink"],
        [329, 480, 108, "violet"],
        [326, 447, 91, "violet"],
        [341, 392, 95, "cyan"],
        [305, 480, 91, "pink"],
        [291, 447, 71, "pink"],
        [23, 447, 100, "blue"],
        [39, 480, 69, "pink"],
        [60, 447, 99, "cyan"],
        [101, 480, 87, "cyan"],
        [121, 480, 62, "blue"],
        [140, 480, 129, "pink"],
        [145, 447, 78, "violet"],
        [167, 447, 146, "cyan"],
        [180, 480, 103, "cyan"],
        [212, 447, 101, "violet"],
        [218, 480, 139, "violet"],
        [238, 480, 116, "pink"],
        [261, 480, 84, "pink"],
        [21, 209, 118, "cyan"],
        [314, 209, 74, "pink"],
        [101, 256, 55, "cyan"],
        [214, 236, 62, "pink"],
        [180, 346, 73, "violet"],
        [19, 346, 99, "violet"],
        [73, 209, 79, "violet"],
        [139, 304, 120, "violet"],
        [259, 304, 114, "violet"],
        [282, 171, 49, "violet", 76],
        [155, 209, 56, "blue", -104],
        [341, 236, 46, "pink", 133],
        [61, 256, 65, "cyan", -89],
        [236, 304, 59, "pink", 156],
        [88, 346, 60, "cyan", -126],
        [304, 392, 58, "violet", 181],
        [202, 447, 75, "pink", -162],
        [12, 480, 78, "blue", 209],
      ];
      const rad = Math.PI / 180;
      // Keep the previous inclinations as invisible motion paths.
      const lanes = new Map();
      const geometry = {
        392: "translate(-0.7%, 1.5%) skewX(-4deg) scale(1.029, .965)",
        447: "translate(0.9%, -0.6%) skewX(4.8deg) scale(1.01, .975)",
        480: "translate(-0.7%, 0.9%) skewX(-4.5deg) scale(.962, .988)"
      };
      for (const [r, transform] of Object.entries(geometry)) {
        const lane = document.createElement("div");
        lane.className = "edge-lane";
        lane.style.transform = transform;
        layer.append(lane);
        lanes.set(Number(r), lane);
      }
      lights.forEach(([a, r, w, hue, lap], i) => {
        const flare = document.createElement("div");
        flare.className = lap ? "glider" : "flare";
        flare.style.cssText = `
          width:${w / 10}%; --light:${palette[hue]}; --bearing:${a}deg;
          --radius:${-100 * r / w}%`;
        if (lap) {
          flare.style.setProperty("--lap", Math.abs(lap) * 2.35 + "s");
          flare.style.setProperty("--spin", lap > 0 ? "normal" : "reverse");
          flare.style.setProperty("--time", 10.5 + (i * 1.47) % 4 + "s");
          flare.style.setProperty("--offset", -((i * 4.21 + 1.3) % 16) + "s");
        } else {
          // Stagger both direction and phase so adjacent lights move independently.
          const travel = r >= 300 && r < 400 ? 19 : 25 + (i * 7) % 15;
          const drift = 22 + (i * 1.77) % 7;
          flare.style.setProperty("--swing", (i % 2 ? -1 : 1) * travel / r / rad + "deg");
          flare.style.setProperty("--drift", drift + "s");
          flare.style.setProperty("--phase", -((i * .407 + .26) % 1) * drift + "s");
        }
        const body = document.createElement("i");
        const shape = (i + Math.floor(i / 5)) % 3;
        body.style.setProperty("--shape", shape * 50 + "%");
        if (!lap && w >= 100) {
          const secondary = { cyan: "blue", pink: "violet", blue: "cyan", violet: "pink" }[hue];
          const wisp = document.createElement("span");
          wisp.className = "wisp";
          wisp.style.setProperty("--shape", ((shape + 1) % 3) * 50 + "%");
          wisp.style.setProperty("--light", palette[secondary]);
          wisp.style.setProperty("--billow", (14 + i % 6) + "s");
          body.append(wisp);
        }
        flare.append(body);
        (lanes.get(r) || layer).append(flare);
      });
      orbit.append(layer);
    }

    const $ = (id) => document.getElementById(id),
      ids = {
        SOL: "solana",
        JUP: "jupiter-exchange-solana",
        BONK: "bonk",
        PYTH: "pyth-network",
        HNT: "helium",
        PENGU: "pudgy-penguins",
        JTO: "jito-governance-token",
        RAY: "raydium",
        ORCA: "orca",
        DRIFT: "drift-protocol",
      },
      sample = [0, -0.56, -1.19, -0.08, -1.24, -1.61, -1.19, -1.08, -2.29, -2.68];
    // The panoramic Orbit of radar-orbit.js replaces the circular one. Without it, everything below works as before.
    const panorama = !!window.mfOrbitView;
    let paused = false,
      snapshot = false;
    let data = Object.keys(ids).map((n, i) => ({ n, v: null, logo: "", vol: null })),
      view = "Orbit",
      metric = "vs SOL",
      period = "24H",
      selected = "SOL",
      live = false;
    const periods = { "24H": "24h", "7D": "7d", "30D": "30d" },
      fmt = (v) => (Number.isFinite(v) ? (v > 0 ? "+" : "") + v.toFixed(2) + (snapshot ? "σ" : "%") : "—"),
      fmtVolume = (v) => Number.isFinite(v) ? v.toFixed(2) + "%" : "—",
      fmtRadar = (v) => !snapshot && metric === "Volume activity" ? fmtVolume(v) : fmt(v),
      esc = (s) => String(s).replace(/[&<>"']/g, "");
    // QA23: keep one instance of each view; never reparent resident textures.
    let orbitBuilds=0,orbitReuses=0,rasterWorkerStarts=0,qa23SceneReuses=0,qa23OrbitKey="",qa23SpectrumKey="",qa23SonarRevision=0;
    let qa23LastView=null,qa23VolumePrepared=0,qa23MaskState="waiting",qa23MaskImage=null,qa23IdleTicket=0;
    function coronaLayers(selector=".symmetric-corona"){return [...$("stage").querySelectorAll(selector)]}
    function getScene(stage,name){
      let scene=stage.querySelector(".qa23-"+name);
      if(!scene){scene=document.createElement("div");scene.className="qa23-scene qa23-"+name;stage.append(scene)}
      return scene;
    }
    function showScene(stage,view){
      stage.classList.add("qa23-scenes");
      for(const name of ["orbit","spectrum"]){
        const scene=getScene(stage,name),active=name===view.toLowerCase();
        setAttrIfChanged(scene,"aria-hidden",String(!active));
        if(scene.inert!==!active)scene.inert=!active;
      }
      if(qa23LastView!==view){
        if(view==="Orbit"&&stage.querySelector(".orbit"))orbitReuses++;
        qa23LastView=view;
      }
      return getScene(stage,view.toLowerCase());
    }
    function qa23VisualKey(){
      return JSON.stringify([metric,period,snapshot,symmetricStyle,selected,qa23SonarRevision,rasterEpoch,metric==="Volume activity"?[volumeLoading,volumeFailed,!!volumeHistory]:null,
        data.map(a=>[a.n,a.logo,a.v,a.own?.[period],metric==="Volume activity"?a.vol:null])]);
    }
    // QA28: all three periods share the exact tone and turnover calculation.
    const qa28VolumeMemo=new Map(),qa28VolumeLimit=96;
    let qa28VolumeComputed=0,qa28VolumeHits=0;
    function qa28VolumeState(a){
      const known=Number.isFinite(a.vol)&&a.vol>=0,percent=known?a.vol:0;
      const tone=a.n==="SOL"?"anchor":!Number.isFinite(a.v)||a.v===0?"neutral":a.v<0?"negative":"positive";
      const key=tone+":"+(known?percent:"missing");
      if(qa28VolumeMemo.has(key)){const state=qa28VolumeMemo.get(key);qa28VolumeMemo.delete(key);qa28VolumeMemo.set(key,state);qa28VolumeHits++;return state}
      const intensity=Math.min(1,percent/50);
      const palettes=tone==="anchor"?[[57,19,133],[213,117,255]]:tone==="neutral"?[[43,39,100],[172,157,255]]:tone==="negative"?[[151,0,35],[255,34,205]]:[[19,47,204],[0,245,255]];
      const mix=(a,b)=>a.map((c,i)=>Math.round(c+(b[i]-c)*intensity)).join(",");
      const state={key,tone,rgb:mix(palettes[0],palettes[1]),light:String(.52+.48*intensity),fill:String(.22+.63*intensity)};
      if(qa28VolumeMemo.size>=qa28VolumeLimit)qa28VolumeMemo.delete(qa28VolumeMemo.keys().next().value);
      qa28VolumeMemo.set(key,state);qa28VolumeComputed++;return state;
    }
    function qa23PrepareVolume(b,a){
      const state=qa35PreparedState(a);
      if(b.dataset.qa23VolumeKey===state.key)return state;
      b.dataset.qa23VolumeKey=state.key;
      // Keep inherited custom-property invalidation within the small cloud subtree.
      const cloud=qa35CloudTarget(b);
      setStyleIfChanged(cloud,"--plasma-diameter","100%");
      setStyleIfChanged(cloud,"--volume-rgb",state.rgb);
      setStyleIfChanged(cloud,"--volume-light",state.light);
      setStyleIfChanged(cloud,"--volume-fill",state.fill);
      if(b.dataset.plasmaTone!==state.tone)b.dataset.plasmaTone=state.tone;
      qa23VolumePrepared++;return state;
    }
    let qa28WarmMarket=null,qa28WarmHistory=null;
    const qa35PeriodStates=new Map(),qa35Clouds=new WeakMap();
    function qa35CloudTarget(b){
      if(!qa35Instant&&!qa48ScopedCloud)return b;
      let cloud=qa35Clouds.get(b);
      if(!cloud){cloud=b.querySelector(".turnover-cloud");if(cloud)qa35Clouds.set(b,cloud)}
      return cloud||b;
    }
    function qa35PreparedState(a){
      if(!(qa35Instant||qa50Shared)||snapshot||qa28WarmMarket!==market||qa28WarmHistory!==volumeHistory)return qa28VolumeState(a);
      const cached=qa35PeriodStates.get(period)?.get(a.n);
      // Compare exact input incl null and zero before reuse.
      return cached&&cached.v===a.v&&cached.vol===a.vol?cached.state:qa28VolumeState(a);
    }
    function qa28WarmVolumeStates(){
      if(!market||snapshot||(qa28WarmMarket===market&&qa28WarmHistory===volumeHistory))return;
      qa28WarmMarket=market;qa28WarmHistory=volumeHistory;
      qa35PeriodStates.clear();
      for(const p of Object.keys(periods)){
        const states=new Map();
        for(const row of market.rows){
          const a={n:row.n,v:row[p],vol:p==="24H"?row.vol:volumeHistory?.rows.get(ids[row.n])?.[p]??null};
          const state=qa28VolumeState(a);states.set(row.n,{v:a.v,vol:a.vol,state});
        }
        if(qa35Instant||qa50Shared)qa35PeriodStates.set(p,states);
      }
    }
    // Opt-in native-sized shared lossless alpha-mask experiment; original SVG remains
    // default until Nicholas verifies appearance and latency on both mobile browsers.
    let qa28NativeMask=false,qa28MaskURL=null,qa28MaskSource=null,qa28MaskSize=0,qa28MaskGeneration=0,qa28MaskBusy=false;
    let qa30PrebuiltMask=false,qa30GpuHint=false,qa30MaskFailed=false,qa30MaskTimer=0;
    function qa30Param(k){try{const l=window.parent!==window?window.parent.location:location;return new URLSearchParams(l.hash.slice(1)).get(k)??new URLSearchParams(l.search).get(k)}catch{return null}}
    // QA50: one native alpha texture can serve every exact RGB and timeframe.
    // Explicit native/legacy controls keep the comparable QA50 renderer available.
    const qa50Shared=qa30Param("volumeMask")===null&&
      (qa30Param("plasma")==="shared"||(qa30Param("plasma")===null&&matchMedia("(pointer:coarse)").matches))&&
      !!window.CSS&&(CSS.supports("mask-image","url(x)")||CSS.supports("-webkit-mask-image","url(x)"));
    let qa50SharedImage=null,qa50SharedReadyMs=null;
    const qa49Native=!qa50Shared&&qa30Param("plasma")!=="legacy"&&qa30Param("plasma")!=="shared"&&qa30Param("volumeMask")===null&&
      !!window.Worker&&!!window.OffscreenCanvas&&(qa30Param("plasma")==="native"||
      (matchMedia("(pointer:coarse)").matches&&(navigator.deviceMemory??0)>=4));
    qa30PrebuiltMask=qa50Shared||qa49Native||qa30Param("volumeMask")==="prebuilt";
    qa28NativeMask=qa30PrebuiltMask||qa30Param("volumeMask")==="png";
    qa30GpuHint=qa30Param("gpu")==="1"||(qa30Param("gpu")!=="0"&&matchMedia("(pointer:coarse)").matches&&(navigator.deviceMemory??4)>=4);
    const qa48ScopedCloud=qa30Param("cloudScope")!=="legacy";
    // QA89: default to the original QA76 shared-alpha CSS fallback observed on Android.
    // Experimental renderers require explicit opt-in; existing button path remains unchanged.
    const qa77Resident=qa50Shared&&qa30Param("resident")==="1"&&qa30Param("directGL")!=="1"&&qa30Param("plasmaGPU")===null&&qa30Param("directVolume")!=="1";
    const qa78Pixi=qa77Resident&&qa30Param("pixi")!=="0"&&!!window.WebGL2RenderingContext;
    const qa35Instant=qa30PrebuiltMask&&(qa77Resident||qa49Native||qa30Param("instantVolume")==="1");
    const qa36Precision=qa30Param("precision75")==="1";
    const qa75Input=qa30Param("input75")!=="0";
    const qa36Composite=qa36Precision&&qa35Instant&&qa30Param("composite")==="1";
    const qa38Direct=qa30Param("directVolume")==="1"&&qa30PrebuiltMask;
    const qa73GPU=!qa38Direct&&qa50Shared&&qa30Param("directGL")==="0"&&qa30Param("plasmaGPU")==="1"&&!!window.Worker&&!!window.OffscreenCanvas&&typeof HTMLCanvasElement.prototype.transferControlToOffscreen==="function";
    const qa74DirectGL=!qa77Resident&&!qa38Direct&&qa50Shared&&qa30Param("directGL")==="1"&&qa30Param("plasmaGPU")!=="0"&&!!window.WebGL2RenderingContext;
    const qa37CanvasEnabled=(qa74DirectGL||qa73GPU||qa38Direct||qa30Param("canvasVolume")==="1")&&qa30PrebuiltMask;
    document.documentElement.classList.toggle("qa36-precision",qa36Precision);
    document.documentElement.classList.toggle("qa75-input",qa75Input);
    document.documentElement.classList.toggle("qa36-composite",qa36Composite);
    const qa31TintEnabled=(qa77Resident||!qa50Shared)&&qa30PrebuiltMask&&(qa35Instant||qa30Param("tint")==="1");
    const qa31StrictIdle=qa30Param("idle")!=="legacy";
    const qa31LiveOverlay=qa30Param("overlay")==="live";
    document.documentElement.classList.toggle("qa30-gpu-hint",qa30GpuHint);
    const qa31TintCache=new Map(),qa31TintLimit=(qa77Resident?40:qa49Native?48:qa35Instant?40:32)*1024*1024,qa31TintMax=30;
    let qa35TintMarket=null,qa35TintHistory=null,qa35TintSize=0;
    let qa31TintBytes=0,qa31TintWorker=null,qa31TintGeneration=0,qa31TintJob=0,qa31TintBusy=false,qa31TintFailed=false,qa31TintTimer=0,qa31TintPending=null,qa31TintRequested=null;
    function qa31ClearTint(){
      qa35TintMarket=qa35TintHistory=null;qa35TintSize=0;
      qa31TintGeneration++;qa31TintBusy=false;qa31TintFailed=false;clearTimeout(qa31TintTimer);
      if(qa31TintWorker){qa31TintWorker.terminate();qa31TintWorker=null}
      if(qa31TintPending){URL.revokeObjectURL(qa31TintPending);qa31TintPending=null}
      for(const b of document.querySelectorAll("[data-qa31-tint]")){b.removeAttribute("data-qa31-tint");qa35CloudTarget(b).style.removeProperty("--qa31-tint-image");delete b.dataset.qa35TintRgb}
      for(const x of qa31TintCache.values())URL.revokeObjectURL(x.url);
      qa31TintCache.clear();qa31TintBytes=0;qa31TintRequested=null;
    }
    function qa31TintColors(){
      if(!market||snapshot)return [];
      const colors=new Set(),order=[period,...Object.keys(periods).filter(x=>x!==period)];
      for(const p of order)for(const row of market.rows){
        const v=p==="24H"?row.vol:volumeHistory?.rows.get(ids[row.n])?.[p]??null;
        if(!Number.isFinite(v)||v<=0)continue;
        colors.add(qa28VolumeState({n:row.n,v:row[p],vol:v}).rgb);
      }return [...colors];
    }
    function qa31QueueTint(){
      if(qa78Pixi&&!qa78Failure)return;
      if((qa37CanvasEnabled&&qa37Worker&&qa37Ready&&qa37Ack===qa37Revision&&qa37Signature!=="inactive")||!qa31TintEnabled||qa31TintFailed||qa31TintBusy||!qa28MaskURL||!qa28MaskSize||!window.Worker||!window.OffscreenCanvas||!market||snapshot||view!=="Orbit"||document.hidden||document.documentElement.classList.contains("mf-inactive"))return;
      const size=qa28MaskSize,bytes=size*size*4;
      if(qa35Instant&&qa35TintMarket===market&&qa35TintHistory===volumeHistory&&qa35TintSize===size)return;
      if(!qa35Instant&&(qa31TintCache.size>=qa31TintMax||qa31TintBytes+bytes>=qa31TintLimit))return;
      qa31TintBusy=true;
      const generation=qa31TintGeneration,src=qa28MaskURL;
      const current=()=>generation===qa31TintGeneration&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive")&&view==="Orbit"&&!snapshot;
      const stop=()=>{if(generation===qa31TintGeneration){clearTimeout(qa31TintTimer);qa31TintBusy=false}};
      const fail=()=>{if(generation!==qa31TintGeneration)return;stop();qa31TintFailed=true;if(qa31TintWorker){qa31TintWorker.terminate();qa31TintWorker=null}};
      const dispatch=()=>{
        if(!current()){stop();return}
        if(qa35Instant)qa28WarmVolumeStates();
        const wanted=qa31TintColors();
        if(qa35Instant){
          const active=new Set([...document.querySelectorAll("[data-qa31-tint]")].map(b=>b.dataset.qa35TintRgb));
          for(const [key,item] of qa31TintCache)if(!wanted.includes(key)&&!active.has(key)){
            URL.revokeObjectURL(item.url);qa31TintBytes-=item.bytes;qa31TintCache.delete(key);
          }
        }
        const rgb=wanted.find(c=>!qa31TintCache.has(c));
        if(!rgb||qa31TintCache.size>=qa31TintMax||qa31TintBytes+bytes>=qa31TintLimit){
          stop();if(qa31TintWorker){qa31TintWorker.terminate();qa31TintWorker=null}
          if(qa35Instant){qa35TintMarket=market;qa35TintHistory=volumeHistory;qa35TintSize=size;qa33SchedulePerf()}
          return
        }
        try{
          if(!qa31TintWorker)qa31TintWorker=new Worker("/qa31-tint-worker.js");
          const w=qa31TintWorker,id=++qa31TintJob;
          qa31TintRequested=rgb;qa31TintTimer=setTimeout(fail,8000);
          w.onerror=fail;
          w.onmessage=({data:m})=>{
            if(generation!==qa31TintGeneration||m?.id!==id)return;
            clearTimeout(qa31TintTimer);
            if(!current()){stop();return}
            if(m.error||m.rgb!==rgb||m.size!==size||!(m.blob instanceof Blob)||m.blob.type!=="image/png"){fail();return}
            if(qa31TintBytes+bytes+m.blob.size>qa31TintLimit){fail();return}
            const url=URL.createObjectURL(m.blob),image=new Image();qa31TintPending=url;
            const drop=()=>{if(qa31TintPending===url){qa31TintPending=null;URL.revokeObjectURL(url)}};
            let done=false;
            const finish=ok=>{
              if(done)return;done=true;if(generation!==qa31TintGeneration){drop();return}clearTimeout(qa31TintTimer);
              if(!current()||!ok||image.naturalWidth!==size||image.naturalHeight!==size){drop();if(generation===qa31TintGeneration){stop();if(current())qa31TintFailed=true}return}
              qa31TintPending=null;qa31TintCache.set(rgb,{url,image,bytes:bytes+m.blob.size});qa31TintBytes+=bytes+m.blob.size;stop();
              // On the next deliberate draw only; no surprise visual update mid-tap.
              if(qa35Instant)qa33SchedulePerf();
              if(qa49Native||qa77Resident)idleWork(()=>{
                if(!current()||metric!=="Volume activity")return;
                const bySymbol=new Map(data.map(a=>[a.n,a]));
                for(const b of $("stage").querySelectorAll('.bubble.turnover-plasma[data-plasma-present="true"]')){
                  const a=bySymbol.get(b.dataset.asset);
                  if(a){const state=qa35PreparedState(a);if(state.rgb===rgb)qa31SetTint(b,state)}
                }
              },current);
              qa31QueueTint();
            };
            const beginDecode=()=>{
              qa31TintTimer=setTimeout(()=>finish(false),4000);
              image.onload=()=>{if(image.decode)image.decode().then(()=>finish(true),()=>finish(false));else finish(true)};
              image.onerror=()=>finish(false);image.src=url;
            };
            beginDecode();
          };
          w.postMessage({id,src,size,rgb});
        }catch{fail()}
      };
      if(qa77Resident)setTimeout(dispatch,16);
      else if(qa49Native)setTimeout(dispatch,32);
      else idleWork(dispatch,()=>{if(current())return true;stop();return false});
    }
    function qa31SetTint(b,state){
      const entry=qa31TintEnabled&&qa31TintCache.get(state.rgb);
      if(entry){setStyleIfChanged(qa35CloudTarget(b),"--qa31-tint-image",'url("'+entry.url+'")');if(!b.hasAttribute("data-qa31-tint"))b.setAttribute("data-qa31-tint","");if(qa35Instant&&b.dataset.qa35TintRgb!==state.rgb)b.dataset.qa35TintRgb=state.rgb}
      else if(b.hasAttribute("data-qa31-tint")){b.removeAttribute("data-qa31-tint");qa35CloudTarget(b).style.removeProperty("--qa31-tint-image");delete b.dataset.qa35TintRgb}
    }
    // QA79: lazy one-context PixiJS engine. Keep the exact CSS scene as fail-safe.
    let qa78Engine=null,qa78Loading=false,qa78Failure=null,qa78Revision=0,qa78Ack=0,qa78Sig="",qa78Orbit=null,qa78Frame=null,qa78Generation=0;
    function qa78Stop(){
      qa78Generation++;qa78Loading=false;qa78Sig="";
      if(qa78Engine){qa78Engine.destroy();qa78Engine=null}
      qa78Orbit=null;qa78Frame=null;
    }
    function qa78Fail(reason){qa78Stop();qa78Failure=String(reason||"unknown");qa31QueueTint();qa33SchedulePerf()}
    function qa78Sync(){
      if(!qa78Pixi||qa78Failure)return;
      const orbit=$("stage").querySelector(".qa23-orbit .orbit");
      const visible=view==="Orbit"&&!snapshot&&!!market&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
      const active=visible&&metric==="Volume activity";
      if(qa78Orbit&&qa78Orbit!==orbit)qa78Stop();
      if(!active&&qa78Engine){if(qa78Sig!=="inactive"){qa78Engine.setState({active:false});qa78Sig="inactive"}return}
      if(!visible||!orbit||!qa50SharedImage||!qa28MaskSize)return;
      const bubbles=[...orbit.querySelectorAll(".bubble")];if(bubbles.length!==10)return;
      if(!qa78Engine){
        if(qa78Loading)return;
        qa78Loading=true;qa78Orbit=orbit;const generation=++qa78Generation;
        // Lazy module discovery after first usable paint. Never put a 900KB library on the initial render path.
        import("/qa78-pixi-renderer.mjs").then(m=>m.createPixiPlasma({orbit,bubbles,mask:qa50SharedImage,allowSoftware:qa30Param("pixiSoftware")==="1",onFailure:r=>{if(generation===qa78Generation)qa78Fail(r)},onFrame:f=>{if(generation===qa78Generation){qa78Frame=f;qa78Ack=f.revision;qa33SchedulePerf()}}})).then(engine=>{
          if(generation!==qa78Generation){engine.destroy();return}
          qa78Engine=engine;qa78Loading=false;qa78Sync();
        }).catch(e=>{if(generation===qa78Generation)qa78Fail(e?.message||"init")});
        return;
      }
      const bySymbol=new Map(data.map(a=>[a.n,a]));
      const states=bubbles.map(b=>{const a=bySymbol.get(b.dataset.asset);return a&&Number.isFinite(a.vol)&&a.vol>0?{...qa35PreparedState(a),enabled:true}:null});
      const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
      const sig=JSON.stringify([states.map(x=>x?.key??null),bubbles.map(b=>[b.dataset.layoutKey,b.dataset.sonarStyleKey,b.classList.contains("qa42-sonar-enter")]),paused,reduced]);
      if(sig===qa78Sig)return;qa78Sig=sig;
      qa78Engine.setState({active:true,states,paused,reduced,revision:++qa78Revision});
    }
    if(qa78Pixi){
      document.addEventListener("visibilitychange",qa78Sync);
      new MutationObserver(qa78Sync).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
      window.addEventListener("pagehide",qa78Stop);window.addEventListener("pageshow",qa78Sync);
      matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change",qa78Sync);
    }
    // QA37: worker drawing only while Volume Orbit is visible. Never reduce native size
    // or synthesize missing data; CSS remains the ready fallback until first worker frame.
    let qa37Worker=null,qa37Vessels=[],qa37Ready=false,qa37Failed="",qa37Revision=0,qa37Ack=0,qa37Signature="",qa37Timeout=0,qa37Cost=null,qa37Frames=0,qa37Sent=0,qa37CommitMs=null;
    const qa37Reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)");
    // Direct adapter creates native DOM canvases and commits the new revision synchronously
    // once the lazy module/mask is ready. Existing worker and original CSS are controls.
    function qa38DirectAdapter(){
      let engine=null,dead=false;
      const adapter={onmessage:null,onerror:null,terminate(){dead=true;engine?.terminate()},postMessage(m){
        if(dead)return;
        if(m.type==="init"){
          import(qa74DirectGL?"/qa75-direct-gl-50fd60107713.mjs":"/qa38-direct-volume.mjs").then(module=>{
            const createDirectRenderer=qa74DirectGL?module.createDirectGL:module.createDirectRenderer;
            if(dead)return;
            engine=createDirectRenderer(data=>{if(!dead)adapter.onmessage?.({data})});
            return engine.postMessage(m);
          }).catch(()=>{if(!dead)adapter.onerror?.()});
        }else engine?.postMessage(m);
      }};
      return adapter;
    }
    function qa37Destroy(reason=""){
      clearTimeout(qa37Timeout);
      if(qa37Worker){qa37Worker.terminate();qa37Worker=null}
      for(const v of qa37Vessels){v.removeAttribute("data-qa37-canvas");v.querySelector(".qa37-surface")?.remove()}
      qa37Vessels=[];qa37Ready=false;qa37Signature="";qa37Ack=0;
      if(reason){qa37Failed=reason;qa23ScheduleVolumePrep();qa33SchedulePerf()}
    }
    function qa37Sync(){
      if(!qa37CanvasEnabled||qa37Failed)return;
      const active=view==="Orbit"&&metric==="Volume activity"&&!snapshot&&!!market&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
      const warm=(qa74DirectGL||qa73GPU)&&view==="Orbit"&&!snapshot&&!!market&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
      if(!active&&(!warm||qa37Worker)){
        if(qa37Worker&&qa37Ready&&qa37Signature!=="inactive"){clearTimeout(qa37Timeout);qa37Signature="inactive";for(const v of qa37Vessels)v.removeAttribute("data-qa37-canvas");qa37Worker.postMessage({type:"state",revision:++qa37Revision,active:false,states:qa37Vessels.map(()=>null)})}
        return
      }
      if(!qa28MaskURL||!qa28MaskSize)return;
      if(((qa74DirectGL||qa73GPU)?![512,768,1024].includes(qa28MaskSize):qa28MaskSize!==512)||(!qa74DirectGL&&!qa38Direct&&(!window.Worker||!window.OffscreenCanvas||typeof HTMLCanvasElement.prototype.transferControlToOffscreen!=="function"))){qa37Failed="native-capability";qa33SchedulePerf();return}
      const bubbles=[...$("stage").querySelectorAll(".qa23-orbit .bubble")],vessels=bubbles.map(b=>b.querySelector(".turnover-vessel"));
      if(bubbles.length!==10||vessels.some(v=>!v))return;
      if(qa37Worker&&vessels.some((v,i)=>v!==qa37Vessels[i]))qa37Destroy();
      if(!qa37Worker){
        try{
          const w=(qa74DirectGL||qa38Direct)?qa38DirectAdapter():new Worker(qa73GPU?"/qa73-plasma-worker.js":"/qa37-volume-worker.js");qa37Worker=w;qa37Vessels=vessels;
          const canvases=vessels.map(v=>{const c=document.createElement("canvas");c.className="qa37-surface";c.width=c.height=qa28MaskSize;c.setAttribute("aria-hidden","true");v.append(c);return (qa74DirectGL||qa38Direct)?c:c.transferControlToOffscreen()});
          w.onerror=()=>{if(qa37Worker===w)qa37Destroy("worker-error")};
          w.onmessage=({data:m})=>{
            if(qa37Worker!==w)return;
            if(m.type==="fallback"){qa37Destroy(m.reason||"worker-fallback");return}
            if(m.type==="ready"){clearTimeout(qa37Timeout);qa37Ready=true;qa37Sync();return}
            if(m.type==="frame"&&m.revision===qa37Revision){
              clearTimeout(qa37Timeout);qa37Ack=m.revision;qa37Cost=m.cost;qa37Frames=m.frames;qa37CommitMs=performance.now()-qa37Sent;
              for(const v of qa37Vessels)if(!v.hasAttribute("data-qa37-canvas"))v.setAttribute("data-qa37-canvas","");
              qa33SchedulePerf();
            }
          };
          w.postMessage({type:"init",size:qa28MaskSize,src:qa28MaskURL,canvases,allowSoftware:qa30Param("gpuSoftware")==="1"},canvases);
          qa37Timeout=setTimeout(()=>{if(qa37Worker===w&&!qa37Ready)qa37Destroy("init-timeout")},5000);
        }catch{qa37Destroy("transfer-unavailable")}
        return;
      }
      if(!qa37Ready||!active)return;
      const bySymbol=new Map(data.map(a=>[a.n,a]));
      const states=bubbles.map(b=>{const a=bySymbol.get(b.dataset.asset);if(!a||!Number.isFinite(a.vol)||a.vol<=0)return null;return {...qa35PreparedState(a),enabled:true}});
      const signature=JSON.stringify([states.map(a=>a?.key??null),paused,!!qa37Reduced?.matches]);
      if(signature===qa37Signature)return;
      qa37Signature=signature;const revision=++qa37Revision,w=qa37Worker;
      qa37Sent=performance.now();
      clearTimeout(qa37Timeout);qa37Timeout=setTimeout(()=>{if(qa37Worker===w&&qa37Ack!==revision)qa37Destroy("frame-timeout")},qa73GPU?650:200);
      w.postMessage({type:"state",states,revision,active:true,paused,reduced:!!qa37Reduced?.matches});
    }
    if(qa37CanvasEnabled){
      document.addEventListener("visibilitychange",qa37Sync);
      new MutationObserver(qa37Sync).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
      window.addEventListener("pagehide",()=>qa37Destroy());
      window.addEventListener("pageshow",qa37Sync);
      qa37Reduced?.addEventListener?.("change",qa37Sync);
    }
    function qa28ClearMask(){
      if(qa37CanvasEnabled)qa37Destroy();
      if(qa31TintEnabled)qa31ClearTint();
      qa28MaskGeneration++;qa28MaskBusy=false;qa28MaskSize=0;qa50SharedImage=null;qa50SharedReadyMs=null;qa29MaskStatus=qa28NativeMask?"waiting":"not-requested";
      clearTimeout(qa30MaskTimer);qa30MaskFailed=false;
      document.documentElement.style.removeProperty("--qa28-mask-url");
      if(qa28MaskURL){if(qa28MaskURL.startsWith("blob:"))URL.revokeObjectURL(qa28MaskURL);qa28MaskURL=null}
      if(qa28NativeMask&&qa28MaskSource)qa23MaskState="svg-ready";
    }
    function qa28MaskTarget(o){const max=Math.max(0,...Array.from(o.querySelectorAll(".bubble"),b=>b.offsetWidth));return max?Math.max(180,Math.ceil(max*(devicePixelRatio||1)*1.4)):0}
    const qa30MaskSizes=[512,768,1024,1536];
    function qa30MaskBucket(size){return size>0?(qa30MaskSizes.find(n=>n>=size)||0):0}
    function qa30LoadPrebuiltMask(o){
      if(!qa30PrebuiltMask||qa30MaskFailed||qa28MaskBusy||document.hidden||view!=="Orbit")return;
      const size=qa30MaskBucket(qa28MaskTarget(o));
      if(!size||size<=qa28MaskSize)return;
      qa28MaskBusy=true;qa29MaskStatus="prebuilt-loading:"+size;
      const generation=++qa28MaskGeneration,src="/assets/volume-mask/cloud-"+size+".png",img=new Image();
      const current=()=>generation===qa28MaskGeneration&&!document.hidden;
      let settled=false;
      const finish=ok=>{
        if(settled)return;settled=true;
        if(generation!==qa28MaskGeneration)return;
        clearTimeout(qa30MaskTimer);qa28MaskBusy=false;
        if(!current()){qa29MaskStatus="waiting";return}
        if(!ok||img.naturalWidth!==size||img.naturalHeight!==size){qa30MaskFailed=true;qa29MaskStatus="fallback:svg";return}
        const commit=()=>{
          if(!current())return;
          if(qa31TintEnabled)qa31ClearTint();
          if(qa78Engine||qa78Loading)qa78Stop();
          if((qa74DirectGL||qa73GPU)&&qa37Worker&&qa28MaskSize!==size)qa37Destroy();
          const old=qa28MaskURL;qa28MaskURL=src;qa28MaskSize=size;
          if(!qa49Native)document.documentElement.style.setProperty("--qa28-mask-url",'url("'+src+'")');
          qa23MaskState=qa29MaskStatus=(qa50Shared?"shared-native:":"native-prebuilt:")+size;
          if(qa50Shared){qa50SharedImage=img;qa50SharedReadyMs=performance.now();qa33SchedulePerf();if(qa78Pixi){idleWork(qa78Sync)}}
          if((qa74DirectGL||qa73GPU)&&metric!=="Volume activity")idleWork(qa37Sync,()=>!document.hidden&&view==="Orbit");
          else if(qa37CanvasEnabled)qa37Sync();
          qa31QueueTint();
          if(old?.startsWith("blob:"))URL.revokeObjectURL(old);
        };
        if(!qa50Shared&&view==="Orbit"&&metric==="Volume activity"){
          qa28MaskBusy=true;idleWork(()=>{qa28MaskBusy=false;commit()},()=>{if(current())return true;if(generation===qa28MaskGeneration)qa28MaskBusy=false;return false})
        }else commit();
      };
      img.fetchPriority="low";qa30MaskTimer=setTimeout(()=>finish(false),8000);
      img.onload=()=>{if(img.decode)img.decode().then(()=>finish(true),()=>finish(false));else finish(true)};
      img.onerror=()=>finish(false);img.src=src;
    }
    function qa28PrepareNativeMask(o){
      if(qa30PrebuiltMask){qa30LoadPrebuiltMask(o);return}
      if(!qa28NativeMask||!qa28MaskSource||qa28MaskBusy||document.hidden||view!=="Orbit")return;
      const size=qa28MaskTarget(o);
      if(!size||size>1536||size<=qa28MaskSize){if(!qa28MaskURL)qa29MaskStatus="fallback:size";return}
      qa28MaskBusy=true;qa29MaskStatus="rasterizing";const generation=++qa28MaskGeneration;
      const current=()=>generation===qa28MaskGeneration&&!document.hidden&&view==="Orbit"&&!document.documentElement.classList.contains("mf-inactive");
      const finish=()=>{if(generation===qa28MaskGeneration){qa28MaskBusy=false;qa29MaskStatus=qa28MaskURL?"native-png:"+qa28MaskSize:"fallback:svg"}};
      const image=new Image();
      let svg;try{svg=decodeURIComponent(qa28MaskSource.slice(qa28MaskSource.indexOf(",")+1)).replace(/width="180" height="180" viewBox=/,'width="'+size+'" height="'+size+'" viewBox=')}catch{finish();return}
      image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
      const decoded=()=>{if(!current()){finish();return}
        idleWork(()=>{
          let canvas=null;
          try{
            if(image.naturalWidth!==size||image.naturalHeight!==size)throw Error("mask size");
            canvas=document.createElement("canvas");canvas.width=canvas.height=size;
            const ctx=canvas.getContext("2d");if(!ctx)throw Error("canvas");
            ctx.drawImage(image,0,0,size,size);
            // Reject a transparent or wholly opaque fallback; exact artwork remains.
            const alpha=ctx.getImageData(0,0,size,size).data;let hasInk=false,hasClear=false;
            for(let i=3;i<alpha.length;i+=4){if(alpha[i]>0)hasInk=true;if(alpha[i]<255)hasClear=true;if(hasInk&&hasClear)break}
            if(!hasInk||!hasClear)throw Error("empty or opaque mask");
            canvas.toBlob(blob=>{
              canvas.width=canvas.height=0;
              if(!blob||!current()){finish();return}
              const url=URL.createObjectURL(blob),ready=new Image();
              const commit=()=>{if(!current()||ready.naturalWidth!==size){URL.revokeObjectURL(url);finish();return}
                const old=qa28MaskURL;qa28MaskURL=url;qa28MaskSize=size;
                document.documentElement.style.setProperty("--qa28-mask-url",'url("'+url+'")');
                qa23MaskState="native-png:"+size;if(old)URL.revokeObjectURL(old);finish()
              };
              ready.onload=commit;ready.onerror=()=>{URL.revokeObjectURL(url);finish()};ready.src=url;
            },"image/png");
          }catch{if(canvas)canvas.width=canvas.height=0;finish()}
        },()=>{if(current())return true;finish();return false});
      };
      image.onload=decoded;image.onerror=finish;
      if(image.complete&&image.naturalWidth){image.onload=null;decoded()}
    }
    let qa29MaskQueued=false,qa29MaskStatus="not-requested";
    function qa29ScheduleMask(){
      if(panorama||!qa28NativeMask||qa28MaskURL||qa28MaskBusy||qa29MaskQueued||view!=="Orbit"||snapshot||!market)return;
      qa29MaskQueued=true;qa29MaskStatus="queued";
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const current=()=>{
          const ok=qa28NativeMask&&!document.hidden&&view==="Orbit"&&!snapshot&&!document.documentElement.classList.contains("mf-inactive");
          if(!ok)qa29MaskQueued=false;
          return ok;
        };
        if(!current())return;
        if(qa30PrebuiltMask){qa29MaskQueued=false;const o=$("stage").querySelector(".orbit");if(o)qa30LoadPrebuiltMask(o);return}
        idleWork(()=>{
          qa29MaskQueued=false;
          const o=$("stage").querySelector(".orbit");
          if(!o)return;
          if(!qa28MaskSource){
            const cloud=o.querySelector(".turnover-cloud"),css=cloud&&getComputedStyle(cloud).getPropertyValue("--cloud-mask").trim();
            const match=css&&css.match(/^url\(['"]?(.*?)['"]?\)$/);
            if(match)qa28MaskSource=match[1];
          }
          if(qa28MaskSource)qa28PrepareNativeMask(o);else qa29MaskStatus="fallback:no-source";
        },current);
      }));
    }
    function qa23ScheduleVolumePrep(){
      if(panorama||view!=="Orbit"||snapshot||!market)return;
      qa29ScheduleMask();qa31QueueTint();
      const ticket=++qa23IdleTicket;
      const current=()=>ticket===qa23IdleTicket&&view==="Orbit"&&!snapshot&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
      idleWork(()=>{
        if(!current())return;
        const o=$("stage").querySelector(".orbit");
        if(!o)return;
        // Decode the exact existing SVG mask without changing its CSS source or native artwork.
        if(qa23MaskState==="waiting"&&!qa30PrebuiltMask){
          const cloud=o.querySelector(".turnover-cloud");
          const css=cloud&&getComputedStyle(cloud).getPropertyValue("--cloud-mask").trim();
          const match=css&&css.match(/^url\(['"]?(.*?)['"]?\)$/);
          if(match){qa28MaskSource=match[1];qa23MaskState="decoding";const image=new Image();qa23MaskImage=image;image.src=match[1];
            if(image.decode)image.decode().then(()=>{if(!qa28MaskURL)qa23MaskState="ready"},()=>{if(!qa28MaskURL)qa23MaskState="original-css"});
            else {image.onload=()=>{qa23MaskState="ready"};image.onerror=()=>{qa23MaskState="original-css"}}
          }
        }
        qa28WarmVolumeStates();qa28PrepareNativeMask(o);
        if(qa35Instant&&metric!=="Volume activity")return;
        const rows=new Map(data.map(a=>[a.n,a]));
        for(const b of o.querySelectorAll(".bubble")){const a=rows.get(b.dataset.asset);if(a)qa23PrepareVolume(b,a)}
      },current);
    }
    function setStyleIfChanged(el,key,value){value=String(value);if(el.style.getPropertyValue(key)!==value)el.style.setProperty(key,value)}
    function setAttrIfChanged(el,key,value){if(el.getAttribute(key)!==value)el.setAttribute(key,value)}
    const qa23PointerMarks=new WeakMap(),qa29Gestures=new WeakMap(),qa29Consumed=new WeakMap();
    let qa29TouchFast=true,qa29Held=null,qa29FramePriorityUntil=0,qa29BackgroundYields=0;
    try{const l=window.parent!==window?window.parent.location:location;qa29TouchFast=(new URLSearchParams(l.hash.slice(1)).get("touch")||new URLSearchParams(l.search).get("touch"))!=="click"}catch{}
    function qa29Prioritize(ms=170){
      qa29FramePriorityUntil=Math.max(qa29FramePriorityUntil,performance.now()+ms);
      qa78Engine?.prioritize(performance.now()+Math.min(ms,45));
      if(qa75Input&&qa74DirectGL&&qa37Ready)qa37Worker?.postMessage({type:"input",until:performance.now()+Math.min(ms,90)});
      try{if(window.parent!==window)window.parent.mfRadarPriorityUntil=Date.now()+ms}catch{}
    }
    function qa29PendingInput(ms=0){
      return qa29Held!==null||performance.now()<qa29FramePriorityUntil||performance.now()-lastControlInput<ms||!!navigator.scheduling?.isInputPending?.();
    }
    function qa29EventMark(e,now){
      const p=e?.currentTarget&&qa23PointerMarks.get(e.currentTarget);
      if(e?.currentTarget)qa23PointerMarks.delete(e.currentTarget);
      return (e?.type==="pointerup"||e?.detail>0)&&Number.isFinite(p)&&now-p<1500?p:Number.isFinite(e?.timeStamp)&&e.timeStamp>=0&&e.timeStamp<=now?e.timeStamp:now;
    }
    // QA33: QA31 renderer, bounded geometric touch recovery; one quiet diagnostic update.
    // QA52: optional discrete feedback only after an accepted Radar activation.
    const qa52HapticMode=qa30Param("haptic"),qa52ClickMode=qa30Param("click");
    const qa52Pulse=qa52HapticMode==="rumble"?360:qa52HapticMode==="steady"?260:qa52HapticMode==="snap"?105:qa52HapticMode==="strong"?100:qa52HapticMode==="1"?16:0;
    const qa65ButtonPattern=qa52HapticMode==="snap"?[40,24,65]:qa52Pulse;
    const qa52Sound=qa52ClickMode==="soft"||qa52ClickMode==="mechanical"||qa52ClickMode==="steel"||qa52ClickMode==="crisp";
    let qa52Ctx=null,qa52Buffer=null,qa52Source=null,qa52Ticket=0;
    let qa67StandaloneHaptics=true;try{qa67StandaloneHaptics=localStorage.getItem("slushy.haptics.enabled")!=="0"}catch{}
    const qa52Stats={version:"QA89",pulseMs:qa52Pulse,pattern:qa65ButtonPattern,hardwareAmplitude:false,click:qa52Sound?qa52ClickMode:"off",vibrationRequests:0,vibrationAccepted:0,soundsStarted:0,soundsSuppressed:0};
    function qa52AudioAllowed(){
      try{const d=window.parent.document;return !document.hidden&&
        d.querySelector(".navMute")?.getAttribute("aria-pressed")!=="true"&&
        !d.querySelector("#dock.is-playing");}catch{return false}
    }
    function qa52MakeClick(ctx,mechanical){
      // Original short synthesized keycap sound, zero network assets, smooth envelope.
      const enhanced=mechanical==="steel"||mechanical==="crisp",steel=mechanical==="steel";
      const duration=enhanced?(steel?.026:.018):mechanical?.014:.024,rate=ctx.sampleRate,n=Math.ceil(duration*rate);
      const buffer=ctx.createBuffer(1,n,rate),data=buffer.getChannelData(0);
      let seed=12583,last=0;
      for(let i=0;i<n;i++){const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;
        const high=noise-last;last=noise;
        if(enhanced){
          // Two dry mechanical contacts, with speaker-friendly midrange and a brief metallic ring.
          // No low-frequency thud, no compressors or audio assets; bounded peak at synthesis time.
          const transient=(u,decay)=>u<0?0:Math.min(1,u/.00028)*Math.exp(-u/decay);
          const second=t-(steel?.0061:.0044),a=transient(t,steel?.00265:.00165),
            b=(steel?.63:.40)*transient(second,steel?.0017:.00105);
          const tail=Math.min(1,(duration-t)/.0015);
          const primary=.26*high+.44*Math.sin(2*Math.PI*1920*t)+.29*Math.sin(2*Math.PI*3380*t)+.15*Math.sin(2*Math.PI*5100*t);
          const rebound=.19*high+.45*Math.sin(2*Math.PI*2600*Math.max(0,second))+.31*Math.sin(2*Math.PI*4100*Math.max(0,second));
          const raw=(steel?.64:.56)*tail*(a*primary+b*rebound);
          data[i]=Math.max(-.72,Math.min(.72,raw));
        }else if(mechanical){
          // Dry key-switch snap: two short high-frequency contact transients, no bass body.
          const transient=(u,decay)=>u<0?0:Math.min(1,u/.00022)*Math.exp(-u/decay);
          const snap=transient(t,.00145)+.34*transient(t-.0044,.00085);
          const end=Math.min(1,(duration-t)/.001);
          data[i]=.205*snap*end*(.30*high+.42*Math.sin(2*Math.PI*2850*t)+.25*Math.sin(2*Math.PI*4650*t));
        }else{
          const env=Math.min(1,t/.0012)*Math.exp(-t/.0045)*Math.min(1,(duration-t)/.003);
          data[i]=env*.12*(.30*high+.38*Math.sin(2*Math.PI*1050*t)+.22*Math.sin(2*Math.PI*2300*t));
        }
      }return buffer;
    }
    function qa52Feedback(touch){
      try{if(window.parent!==window&&typeof window.parent.mfButtonFeedback==="function"){window.parent.mfButtonFeedback(touch,"radar");return}}catch{}
      if(touch&&qa67StandaloneHaptics&&qa52Pulse&&!document.hidden&&typeof navigator.vibrate==="function"){try{qa52Stats.vibrationRequests++;if(navigator.vibrate(qa65ButtonPattern))qa52Stats.vibrationAccepted++}catch{}}
      if(!qa52Sound)return;
      if(!qa52AudioAllowed()){qa52Stats.soundsSuppressed++;return}
      try{
        const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
        qa52Ctx=qa52Ctx||new C({latencyHint:"interactive"});qa52Buffer=qa52Buffer||qa52MakeClick(qa52Ctx,qa52ClickMode==="steel"||qa52ClickMode==="crisp"?qa52ClickMode:qa52ClickMode==="mechanical");
        const ticket=++qa52Ticket,requested=performance.now();
        const play=()=>{if(ticket!==qa52Ticket||performance.now()-requested>80||!qa52AudioAllowed()||qa52Ctx.state!=="running")return;
          try{qa52Source?.stop()}catch{}const source=qa52Ctx.createBufferSource();source.buffer=qa52Buffer;source.connect(qa52Ctx.destination);
          qa52Source=source;source.onended=()=>{source.disconnect();if(qa52Source===source)qa52Source=null};
          source.start();qa52Stats.soundsStarted++;
        };
        if(qa52Ctx.state==="running")play();else qa52Ctx.resume().then(play).catch(()=>{});
      }catch{}
    }
    const qa33Legacy=qa30Param("precision")==="legacy";
    const qa33Touch={attempt:0,accepted:0,cancel:0,move:0,off:0,system:0,edge:0,gap:0,duplicate:0,same:0,click:0};
    let qa33Active=null;
    const qa33Interactive="button,a,input,select,textarea,summary,[role=button],[role=link],[contenteditable=true]";
    function qa33Distance(r,x,y){return Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom))}
    function qa33Nearest(controls,x,y,limit){
      let best=null,d=Infinity,other=Infinity;
      for(const el of controls.querySelectorAll("button")){
        const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
        const n=qa33Distance(r,x,y);
        if(n<d){other=d;best=el;d=n}else if(n<other)other=n;
      }
      return best&&d<=limit&&other-d>=1&&!best.disabled?best:null;
    }
    function qa33Hit(b,e,hit){
      if(hit===b||b.contains(hit))return "direct";
      if(qa33Legacy||!hit||hit.closest(qa33Interactive)||hit.closest("[inert],[aria-hidden=true]"))return null;
      const controls=b.closest("#radarControls"),main=b.closest("main");
      // A release on neutral whitespace within the same radar main can be recovered,
      // even beyond its row. Never override another interactive control or ambiguous gap.
      if(!controls||!main||!main.contains(hit))return null;
      if(qa33Nearest(controls,e.clientX,e.clientY,qa30Param("directVolume")==="1"?12:9)!==b)return null;
      return "edge";
    }
    function qa33Cancel(b,g,reason){
      if(!g||g.done)return;
      g.done=true;qa29Gestures.delete(b);qa23PointerMarks.delete(b);if(qa29Held===g.id){qa29Held=null;qa29Prioritize()}
      if(qa33Active?.g===g)qa33Active=null;
      qa29Consumed.set(b,performance.now());qa30CancelPrediction();
      qa33Touch.cancel++;qa33Touch[reason]++;qa33SchedulePerf();
    }
    function qa33Down(b,e,gap=false){
      if(!e.isPrimary||b.disabled)return;
      if(e.pointerType==="touch"&&qa29TouchFast&&qa33Active)qa33Cancel(qa33Active.b,qa33Active.g,"system");
      qa29Consumed.delete(b);
      const now=performance.now();
      qa23PointerMarks.set(b,Number.isFinite(e.timeStamp)&&e.timeStamp>=0&&e.timeStamp<=now?e.timeStamp:now);
      if(e.pointerType==="touch"&&qa29TouchFast){
        const g={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,done:false,rect:qa75Input?b.getBoundingClientRect():null};qa29Gestures.set(b,g);qa33Active={b,g};
        qa33Touch.attempt++;if(gap)qa33Touch.gap++;
        qa29Held=e.pointerId;qa29Prioritize();
        if(b.parentElement?.id==="times"&&b.textContent)qa30Predict(b.textContent);
      }
    }
    function qa29BindControl(b){
      b.addEventListener("pointerdown",e=>{
        qa33Down(b,e);
        if((qa75Input||qa36Precision)&&qa29TouchFast&&e.pointerType==="touch"&&e.isPrimary&&qa29Gestures.get(b)?.id===e.pointerId){
          try{b.setPointerCapture(e.pointerId)}catch{}
        }
      },{passive:true});
      b.addEventListener("pointermove",e=>{
        const g=qa29Gestures.get(b);
        if(g?.id===e.pointerId&&!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>(qa33Legacy?14:24)){g.moved=true;qa30CancelPrediction()}
      },{passive:true});
      const release=e=>{
        if(qa29Held===e.pointerId){qa29Held=null;qa29Prioritize()}
        if(e.type!=="pointerup"){
          const g=qa29Gestures.get(b);if(g?.id===e.pointerId)qa33Cancel(b,g,"system");
        }
      };
      b.addEventListener("pointercancel",release,{passive:true});
      b.addEventListener("lostpointercapture",e=>{
        if(!qa75Input&&!qa36Precision){release(e);return}
        const g=qa29Gestures.get(b);
        if(g?.id===e.pointerId&&!g.done){
          g.lostCapture=true;
          // A real subsequent pointerup may still reach the document; bound the lifetime.
          setTimeout(()=>{if(qa29Gestures.get(b)===g&&!g.done&&g.lostCapture)qa33Cancel(b,g,"system")},750);
        }
      },{passive:true});
      const finish=e=>{
        const g=qa29Gestures.get(b);release(e);
        if(!qa29TouchFast||!e.isPrimary||e.pointerType!=="touch"||g?.id!==e.pointerId)return;
        if(b.disabled){qa33Cancel(b,g,"system");return}
        if(g.moved||Math.hypot(e.clientX-g.x,e.clientY-g.y)>(qa33Legacy?14:24)){qa33Cancel(b,g,"move");return}
        // Direct taps inside the unchanged control rectangle avoid a synchronous hit-test/layout flush.
        // Uncertain releases still use the original geometric hit-test and cancellation rules.
        const r=g.rect,inside=qa75Input&&r&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
        const hit=inside?"direct":qa33Hit(b,e,document.elementFromPoint(e.clientX,e.clientY));
        if(!hit){qa33Cancel(b,g,"off");return}
        if(hit==="edge")qa33Touch.edge++;
        g.done=true;qa29Gestures.delete(b);if(qa33Active?.g===g)qa33Active=null;
        qa29Consumed.set(b,performance.now());qa33Touch.accepted++;
        if(b.classList.contains("active"))qa33Touch.same++;
        qa52Feedback(true);
        b.qa29Action?.(e);qa33SchedulePerf();
      };
      b.qa36Finish=finish;
      b.addEventListener("pointerup",finish,{passive:true});
    }
    function qa33BindGaps(){
      const controls=$("radarControls");if(!controls||qa33Legacy||controls.dataset.qa33Gap)return;
      controls.dataset.qa33Gap="1";
      controls.addEventListener("pointerdown",e=>{
        if(!qa29TouchFast||e.pointerType!=="touch"||!e.isPrimary||e.target.closest(qa33Interactive))return;
        const b=qa33Nearest(controls,e.clientX,e.clientY,5);
        if(!b||!b.dataset.qa23Timing)return;
        try{b.setPointerCapture(e.pointerId)}catch{return}
        qa33Down(b,e,true);
      },{passive:true});
    }
    for(const type of ["pointerup","pointercancel"])window.addEventListener(type,e=>{
      if(qa29Held===e.pointerId){qa29Held=null;qa29Prioritize()}
      if((!qa75Input&&!qa36Precision)||qa33Active?.g.id!==e.pointerId)return;
      const {b,g}=qa33Active;
      if(e.type==="pointercancel"){qa33Cancel(b,g,"system");return}
      if(g.lostCapture&&e.isPrimary&&e.pointerType==="touch"){b.qa36Finish?.({type:e.type,currentTarget:b,isPrimary:e.isPrimary,pointerType:e.pointerType,pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,timeStamp:e.timeStamp,detail:e.detail})}
    },{capture:true,passive:true});
    function qa33CancelActive(){if(qa33Active)qa33Cancel(qa33Active.b,qa33Active.g,"system");qa29Held=null;qa30CancelPrediction()}
    window.addEventListener("blur",qa33CancelActive);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)qa33CancelActive()});
    function nav(id, items, value, fn) {
      const root=$(id);qa33BindGaps();
      if(root.children.length!==items.length||items.some((x,i)=>root.children[i].textContent!==x)){
        root.replaceChildren(...items.map(x=>{const b=document.createElement("button");b.textContent=x;return b;}));
      }
      items.forEach((x,i)=>{const b=root.children[i];b.classList.toggle("active",x===value);setAttrIfChanged(b,"aria-pressed",String(x===value));if(!b.dataset.qa23Timing){
        b.dataset.qa23Timing="1";
        qa29BindControl(b);
      }b.qa29Action=event=>fn(x,event);
      b.onclick=event=>{
        const consumed=qa29Consumed.get(b);
        if((event.detail>0||event.pointerType==="touch")&&Number.isFinite(consumed)&&performance.now()-consumed<1000){qa29Consumed.delete(b);qa33Touch.duplicate++;qa33SchedulePerf();return}
        qa33Touch.click++;qa52Feedback(event.pointerType==="touch");fn(x,event);qa33SchedulePerf();
      };});
    }
    // QA18 default renderer. Fragment keeps navigation/cache URL the same for A/B.
    let nativeOrbit=true,directOrbit=true,ambientBenchmark=false,residentOrbit=true,rasterCompositor=true;
    try{
      const l=window.parent!==window?window.parent.location:location;
      const hash=new URLSearchParams(l.hash.slice(1)),query=new URLSearchParams(l.search);
      const renderer=hash.get("renderer")||query.get("renderer");
      nativeOrbit=renderer!=="legacy";directOrbit=nativeOrbit&&renderer!=="png";
      residentOrbit=directOrbit&&renderer!=="qa20";
      rasterCompositor=residentOrbit&&renderer!=="qa21";
      ambientBenchmark=(hash.get("perf")==="1"||query.get("perf")==="1")&&hash.get("ambient")==="paused";
    }catch{}
    document.documentElement.classList.toggle("qa18-native",nativeOrbit);
    document.documentElement.classList.toggle("qa21-resident",residentOrbit);
    document.documentElement.classList.toggle("qa19-benchmark-paused",ambientBenchmark);
    let nativeSpriteSwaps=0,nativeFastDraws=0;
    function logo(a) {
      return a.logo ? '<img alt="" src="' + esc(a.logo) + '" onerror="this.style.display=\'none\'">' : "";
    }
    const gloveControlSelector='#radarControls button,#stage .bubble,#stage .token,#stage .half[role="button"]';
    function preventControlCallout(event){
      if(event.target instanceof Element && event.target.closest(gloveControlSelector))event.preventDefault();
    }
    document.addEventListener("contextmenu",preventControlCallout);
    document.addEventListener("selectstart",preventControlCallout);
// Match Radar timeframe controls: suppress callouts/selection/drag, never intercept activation.
const qa62Controls='button,summary,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],.prototypeNav a';
const qa62IsControl=e=>Boolean(e.target?.closest?.(qa62Controls));
const qa62SetInput=kind=>{if(document.documentElement.dataset.mfInput!==kind)document.documentElement.dataset.mfInput=kind};
document.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")qa62SetInput("touch");else if(e.pointerType==="mouse"||e.pointerType==="pen")qa62SetInput("pointer")},true);
document.addEventListener("keydown",e=>{if(e.key==="Tab"||e.key==="Enter"||e.key===" "||e.key.startsWith("Arrow"))qa62SetInput("keyboard")},true);
for(const event of ["contextmenu","selectstart","dragstart"])document.addEventListener(event,e=>{
 if(qa62IsControl(e)&&(event!=="contextmenu"||document.documentElement.dataset.mfInput!=="keyboard"))e.preventDefault();
},true);

    const sonarStates = new Map();
    let sonarAsOf = null;
    const sonarLabels = ["Tight","Compressing","Near range","Expanding","Expanded"];
    const sonarProfiles = [
      {lo:.64,hi:.82,seconds:4.5},
      {lo:.74,hi:.94,seconds:5.5},
      {lo:.86,hi:1.03,seconds:7},
      {lo:.82,hi:1.15,seconds:4},
      {lo:.91,hi:1.24,seconds:3.3}
    ];
    function sonarState(symbol){return snapshot?null:sonarStates.get(symbol)||null}
    function applyVolumePlasma(b,a){
      const enabled=view==="Orbit"&&!snapshot&&metric==="Volume activity";
      const known=Number.isFinite(a.vol)&&a.vol>=0;
      if(!enabled){b.classList.remove("turnover-plasma");if(b.dataset.plasmaPresent==="true")b.dataset.plasmaPresent="false";return}
      const percent=known?a.vol:0;
      const state=qa23PrepareVolume(b,a);qa31SetTint(b,state);
      b.classList.toggle("turnover-plasma",enabled);
      setAttrIfChanged(b,"data-plasma-present",String(enabled&&known&&percent>0));
      if(enabled){const info=(b.getAttribute("aria-label")||a.n)+" · "+(a.n==="SOL"?"SOL benchmark":Number.isFinite(a.v)?"Relative performance "+fmt(a.v):"Relative performance unavailable")+(known&&a.vol>=50?" · maximum gas intensity (50%+ turnover)":"");setAttrIfChanged(b,"aria-label",info);if(b.title!==info)b.title=info;}
    }
    // Review links only. The approved original tendrils remain the default.
    // Approved hackathon collection. A UTC day selects one style for all tokens.
    const symmetricStyles=["tendrils","vortex","tempest"];
    const dramaticStyles=["tempest","cosmic","wings","shards","photon"];
    let coronaOverride=null;
    try{
      const requested=new URLSearchParams(window.parent!==window?window.parent.location.search:window.location.search).get("corona");
      if(symmetricStyles.includes(requested))coronaOverride=requested;
    }catch{}
    const coronaEpoch=Date.UTC(2026,11,11);
    const dailyCorona=(now=Date.now())=>coronaOverride||symmetricStyles[((Math.floor((now-coronaEpoch)/86400000)%3)+3)%3];
    let symmetricStyle=dailyCorona();
    function checkCoronaDay(){const next=dailyCorona();if(next!==symmetricStyle){symmetricStyle=next;draw();warmCoronas();}}
    const symmetricCache=new Map();
    function dramaticGeometry(style,E,bearing,c,deep,hot,warm){
 const tau=2*Math.PI,q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" "),p=(r,t)=>q(r*Math.cos(t),r*Math.sin(t)),poly=pts=>"M "+pts.join(" L ")+" Z",bloom=[],body=[],detail=[];
 const path=(d,col,w,a=1)=>'<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" opacity="'+a+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const fill=(d,col,a=1)=>'<path d="'+d+'" fill="'+col+'" opacity="'+a+'"/>';
 const glow=(d,w,a=1,col=c)=>{bloom.push(path(d,col,w*4.2,a*.72));body.push(path(d,col,w*1.8,a*.95));detail.push(path(d,hot,w*.55,a));};
 const ribbon=(curve,width,col,opacity=1)=>{const top=[],bottom=[],crest=[];for(let j=0;j<=40;j++){const t=j/40,w=width*Math.pow(Math.max(0,Math.sin(Math.PI*t)),.8);top.push(curve(t,w));bottom.push(curve(t,-w));crest.push(curve(t,w*.42));}const d=poly(top.concat(bottom.reverse()));bloom.push(fill(d,col,opacity*.8));body.push(fill(d,col,opacity*.65));glow("M "+crest.join(" L "),.46+.65*E,opacity,col);};
 if(style==="tempest"||style==="cosmic"){
   const n=style==="tempest"?2+Math.floor(3*E):2+Math.floor(2*E);
   for(let k=0;k<n;k++){
     const t0=k*tau/n-.8,span=style==="tempest"?1.8+1.1*E:3.3+1.25*E,reach=8+30*E;
     const curve=(u,w)=>{const t=t0+span*u,r=48+reach*Math.pow(u,.87),off=7*E*u;return q(off+(r+w)*Math.cos(t),(r+w)*Math.sin(t));};
     ribbon(curve,(style==="tempest"?2.8:4.2)+6*E,k%2?deep:c,.94);
     for(let j=0;j<2+Math.floor(3*E);j++){const pts=[];for(let m=0;m<=24;m++){const u=m/24,t=t0+span*u+(j+1)*.055*Math.sin(Math.PI*u),r=48+reach*Math.pow(u,.87)+j*2.1*Math.sin(Math.PI*u);pts.push(q(7*E*u+r*Math.cos(t),r*Math.sin(t)));}glow("M "+pts.join(" L "),.20+.28*E,.52,style==="tempest"&&j%2===0?warm:c);}
     if(style==="tempest"&&E>.27)for(let j=0;j<3;j++){const t=t0+span*(.4+j*.13),r=48+reach*(.4+j*.13);glow("M "+p(r,t)+" Q "+p(r+8*E,t+.16)+" "+p(Math.min(94,r+15*E),t+.34),.36+.35*E,.85,j===1?warm:c);}
   }
 }else if(style==="wings"){
   const n=3+Math.floor(5*E);
   for(const side of [-1,1])for(let k=n-1;k>=0;k--){const f=(k+1)/n,ang=side*(.23+1.12*f),u0=48*Math.cos(ang),v0=48*Math.sin(ang),du=(9+34*E)*(.55+.45*f),dv=(6+23*E)*f;
     ribbon((t,w)=>q(u0+du*t+4*E*Math.sin(Math.PI*t)+w*.45,v0+side*(dv*t+10*E*Math.sin(Math.PI*t)+w)),(1.9+5.8*E)*(.70+.30*f),k%3===0?deep:c,.96-.24*f);}
 }else if(style==="shards"){
   const n=6+Math.floor(8*E);
   for(let k=0;k<n;k++){const t=k*tau/n,outer=(1+Math.cos(t))/2,len=(4+37*E)*(.36+.64*outer)*(.62+.38*Math.abs(Math.cos(k*2.39))),w=.08+.09*E,sweep=.10*Math.sin(t),l=p(47,t-w),r=p(47,t+w),sl=p(49+len*.57,t-w*1.2+sweep),sr=p(49+len*.57,t+w*1.2+sweep),tip=p(49+len,t+sweep),ridge=p(49+len*.28,t),d=poly([l,sl,tip,sr,r]);bloom.push(fill(d,c,.85));body.push(fill(d,c,.72),fill(poly([l,sl,tip,ridge]),hot,.58),fill(poly([r,sr,tip,ridge]),deep,.72));detail.push(path(d,hot,.75,.96),path("M "+l+" L "+ridge+" L "+tip+" M "+ridge+" L "+r,hot,.52,.95));}
 }else if(style==="photon"){
   const n=2+Math.floor(4*E);
   for(let k=0;k<n;k++){const f=(k+1)/n,t0=-1.65+k*.34,span=3.7+.7*E,rx=52+(6+30*E)*f,ry=40+(5+14*E)*f,off=(4+10*E)*f,tilt=.47; ribbon((u,w)=>{const t=t0+span*u,x=(rx+w)*Math.cos(t),y=(ry+w*.65)*Math.sin(t);return q(off+x*Math.cos(tilt)-y*Math.sin(tilt),x*Math.sin(tilt)+y*Math.cos(tilt));},(1.5+4.4*E)*(1-.42*f),k%3===0?deep:c,.95-.25*f);}
 }
 return {bloom,body,detail};
}
    function symmetricCoronaSvg(style,e,negative,rayCount=0,bearing=0){
 const tau=Math.PI*2,c=negative?"#ff1788":"#00dfff",hot=negative?"#fff1fa":"#eaffff",deep=negative?"#9610e0":"#164dff",warm=negative?"#ff4827":"#53a8ff";
 const p=(r,t)=>[100+r*Math.cos(t),100+r*Math.sin(t)].map(x=>x.toFixed(2)).join(" ");
 const path=(d,stroke,w,op=1)=>'<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+w+'" opacity="'+op+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const fill=(d,color,op=1)=>'<path d="'+d+'" fill="'+color+'" opacity="'+op+'"/>';
 const poly=pts=>"M "+pts.join(" L ")+" Z";
 const bloom=[],body=[],detail=[];
 const glow=(d,w,op=1,hue=c)=>{bloom.push(path(d,hue,w*4.8,op*.7));body.push(path(d,hue,w*1.85,op*.93));detail.push(path(d,hot,w*.62,op));};
 const E=Math.max(0,Math.min(1,e));
 const defs='<defs><filter id="b" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="wide" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="5"/></filter><radialGradient id="flame" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="90"><stop offset=".52" stop-color="'+hot+'" stop-opacity=".92"/><stop offset=".60" stop-color="'+c+'"/><stop offset=".72" stop-color="'+warm+'" stop-opacity=".92"/><stop offset=".86" stop-color="'+deep+'" stop-opacity=".55"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient><radialGradient id="beam" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="90"><stop offset=".53" stop-color="'+hot+'"/><stop offset=".61" stop-color="'+c+'"/><stop offset=".79" stop-color="'+c+'" stop-opacity=".7"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient><radialGradient id="mist"><stop offset=".52" stop-color="'+c+'" stop-opacity="0"/><stop offset=".60" stop-color="'+c+'" stop-opacity=".35"/><stop offset=".78" stop-color="'+deep+'" stop-opacity=".12"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient></defs>';
 if(dramaticStyles.includes(style)){
   const art=dramaticGeometry(style,E,bearing,c,deep,hot,warm);bloom.push(...art.bloom);body.push(...art.body);detail.push(...art.detail);
 }else if(style==="solar"){
   // Twelve evenly spaced sectors, each with an organic tapered flame, not a magnetic loop.
   const n=12;
   for(let k=0;k<n;k++){
     const t=k*tau/n,reach=(5+30*E)*(.75+.25*Math.abs(Math.cos(k*2.61799))),w=.105+.07*E,tip=50+reach;
     const d="M "+p(48,t-w)+" C "+p(55+reach*.30,t-w*1.8)+" "+p(tip-4,t-.15)+" "+p(tip,t+.025)+" C "+p(tip-8,t+.06)+" "+p(55+reach*.36,t+w*1.6)+" "+p(48,t+w)+" Z";
     bloom.push(fill(d,c,.9));body.push(fill(d,"url(#flame)",.94));
     const crest="M "+p(48,t-.03)+" Q "+p(51+reach*.55,t-.12)+" "+p(tip-3,t+.025);
     glow(crest,.48+.7*E,.82);
     if(E>.38){const d2="M "+p(49+reach*.30,t-.04)+" Q "+p(49+reach*.65,t+.10)+" "+p(49+reach*.80,t+.19);glow(d2,.34+.4*E,.70,warm);}
   }
 }else if(style==="pulsar"||style==="crystal"||style==="magnetic"){
   // Sideways geometry uses the same token-local coordinate transform as the approved ripples.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   if(style==="pulsar"){
     const n=Math.max(6,Math.min(22,Math.round(rayCount)));
     for(let k=0;k<n;k++){
       const t=k*tau/n,outer=(1+Math.cos(t))/2,rank=k%3===0?1:k%3===1?.82:.68;
       const reach=(5+33*E)*rank*(.30+.70*outer);
       const root=q(49*Math.cos(t),49*Math.sin(t));
       const tip=q((49+reach)*Math.cos(t)+5*E*outer,(49+reach)*Math.sin(t)*(1+.12*outer));
       const w=.020+.016*E;
       const d=poly([q(48*Math.cos(t-w),48*Math.sin(t-w)),q((49+reach*.28)*Math.cos(t-w*.55),(49+reach*.28)*Math.sin(t-w*.55)),tip,q((49+reach*.28)*Math.cos(t+w*.55),(49+reach*.28)*Math.sin(t+w*.55)),q(48*Math.cos(t+w),48*Math.sin(t+w))]);
       bloom.push(fill(d,c,.75));body.push(fill(d,"url(#beam)",.98));
       detail.push(path("M "+root+" L "+tip,hot,.36+.55*E,.88));
     }
   }else if(style==="magnetic"){
     // Two elongated, open sideways fans, with staggered offsets rather than closed rings.
     const n=3+Math.floor(5*E);
     for(const side of [-1,1])for(let k=0;k<n;k++){
       const f=(k+1)/n,theta=.32+1.12*f,foot=49*Math.cos(theta),spread=49*Math.sin(theta);
       const reach=49+(12+30*E)*f,wide=spread+(9+14*E)*f;
       const d="M "+q(foot,side*spread)+" C "+q(foot+16,side*wide)+" "+q(reach,side*wide*.90)+" "+q(reach,side*wide*.37)+" C "+q(reach+3,side*wide*.12)+" "+q(60+5*f,side*(3+7*f))+" "+q(49,side*(2+4*f));
       const hue=k%3===0?deep:c,alpha=.94-.44*f;
       bloom.push(path(d,hue,4.1,alpha*.7));body.push(path(d,hue,1.3+.6*E,alpha));detail.push(path(d,hot,.48+.25*E,alpha));
     }
   }else{
     // Faceted shards fan to either side of the outward axis, with no SOL-facing crown.
     const n=5+Math.floor(5*E);
     for(let k=0;k<n;k++){
       const t=-1.26+2.52*(k+.5)/n,rank=.64+.36*Math.abs(Math.cos(k*2.11)),len=(9+36*E)*rank;
       const w=.065+.08*E,sweep=.16*Math.sin(t),r=49+len;
       const loc=(rad,ang)=>q(rad*Math.cos(ang)+Math.max(0,rad-49)*.10,rad*Math.sin(ang));
       const l=loc(47,t-w),rr=loc(47,t+w),sl=loc(49+len*.62,t-w*1.4+sweep*.4),sr=loc(49+len*.62,t+w*1.4+sweep*.4),tip=loc(r,t+sweep),ridge=loc(49+len*.35,t+sweep*.3);
       const d=poly([l,sl,tip,sr,rr]);
       bloom.push(fill(d,c,.76));body.push(fill(d,"url(#flame)",.9));
       body.push(fill(poly([l,sl,tip,ridge]),hot,.42),fill(poly([rr,sr,tip,ridge]),deep,.62));
       detail.push(path(d,hot,.72,.96),path("M "+l+" L "+ridge+" L "+tip+" M "+ridge+" L "+rr,hot,.50,.88));
     }
   }
 }else if(style==="waves"){
   // Open sideways wave bands, expanding toward the outside of the orbit.
   // Each band has its own tapered tips and follows the glass, not a global field.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   const count=2+Math.floor(5*E);
   for(let k=0;k<count;k++){
     const f=(k+1)/count,offset=(5+16*E)*f,rx=49+(4+13*E)*f,ry=50+(5+22*E)*f;
     const span=1.55+.44*E,top=[],bottom=[],coreTop=[],coreBottom=[];
     for(let j=0;j<=64;j++){
       const u=j/64,t=(u-.5)*2*span+.12*f;
       const envelope=Math.pow(Math.sin(Math.PI*u),.8);
       const width=(.9+2.6*E)*(1-.30*f)*envelope;
       const wave=(1+3.6*E)*f*Math.sin(t*2.15+.7*f);
       const pos=(d)=>q(offset+(rx+wave+d)*Math.cos(t),(ry+wave+d)*Math.sin(t));
       top.push(pos(width));bottom.push(pos(-width));
       coreTop.push(pos(width*.18));coreBottom.push(pos(-width*.18));
     }
     const d=poly(top.concat(bottom.reverse())),core=poly(coreTop.concat(coreBottom.reverse()));
     const hue=k%3===2?deep:c,alpha=.95-.42*f;
     bloom.push(fill(d,hue,alpha*.85));body.push(fill(d,hue,alpha*.78));
     detail.push(fill(core,hot,alpha*.97));
   }
 }else if(style==="ripples"||style==="vortex"){
   // Sideways means a progressive outward offset and tangential stretch
   // around each glass sphere, not a connection between assets.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   if(style==="ripples"){
     const n=1+Math.floor(5*E);
     for(let k=0;k<n;k++){
       const f=(k+1)/n,offset=(4+15*E)*f,rx=51+(5+13*E)*f,ry=52+(7+21*E)*f;
       const pts=[];
       // Shift the center outward, spread the outer curves sideways.
       for(let j=0;j<=96;j++){const t=j*tau/96;pts.push(q(offset+rx*Math.cos(t),ry*Math.sin(t)));}
       const d=poly(pts),hue=k%2?deep:c,alpha=.96-.45*f,w=.65+.9*E;
       bloom.push(path(d,hue,w*4.8,alpha*.75));body.push(path(d,hue,w*1.65,alpha));detail.push(path(d,hot,w*.5,alpha*.94));
     }
   }else{
     // Three broad tapered swirls, offset toward the outside of the orbit.
     const n=3+Math.floor(2*E);
     for(let k=0;k<n;k++){
       const base=k*tau/n,top=[],bottom=[],crest=[];
       for(let j=0;j<=48;j++){
         const u=j/48,t=base+u*(2.2+.65*E),r=49+(8+21*E)*u,offset=(4+9*E)*u;
         const width=(2+8*E)*Math.sin(Math.PI*u);
         const loc=(rr)=>q(offset+rr*Math.cos(t),(1+.12*u)*rr*Math.sin(t));
         top.push(loc(r+width));bottom.push(loc(r));crest.push(loc(r+width*.76));
       }
       const d=poly(top.concat(bottom.reverse())),hue=k%2?deep:c;
       bloom.push(fill(d,hue,.92));body.push(fill(d,"url(#flame)",.96));
       glow("M "+crest.join(" L "),.70+1.15*E,.95,hue);
     }
   }
 }

 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="'+(Math.min(800,Math.max(400,Math.ceil((devicePixelRatio||1)*200))))+'" height="'+(Math.min(800,Math.max(400,Math.ceil((devicePixelRatio||1)*200))))+'">'+defs+'<circle cx="100" cy="100" r="89" fill="url(#mist)" opacity="'+(.22+.28*E)+'"/><g filter="url(#wide)" opacity=".65">'+bloom.join("")+'</g><g filter="url(#b)">'+bloom.join("")+'</g>'+body.join("")+detail.join("")+'</svg>';
}
    // Visual-only response; never feed this into values, rankings or orbit positioning.
    function amplifiedPerformance(value){
      const x=Math.abs(value);
      if(!Number.isFinite(x))return 0;
      const knots=[[0,0],[3,5],[4,7],[5,9],[7,11],[20,30],[30,50]];
      for(let i=1;i<knots.length;i++){
        const [a,b]=knots[i-1],[c,d]=knots[i];
        if(x<=c)return b+(d-b)*(x-a)/(c-a);
      }
      return 50;
    }
    // Preserve the old artwork's geometry ceiling; give exceptional moves
    // a bounded additional brightness and reach without more SVG paths.
    function flareHeadroom(value,cap){
      return Math.max(0,Math.min(1,(value-cap)/(50-cap)));
    }
    function coronaUri(style,step,negative,rays,bearing){
      const key=style+":"+step+":"+rays+":"+(negative?"neg":"pos")+":"+bearing.toFixed(3);
      let uri=symmetricCache.get(key);
      if(!uri){uri="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(symmetricCoronaSvg(style,step/24,negative,rays,bearing));if(symmetricCache.size>=64)symmetricCache.delete(symmetricCache.keys().next().value);}
      else symmetricCache.delete(key);
      symmetricCache.set(key,uri);return uri;
    }
    // Warm the exact 18 alternate-period geometries off the main thread. No image
    // downloads or lowered resolution. One worker, bounded cache, no work before first paint.
    let warmedSource=null,warmedStyle=null,warmWorker=null,warmGeneration=0;
    // CSS assignments use compact object URLs instead of reparsing large escaped
    // data URLs on each tap. The Blob contains byte-for-byte the same SVG.
    const vectorUrls=new Map(),vectorBudget=4*1024*1024;
    let vectorBytes=0,vectorHits=0;
    function vectorSource(key,uri){
      if(vectorUrls.has(key)){const e=vectorUrls.get(key);vectorUrls.delete(key);vectorUrls.set(key,e);vectorHits++;return e.url}
      let blob;
      try{blob=new Blob([decodeURIComponent(uri.slice(uri.indexOf(",")+1))],{type:"image/svg+xml;charset=utf-8"})}catch{return uri}
      if(blob.size>vectorBudget)return uri;
      if(vectorBytes+blob.size>vectorBudget){
        const active=new Set(Array.from(coronaLayers()).flatMap(el=>[el.dataset.key,el.dataset.pendingKey]));
        for(const entry of timeframeRequest?.images.values()||[])active.add(entry.key);
        for(const [key,entry] of rasterCache)if(entry.backend==="demand-image")active.add(key);
        for(const [k,e] of vectorUrls){
          if(vectorBytes+blob.size<=vectorBudget)break;
          if(active.has(k))continue;
          URL.revokeObjectURL(e.url);vectorUrls.delete(k);vectorBytes-=e.bytes;
        }
      }
      if(vectorBytes+blob.size>vectorBudget)return uri;
      try{const url=URL.createObjectURL(blob);vectorUrls.set(key,{url,bytes:blob.size});vectorBytes+=blob.size;return url}catch{return uri}
    }
    function clearVectorUrls(){for(const e of vectorUrls.values())URL.revokeObjectURL(e.url);vectorUrls.clear();vectorBytes=0}

    const rasterCache=new Map();
    // Unknown/device-restricted memory keeps QA20's original cap. Chromium's broad
    // device-memory bucket permits a bounded larger cache without downsampling.
    const memoryBucket=Number(navigator.deviceMemory)||0;
    const rasterBudget=(residentOrbit&&memoryBucket>=8?80:residentOrbit&&memoryBucket>=4?64:40)*1024*1024;
    let qa21Mounted=0,qa21Reveals=0,qa21DemandHits=0,qa21DemandStored=0;
    let qa22Rasterized=0,qa22RasterFailures=0,qa22RasterLost=0,qa22UpgradeQueued=false;
    const qa22UpgradeKeys=new Set();
    const residentOwners=new Map(),visibleSprites=new WeakMap();
    let rasterBytes=0,rasterEpoch=0,rasterSize=0,rasterPrepared=0,rasterHits=0,rasterMisses=0,rasterSkipped=0,rasterWorkerHits=0;
    let rasterPlan=new Set(), lastControlInput=-Infinity, rasterWorker=null, workerRasterSupported=true;
    let directWorkerSupported=true,directWorkerReason="untested",directWorkerHits=0,directCanvasHits=0,directSurfaceSwaps=0,directFailures=0;
    const qa27DecodeKey="mf:qa27:svg-worker-capability";
    try{if(sessionStorage.getItem(qa27DecodeKey)==="svg-decode:InvalidStateError"){directWorkerSupported=false;directWorkerReason="native-image:cached-unsupported"}}catch{}
    let warmState="waiting",warmDeferred=0,warmBatches=0,warmSizeRetry=0;
    // At most one size retry is queued; valid scene creation and visibility also call warmCoronas.
    function retryWarmSize(){
      if(warmSizeRetry)return;
      warmSizeRetry=requestAnimationFrame(()=>{warmSizeRetry=0;if(canWarm()&&rasterTarget()>0)warmCoronas()});
    }
    let vectorOnly=false;try{vectorOnly=new URLSearchParams(window.parent!==window?window.parent.location.search:location.search).get("vector")==="1"}catch{}
    // QA27: continue an existing, native-size generation while its resident scene is parked.
    // Never begin a new plan offscreen, and stop on tab/app invisibility as before.
    const canWarm=()=>!document.hidden&&!document.documentElement.classList.contains("mf-inactive")&&
      (view==="Orbit"||(rasterCompositor&&rasterSize>0&&["geometry","raster","ready","partial"].includes(warmState)));
    // Never force expensive canvas work on a timer deadline while the user is interacting.
    for(const evt of ["pointerdown","pointerup","keydown","click"])document.addEventListener(evt,()=>{lastControlInput=performance.now();qa29Prioritize()},{capture:true,passive:true});
    function inputBusy(){return qa29PendingInput(150)}
    function idleWork(fn,current=()=>true){
      if(!current())return;
      const attempt=deadline=>{
        if(!current())return;
        if(inputBusy()||(deadline&&deadline.timeRemaining()<5&&(!deadline.didTimeout||(qa31StrictIdle&&performance.now()-lastControlInput<800)))){qa29BackgroundYields++;setTimeout(()=>idleWork(fn,current),50);return}
        fn();
      };
      if(window.requestIdleCallback)requestIdleCallback(attempt,{timeout:1200});else setTimeout(()=>attempt(null),50);
    }
    function rasterTarget(){
      const b=$("stage").querySelector(".bubble:not(.anchor)");
      if(!b||!b.offsetWidth)return 0;
      return Math.max(Math.min(800,Math.max(400,Math.ceil((devicePixelRatio||1)*200))),Math.ceil(b.offsetWidth*2*1.4*(devicePixelRatio||1)));
    }
    function stopWarm(){
      warmGeneration++;warmedSource=null;warmState="stopped";
      if(warmSizeRetry){cancelAnimationFrame(warmSizeRetry);warmSizeRetry=0}
      if(warmWorker){warmWorker.terminate();warmWorker=null}
      closeRasterWorker();
    }
    function releaseRasterEntry(entry){
      if(entry.surface){entry.surface.remove();entry.surface.width=entry.surface.height=0}
      if((entry.backend==="direct-image"||entry.backend==="demand-image")&&entry.image){entry.image.remove();entry.image.removeAttribute("src")}
      if(entry.url)URL.revokeObjectURL(entry.url);
    }
    function clearRaster(){
      rasterEpoch++;stopWarm();rasterPlan.clear();residentOwners.clear();qa22UpgradeKeys.clear();
      for(const layer of coronaLayers())cancelCoronaSwap(layer);
      for(const layer of coronaLayers(".symmetric-corona[data-raster]")){
        const uri=rasterCache.get(layer.dataset.key)?.uri||symmetricCache.get(layer.dataset.key);
        clearNativeSprite(layer);
        if(uri)layer.style.backgroundImage='url("'+uri+'")';else{layer.style.backgroundImage="none";delete layer.dataset.key}
        delete layer.dataset.raster;
      }
      for(const entry of rasterCache.values())releaseRasterEntry(entry);
      rasterCache.clear();rasterBytes=0;rasterSize=0;
    }
    function reserveRaster(bytes){
      if(bytes>rasterBudget)return false;
      if(rasterBytes+bytes<=rasterBudget)return true;
      const active=new Set(Array.from(coronaLayers(".symmetric-corona[data-raster]"),el=>el.dataset.key));
      for(const [key,entry] of rasterCache){
        if(rasterBytes+bytes<=rasterBudget)break;
        // Retain all admitted textures from the current 24H/7D/30D plan.
        // Do not let the final/current period evict warmed alternate periods.
        if(active.has(key)||rasterPlan.has(key))continue;
        releaseRasterEntry(entry);rasterCache.delete(key);rasterBytes-=entry.bytes;
      }
      return rasterBytes+bytes<=rasterBudget;
    }
    function closeRasterWorker(){
      const state=rasterWorker;if(!state)return;
      rasterWorker=null;state.cancel?.();state.worker.terminate();
    }
    function rasterInWorker(uri,size){
      if(!workerRasterSupported||!window.Worker||!window.OffscreenCanvas)return Promise.resolve(null);
      return new Promise(resolve=>{
        let state,timer,done=false;
        const finish=blob=>{if(done)return;done=true;clearTimeout(timer);if(state)state.cancel=null;resolve(blob)};
        const fail=()=>{workerRasterSupported=false;finish(null);if(rasterWorker===state)closeRasterWorker()};
        try{
          if(!rasterWorker){rasterWorker={worker:new Worker("/qa10-raster-worker.js"),cancel:null};rasterWorkerStarts++}
          state=rasterWorker;
          state.cancel=()=>finish(null);
          timer=setTimeout(fail,4000);
          state.worker.onmessage=({data})=>{if(!data?.blob)fail();else finish(data.blob)};
          state.worker.onerror=fail;
          state.worker.postMessage({uri,size});
        }catch{fail()}
      });
    }
    function directBitmapInWorker(uri,size){
      if(!directWorkerSupported||!window.Worker){if(!window.Worker)directWorkerReason="Worker-unavailable";return Promise.resolve(null)}
      return new Promise(resolve=>{
        let state,timer,done=false;
        const finish=bitmap=>{if(done){bitmap?.close();return}done=true;clearTimeout(timer);if(state)state.cancel=null;resolve(bitmap)};
        const fail=reason=>{directWorkerSupported=false;directWorkerReason=reason;
          if(reason==="svg-decode:InvalidStateError"){try{sessionStorage.setItem(qa27DecodeKey,reason)}catch{}}
          finish(null);if(rasterWorker===state)closeRasterWorker()};
        try{
          if(!rasterWorker){rasterWorker={worker:new Worker("/qa19-bitmap-worker.js"),cancel:null};rasterWorkerStarts++}
          state=rasterWorker;state.cancel=()=>finish(null);
          timer=setTimeout(()=>fail("timeout"),4000);
          state.worker.onmessage=({data})=>{if(data?.bitmap){if(!done)directWorkerReason="ok";finish(data.bitmap)}else fail(String(data?.error||"empty-bitmap").slice(0,80))};
          state.worker.onerror=()=>fail("worker-load-or-runtime");
          state.worker.postMessage({uri,size});
        }catch(e){fail("worker-start:"+String(e?.name||"Error"))}
      });
    }
    // Make one native surface per idle slice. Async SVG decode may run while input is active;
    // the synchronous canvas commit is deferred when input is queued or a gesture just arrived.
    // Unlike the former double 150ms wait, this asks for only one short quiet window.
    function directWork(current){
      return new Promise(resolve=>{
        const attempt=deadline=>{
          if(!current()){resolve(false);return}
          if(qa29PendingInput(80)||
             (deadline&&deadline.timeRemaining()<3&&(!deadline.didTimeout||(qa31StrictIdle&&performance.now()-lastControlInput<800)))){setTimeout(schedule,16);return}
          resolve(true);
        };
        const schedule=()=>{if(!current()){resolve(false);return}if(window.requestIdleCallback)requestIdleCallback(attempt,{timeout:100});else requestAnimationFrame(()=>setTimeout(()=>attempt(null),0))};
        schedule();
      })
    }
    function makeDirectSurface(size){
      const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
      canvas.className="qa19-surface";canvas.setAttribute("aria-hidden","true");return canvas;
    }
    function queueRasterUpgrade(key){
      if(!rasterCompositor)return;
      const entry=rasterCache.get(key);
      if(!entry?.image||entry.upgradeFailed||entry.surface)return;
      qa22UpgradeKeys.add(key);drainRasterUpgrades();
    }
    function drainRasterUpgrades(){
      if(qa22UpgradeQueued||!qa22UpgradeKeys.size||!canWarm())return;
      qa22UpgradeQueued=true;
      const epoch=rasterEpoch;
      // One native raster copy per animation frame, only in a quiet input window.
      // The original decoded image remains usable while this work is deferred.
      requestAnimationFrame(async()=>{
        try{
          if(!await directWork(()=>canWarm()&&epoch===rasterEpoch))return;
          const key=qa22UpgradeKeys.values().next().value;
          if(key===undefined)return;
          qa22UpgradeKeys.delete(key);
          const entry=rasterCache.get(key);
          if(!entry?.image||entry.surface||entry.upgradeFailed)return;
          const image=entry.image,size=image.naturalWidth;
          if(!size||image.naturalHeight!==size)return;
          let surface=null;
          try{
            surface=makeDirectSurface(size);
            const ctx=surface.getContext("2d");
            if(!ctx)throw Error("canvas unavailable");
            ctx.drawImage(image,0,0,size,size);
            if(epoch!==rasterEpoch||rasterCache.get(key)!==entry){surface.width=surface.height=0;return}
            const owner=image.parentNode||residentOwners.get(key),wasVisible=owner&&visibleSprites.get(owner)===image;
            const next={...entry,image:null,surface,backend:"dom-canvas"};
            rasterCache.set(key,next);
            if(owner){
              mountResidentSprite(owner,next);
              if(wasVisible)revealResident(owner,next);
            }
            surface.addEventListener("contextlost",()=>{
              if(rasterCache.get(key)!==next)return;
              qa22RasterLost++;
              const layer=next.surface.parentNode;
              if(layer&&visibleSprites.get(layer)===next.surface){
                clearNativeSprite(layer);layer.style.backgroundImage='url("'+next.uri+'")';delete layer.dataset.raster;
              }
              releaseRasterEntry(next);rasterCache.delete(key);rasterBytes-=next.bytes;
              warmedSource=null;
            });
            releaseRasterEntry(entry);qa22Rasterized++;surface=null;
          }catch{
            if(surface){surface.remove();surface.width=surface.height=0}
            entry.upgradeFailed=true;qa22RasterFailures++;
          }
        }finally{
          qa22UpgradeQueued=false;
          if(canWarm()&&qa22UpgradeKeys.size)drainRasterUpgrades();
        }
      });
    }
    async function prepareDirectRaster(key,uri,size,epoch,generation){
      const current=()=>canWarm()&&epoch===rasterEpoch&&generation===warmGeneration;
      if(vectorOnly||!size||!current()||rasterCache.has(key))return;
      const bytes=size*size*4;
      if(!reserveRaster(bytes)){rasterSkipped++;return}
      let bitmap=null,surface=null,image=null,backend=null;
      try{
        bitmap=await directBitmapInWorker(uri,size);
        if(!current())return;
        if(bitmap){
          if(bitmap.width!==size||bitmap.height!==size)throw Error("wrong-size");
          surface=makeDirectSurface(size);
          let renderer=null;try{renderer=surface.getContext("bitmaprenderer")}catch{}
          if(renderer){
            try{renderer.transferFromImageBitmap(bitmap);bitmap=null;backend="worker-bitmap"}catch{surface.width=surface.height=0;surface=makeDirectSurface(size)}
          }
          if(bitmap){
            if(!await directWork(current))return;
            const ctx=surface.getContext("2d");if(!ctx)throw Error("canvas-context");
            ctx.drawImage(bitmap,0,0,size,size);bitmap.close();bitmap=null;backend="worker-canvas";
          }
        }else{
          // Browser DOM SVG decoding is the compatible fallback. Decode the original
          // at the exact native dimensions and retain the decoded image itself.
          image=new Image();
          const svg=decodeURIComponent(uri.slice(uri.indexOf(",")+1)).replace(/^(<svg[^>]*?) width="\d+" height="\d+"/,'$1 width="'+size+'" height="'+size+'"');
          image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
          await image.decode();
          if(!current()||(!residentOrbit&&!await directWork(current)))return;
          if(!image.complete||!image.naturalWidth||image.naturalWidth!==size||image.naturalHeight!==size)throw Error("native-image-size");
          backend="direct-image";
        }
        if(!current()||rasterCache.has(key)||!reserveRaster(bytes))return;
        const entry={key,surface,image:backend==="direct-image"?image:null,uri,bytes,backend};
        rasterCache.set(key,entry);rasterBytes+=bytes;rasterPrepared++;
        if(residentOrbit)mountResidentSprite(residentOwners.get(key),entry);
        if(backend==="direct-image"){qa20NativeImages++;image=null;queueRasterUpgrade(key)}else{directWorkerHits++;rasterWorkerHits++}
        surface=null;
      }catch{directFailures++}finally{bitmap?.close();if(surface){surface.width=surface.height=0}if(image)image.removeAttribute("src")}
    }
    async function prepareRaster(key,uri,size,epoch,generation){
      if(directOrbit)return prepareDirectRaster(key,uri,size,epoch,generation);
      const current=()=>canWarm()&&epoch===rasterEpoch&&generation===warmGeneration;
      if(vectorOnly||!size||!current()||rasterCache.has(key))return;
      const bytes=size*size*4;
      if(!reserveRaster(bytes)){rasterSkipped++;return}
      let url=null,canvas=null;
      try{
        let blob=await rasterInWorker(uri,size);
        if(!current())return;
        if(blob)rasterWorkerHits++;
        else{
          const image=new Image();
          const svg=decodeURIComponent(uri.slice(uri.indexOf(",")+1)).replace(/^(<svg[^>]*?) width="\d+" height="\d+"/,'$1 width="'+size+'" height="'+size+'"');
          image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);await image.decode();
          if(!current())return;
          // Decode completion can resume during a gesture. Yield again before drawing.
          await new Promise(resolve=>idleWork(resolve));
          if(!current())return;
          canvas=document.createElement("canvas");canvas.width=canvas.height=size;
          const ctx=canvas.getContext("2d");if(!ctx)return;
          ctx.drawImage(image,0,0,size,size);
          blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
          canvas.width=canvas.height=0;canvas=null;
        }
        if(!blob||!current())return;
        if(!reserveRaster(bytes+blob.size)){rasterSkipped++;return}
        url=URL.createObjectURL(blob);
        const decoded=new Image();decoded.src=url;await decoded.decode();
        if(!current()||rasterCache.has(key)||!reserveRaster(bytes+blob.size))return;
        rasterCache.set(key,{url,uri,image:decoded,bytes:bytes+blob.size});rasterBytes+=bytes+blob.size;rasterPrepared++;url=null;
      }catch{/* Exact original SVG remains available */}finally{if(canvas)canvas.width=canvas.height=0;if(url)URL.revokeObjectURL(url)}
    }
    let rasterResizeTimer;
    window.addEventListener("resize",()=>{if(qa28NativeMask&&!qa50Shared)qa28ClearMask();clearTimeout(rasterResizeTimer);rasterResizeTimer=setTimeout(()=>{
      if(view!=="Orbit")return;
      const target=rasterTarget();if(target>rasterSize&&rasterSize)clearRaster();
      if(target>0){warmCoronas();qa29ScheduleMask()}
    },180)});
    window.addEventListener("pagehide",e=>{if(!e.persisted){clearRaster();clearVectorUrls();if(qa28NativeMask)qa28ClearMask()}else stopWarm()});
    document.addEventListener("visibilitychange",()=>{if(document.hidden)stopWarm();else {warmCoronas();qa29ScheduleMask();qa31QueueTint()}});
    function warmCoronas(){
      if(panorama||view!=="Orbit"||!market||snapshot||!["tempest","vortex"].includes(symmetricStyle)||!canWarm()||!window.Worker)return;
      const style=symmetricStyle,signature=JSON.stringify([style,market.rows.map(a=>[a.n,a["24H"],a["7D"],a["30D"]])]);
      if(warmedSource===signature&&warmedStyle===style){drainRasterUpgrades();return;}
      const source=market,tasks=[],keys=new Set(),owners=new Map();
      const bubbles=Array.from($("stage").querySelectorAll(".bubble"));
      // Visibility/ready messages can precede the first real scene. Never claim
      // a generation from an empty, partial or zero-width layout.
      if(!bubbles.length||source.rows.some(a=>!bubbles.some(b=>b.dataset.asset===a.n))){warmState="scene-wait";warmDeferred++;return}
      const target=rasterTarget();
      if(!target){warmState="size-wait";warmDeferred++;retryWarmSize();return}
      const size=Math.max(target,rasterSize);
      // Interleave alternate periods so a tight memory budget benefits BOTH buttons.
      const order=[...Object.keys(periods).filter(x=>x!==period),period];
      for(const priority of [order.slice(0,2),order.slice(2)]){
        for(const b of bubbles)for(const next of priority){
          const a=source.rows.find(a=>a.n===b.dataset.asset);
          if(!a||a.n==="SOL"||!Number.isFinite(a[next])||a[next]===0)continue;
          const v=amplifiedPerformance(a[next]),cap=({"24H":10,"7D":20,"30D":40})[next];
          const energy=style==="tempest"?Math.pow(Math.min(1,v/cap),.82):Math.sqrt(Math.min(1,v/10));
          const bearing=Math.atan2(Number(b.dataset.orbitY)-50,Number(b.dataset.orbitX)-50),step=Math.max(1,Math.round(energy*24)),negative=a[next]<0;
          const key=style+":"+step+":0:"+(negative?"neg":"pos")+":"+bearing.toFixed(3);
          if(!keys.has(key)){
            keys.add(key);tasks.push({key,style,step,negative,bearing,dpr:devicePixelRatio||1});
            if(residentOrbit)owners.set(key,b.querySelector(".symmetric-corona"));
          }
        }
      }
      if(!tasks.length){stopWarm();rasterPlan.clear();warmState="no-flares";return}
      if(target>rasterSize&&rasterSize)clearRaster();
      stopWarm();warmedSource=signature;warmedStyle=style;
      const generation=warmGeneration;
      rasterPlan=keys;warmBatches++;warmState="scheduled";
      if(residentOrbit){
        residentOwners.clear();for(const [key,layer] of owners)residentOwners.set(key,layer);
        const active=new Set(coronaLayers().map(layer=>layer.dataset.key));
        for(const [key,entry] of rasterCache){
          if(!keys.has(key)&&!active.has(key)){releaseRasterEntry(entry);rasterCache.delete(key);rasterBytes-=entry.bytes}
          else if(keys.has(key)){mountResidentSprite(owners.get(key),entry);queueRasterUpgrade(key)}
        }
      }
      // Yield the first usable frame. Then begin geometry immediately off-thread.
      requestAnimationFrame(()=>setTimeout(()=>{
        if(generation!==warmGeneration||!canWarm()){if(generation===warmGeneration){warmedSource=null;warmState="stopped"}return}
        const measured=rasterTarget();
        if(!measured){warmedSource=null;warmState="size-wait";retryWarmSize();return}
        if(measured>size){warmedSource=null;warmCoronas();return}
        try{
          const w=new Worker("/qa08-corona-worker.js");warmWorker=w;warmState="geometry";
          const epoch=rasterEpoch;rasterSize=Math.max(rasterSize,size);
          const queue=[],vectorQueue=[],pending=new Set();let rasterBusy=0,vectorBusy=false,remaining=tasks.length;
          const drainVectors=()=>{
            if(vectorBusy||!vectorQueue.length)return;vectorBusy=true;
            idleWork(()=>{
              vectorBusy=false;
              if(generation!==warmGeneration||!canWarm()){vectorQueue.length=0;return}
              const [key,uri]=vectorQueue.shift();vectorSource(key,uri);drainVectors();
            });
          };
          const drain=()=>{
            const limit=residentOrbit&&!directWorkerSupported?2:1;
            if(rasterBusy>=limit||vectorOnly)return;
            if(!queue.length){if(!rasterBusy&&remaining===0&&generation===warmGeneration){closeRasterWorker();const ready=[...rasterPlan].filter(k=>rasterCache.has(k)).length;warmState=ready===rasterPlan.size?"ready":ready?"partial":"vector-fallback"}return}
            rasterBusy++;warmState="raster";
            // Dispatch one off-thread raster at a time without the main-thread
            // idle deadline. Main-thread canvas fallback remains input-gated.
            const item=queue.shift();
            const dispatch=async()=>{
              if(generation!==warmGeneration||!canWarm()||epoch!==rasterEpoch){queue.length=0;rasterBusy--;if(generation===warmGeneration)warmedSource=null;return}
              // Alternate periods were interleaved first. Preserve this order
              // instead of consuming the memory budget on the current frame.
              // A newly queued touch wins over background decode. The tap itself
              // can still prepare an exact missing texture via the atomic path.
              if(residentOrbit&&qa29PendingInput(view==="Orbit"?64:150)){qa29BackgroundYields++;setTimeout(dispatch,24);return}
              const [key,uri]=item;
              await prepareRaster(key,uri,size,epoch,generation);rasterBusy--;drain();drain();
            };
            if(directOrbit||(workerRasterSupported&&window.OffscreenCanvas))setTimeout(dispatch,0);
            else idleWork(dispatch);
          };
          const enqueue=(key,uri)=>{
            // Vector conversion is synchronous; avoid running it in an input-heavy worker callback.
            if(!vectorUrls.has(key)){vectorQueue.push([key,uri]);drainVectors()}
            if(!vectorOnly&&!rasterCache.has(key)){queue.push([key,uri]);drain()}
          };
          // The worker only makes geometry. Complete it independently of raster decoding.
          const finish=()=>{if(--remaining===0){w.terminate();if(warmWorker===w)warmWorker=null;if(vectorOnly)warmState="vector-only";else drain()}};
          w.onmessage=({data:m})=>{
            if(warmWorker!==w||generation!==warmGeneration||!pending.delete(m?.key))return;
            if(typeof m.uri==="string"){
              if(!symmetricCache.has(m.key)){if(symmetricCache.size>=64)symmetricCache.delete(symmetricCache.keys().next().value);symmetricCache.set(m.key,m.uri)}
              enqueue(m.key,m.uri);
            }else{warmedSource=null;warmState="geometry-error"}
            finish();
          };
          w.onerror=()=>{w.terminate();if(warmWorker===w)warmWorker=null;if(generation===warmGeneration){remaining=0;warmedSource=null;drain()}};
          for(const task of tasks){
            const uri=symmetricCache.get(task.key);
            if(uri){enqueue(task.key,uri);finish()}else{pending.add(task.key);w.postMessage(task)}
          }
        }catch{warmedSource=null;warmState="worker-error"}
      },0));
    }
    const coronaPending=new WeakMap();
    function cancelCoronaSwap(layer){const ticket=coronaPending.get(layer);if(!ticket&&!layer.dataset.pendingKey)return;coronaPending.delete(layer);delete layer.dataset.pendingKey;try{ticket?.image?.removeAttribute("src")}catch{}}
    function clearNativeSprite(layer){
      if(residentOrbit){
        const previous=visibleSprites.get(layer);
        if(previous){
          if(previous.hasAttribute("data-qa21-resident"))previous.removeAttribute("data-qa21-visible");
          else previous.remove();
        }
        visibleSprites.delete(layer);
        delete layer.dataset.sprite;
      }else if(layer.dataset.sprite){layer.replaceChildren();delete layer.dataset.sprite}
    }
    function spriteNode(entry){
      if(entry?.surface?.width>0&&entry.surface.height>0)return entry.surface;
      if(entry?.image?.complete&&entry.image.naturalWidth)return entry.image;
      return null;
    }
    function decorateSprite(node){
      if(node.tagName==="IMG"&&node.className!=="qa18-sprite"){
        node.className="qa18-sprite";node.alt="";node.setAttribute("aria-hidden","true");
      }
    }
    function mountResidentSprite(layer,entry){
      if(!residentOrbit||!layer||!entry?.key)return false;
      const node=spriteNode(entry);
      if(!node||(node.parentNode&&node.parentNode!==layer))return false;
      decorateSprite(node);
      if(node.parentNode!==layer){
        node.setAttribute("data-qa21-resident","");
        node.removeAttribute("data-qa21-visible");
        layer.append(node);qa21Mounted++;
      }else node.setAttribute("data-qa21-resident","");
      return true;
    }
    function revealResident(layer,entry){
      if(!residentOrbit)return false;
      const node=spriteNode(entry);
      if(!node||(node.parentNode&&node.parentNode!==layer))return false;
      decorateSprite(node);
      if(entry.key)mountResidentSprite(layer,entry);
      const old=visibleSprites.get(layer);
      if(old!==node){
        if(old){
          if(old.hasAttribute("data-qa21-resident"))old.removeAttribute("data-qa21-visible");
          else old.remove();
        }
        if(node.parentNode!==layer)layer.append(node);
        node.setAttribute("data-qa21-visible","");
        visibleSprites.set(layer,node);qa21Reveals++;
      }
      layer.style.backgroundImage="none";
      layer.dataset.sprite="1";nativeSpriteSwaps++;
      if(entry.surface)directSurfaceSwaps++;
      return true;
    }
    function installPreparedSprite(layer,raster){
      if(residentOrbit)return revealResident(layer,raster);
      const surface=raster?.surface;
      if(directOrbit&&surface&&surface.width>0&&surface.height>0&&(!surface.parentNode||surface.parentNode===layer)){
        layer.style.backgroundImage="none";
        if(surface.parentNode!==layer)layer.replaceChildren(surface);
        layer.dataset.sprite="1";nativeSpriteSwaps++;directSurfaceSwaps++;return true;
      }
      const image=raster?.image;
      if(!nativeOrbit||!image||!image.complete||!image.naturalWidth||
        (image.parentNode&&image.parentNode!==layer))return false;
      // A decoded image is owned by the bounded existing raster cache, never cloned.
      if(image.className!=="qa18-sprite"){image.className="qa18-sprite";image.alt="";image.setAttribute("aria-hidden","true")}
      layer.style.backgroundImage="none";
      if(image.parentNode!==layer)layer.replaceChildren(image);
      layer.dataset.sprite="1";nativeSpriteSwaps++;return true;
    }
    function swapCorona(layer,key,source,raster,filter,scale,opacity){
      const ready=timeframeCommitImages?.get(layer);
      const prepared=ready?.key===key?ready:null;
      const apply=(image=null)=>{
        if(layer.style.filter!==filter)layer.style.filter=filter;
        if(layer.style.scale!==scale)layer.style.scale=scale;
        if(layer.style.opacity!==opacity)layer.style.opacity=opacity;
        if(layer.dataset.key!==key||Boolean(layer.dataset.raster)!==Boolean(raster)){
          if(!installPreparedSprite(layer,raster)&&!installPreparedSprite(layer,image?{image}:null)){
            clearNativeSprite(layer);layer.style.backgroundImage='url("'+source+'")';
          }else if(image&&!raster)qa20VectorSwaps++;
          layer.dataset.key=key;
          if(raster){layer.dataset.raster="1";rasterHits++}else{delete layer.dataset.raster;rasterMisses++}
        }
      };
      if(layer.dataset.key===key||raster||!layer.dataset.key||prepared){
        cancelCoronaSwap(layer);apply(prepared?.image||null);return;
      }
      // Keep previous corona until exact replacement decodes. Superseded taps cannot
      // commit stale artwork. No fade or delay for admitted native rasters.
      const pending=coronaPending.get(layer);
      if(pending?.key===key&&pending.source===source){pending.apply=apply;return}
      cancelCoronaSwap(layer);const image=new Image();const ticket={key,source,apply,image};coronaPending.set(layer,ticket);layer.dataset.pendingKey=key;
      const finish=()=>{if(coronaPending.get(layer)!==ticket)return;coronaPending.delete(layer);delete layer.dataset.pendingKey;if(layer.isConnected&&!layer.hidden)ticket.apply(image.complete&&image.naturalWidth?image:null)};
      image.src=source;
      if(typeof image.decode==="function")image.decode().then(finish,finish);
      else if(image.complete)finish();else{image.onload=finish;image.onerror=finish}
    }
    function coronaSpec(b,a,energy,visualReturn,targetPeriod){
      const isPulsar=symmetricStyle==="pulsar",cap=({"24H":10,"7D":20,"30D":40})[targetPeriod]||10;
      const dramatic=dramaticStyles.includes(symmetricStyle);
      const visualEnergy=dramatic?Math.pow(Math.min(1,visualReturn/cap),.82):isPulsar?Math.sqrt(Math.min(1,visualReturn/cap)):energy;
      const headroom=flareHeadroom(visualReturn,dramatic||isPulsar?cap:10);
      const filter=headroom>0?'brightness('+ (1+.45*headroom) +')':'none',scale=String(1+.10*headroom);
      const rays=isPulsar?Math.round(6+16*visualEnergy):0;
      const angled=dramatic||["vortex","ripples","magnetic","crystal","pulsar","waves"].includes(symmetricStyle);
      const bearing=angled?Math.atan2(Number(b.dataset.orbitY)-50,Number(b.dataset.orbitX)-50):0;
      const step=Math.max(1,Math.round(visualEnergy*24)),key=symmetricStyle+":"+step+":"+rays+":"+(a.v<0?"neg":"pos")+":"+bearing.toFixed(3);
      const opacity=String(dramatic?Math.min(1,.10+visualEnergy*1.28):Math.min(1,.08+visualEnergy*1.25));
      return {key,step,rays,bearing,filter,scale,opacity};
    }
    function usableRaster(key,layer){
      const cached=rasterCache.get(key);
      return cached?.surface&&(cached.surface.width===0||(cached.surface.parentNode&&cached.surface.parentNode!==layer))?null:cached?.image&&cached.image.parentNode&&cached.image.parentNode!==layer?null:cached;
    }
    function exactVectorSource(key,step,negative,rays,bearing){
      return vectorUrls.has(key)?vectorSource(key,""):vectorSource(key,coronaUri(symmetricStyle,step,negative,rays,bearing));
    }
    function applySymmetricCorona(b,a,enabled,strength,energy,visualReturn){
      const layer=b.querySelector(".symmetric-corona"),original=b.querySelector(".performance-tongues");
      if(!layer||!original)return;
      if(!original.hidden)original.hidden=true;
      const hide=!enabled||strength===0;if(layer.hidden!==hide)layer.hidden=hide;
      if(layer.hidden){cancelCoronaSwap(layer);return;}
      const {key,step,rays,bearing,filter,scale,opacity}=coronaSpec(b,a,energy,visualReturn,period);
      const raster=usableRaster(key,layer);
      const unchanged=layer.dataset.key===key&&Boolean(layer.dataset.raster)===Boolean(raster);
      const prepared=timeframeCommitImages?.get(layer);
      const source=unchanged?null:raster?.url||raster?.uri||(prepared?.key===key?prepared.source:exactVectorSource(key,step,a.v<0,rays,bearing));
      swapCorona(layer,key,source,raster,filter,scale,opacity);
    }
    // Seven magnitude bands; the 24H view uses the amplified value, both signs symmetrically.
    const tendrilBands=[
      {min:0,label:"Really small",count:2,reach:7,energy:.12,opacity:.38,width:.85,forks:0},
      {min:1,label:"Small",count:4,reach:12,energy:.25,opacity:.57,width:1.02,forks:0},
      {min:4,label:"Medium",count:6,reach:18,energy:.40,opacity:.73,width:1.18,forks:0},
      {min:8,label:"Large",count:9,reach:24,energy:.55,opacity:.84,width:1.32,forks:3},
      {min:12,label:"High",count:13,reach:29,energy:.70,opacity:.92,width:1.45,forks:6},
      {min:20,label:"Extremely high",count:19,reach:35,energy:.86,opacity:.97,width:1.55,forks:13},
      {min:30,label:"Insanely high",count:26,reach:41,energy:1,opacity:1,width:1.65,forks:26}
    ];
    function tendrilBand(value){
      const x=Math.abs(value);
      for(let i=tendrilBands.length-1;i>=0;i--)if(x>=tendrilBands[i].min)return tendrilBands[i];
      return tendrilBands[0];
    }
    function applyPerformanceCorona(b,a){
      const enabled=view==="Orbit"&&!snapshot&&a.n!=="SOL"&&Number.isFinite(a.v);
      b.classList.toggle("performance-corona",enabled);
      // Same amplified magnitude for both signs, with original style-specific geometry caps.
      const visualReturn=enabled?amplifiedPerformance(a.v):0;
      const headroom=flareHeadroom(visualReturn,10);
      const strength=Math.min(1,visualReturn/10);
      // Daily moves use the amplified value; weekly and monthly preserve the approved raw bands.
      const band=tendrilBand(period==="24H"?visualReturn:a.v),isTendrils=symmetricStyle==="tendrils";
      const energy=isTendrils?(enabled&&visualReturn>0?band.energy:0):Math.sqrt(strength);
      const flareKey=energy+":"+headroom;
      if(b.dataset.flareKey!==flareKey){
        b.dataset.flareKey=flareKey;
        b.style.setProperty("--flare-primary",String(.55+.45*energy));
        b.style.setProperty("--flare-secondary",String(.12+.88*energy));
        b.style.setProperty("--flare-reach",String(1+.12*energy+.06*headroom));
        b.style.setProperty("--flare-light",String(1+.6*energy+.45*headroom));
      }
      if(b.dataset.coronaStyle!==symmetricStyle)b.dataset.coronaStyle=symmetricStyle;
      if(symmetricStyle!=="tendrils"){applySymmetricCorona(b,a,enabled,strength,energy,visualReturn);return;}
      const alternate=b.querySelector(".symmetric-corona");if(alternate){cancelCoronaSwap(alternate);if(!alternate.hidden)alternate.hidden=true;}
      const original=b.querySelector(".performance-tongues");if(original&&original.hidden)original.hidden=false;
      // Distinct, rim-anchored plasma tongues. Deterministic geometry, not random price motion.
      const layer=b.querySelector(".performance-tongues");
      if(layer){
        const key=enabled&&visualReturn>0?band.label+":"+(a.v<0?"neg":"pos"):"off";
        if(layer.dataset.key!==key){
          layer.dataset.key=key;
          if(!enabled||strength===0){layer.replaceChildren();}
          else{
            const n=band.count, seed=Object.keys(ids).indexOf(a.n)*.71;
            const polar=(r,angle)=>[50+r*Math.cos(angle),50+r*Math.sin(angle)].map(x=>x.toFixed(2)).join(" ");
            const paths=[];
            for(let k=0;k<n;k++){
              const angle=2*Math.PI*k/n+seed+.16*Math.sin(k*2.7+seed);
              const reach=band.reach*(.65+.35*Math.abs(Math.sin(k*1.91+seed)));
              const bend=.10*Math.sin(k*2.31+seed);
              const d="M "+polar(47,angle)+" C "+polar(54+reach*.12,angle+bend)+" "+polar(49+reach*.68,angle-bend*.55)+" "+polar(50+reach,angle+bend*.35);
              paths.push('<path class="flare-soft" d="'+d+'"/><path class="flare-hot" d="'+d+'"/>');
              if(Math.floor((k+1)*band.forks/n)>Math.floor(k*band.forks/n)){const fork="M "+polar(49+reach*.36,angle+bend*.2)+" Q "+polar(50+reach*.65,angle+.12)+" "+polar(50+reach*.82,angle+.23);paths.push('<path class="flare-fork" d="'+fork+'"/>');}
            }
            layer.innerHTML=paths.join("");
          }
        }
        setStyleIfChanged(layer,"--tongue-opacity",String(enabled&&visualReturn>0?band.opacity:0));
        setStyleIfChanged(layer,"--tongue-width",String(band.width));
        if(layer.style.scale!=="1")layer.style.scale="1";
      }
      if(enabled){const info=(b.getAttribute("aria-label")||a.n)+" · Corona: "+fmt(a.v)+" vs SOL"+(visualReturn>0?" · "+band.label+" intensity ("+band.count+" tendrils)":"");setAttrIfChanged(b,"aria-label",info);if(b.title!==info)b.title=info;}
    }
    function applySonarVisual(b,a){
      const state=sonarState(a.n),on=view==="Orbit"&&!snapshot;
      b.classList.toggle("sonar-orb",on);
      if(!on){delete b.dataset.sonarStyleKey;b.removeAttribute("data-sonar-level");b.querySelector("span").textContent=fmtRadar(shown(a));b.setAttribute("aria-label",a.n+" "+(ownUsd(a)?"USD change ":"")+fmtRadar(shown(a)));b.removeAttribute("title");return;}
      const profile=state&&sonarProfiles[state.level];
      const level=profile?String(state.level):"unknown",wasUnknown=b.dataset.sonarLevel==="unknown";if(b.dataset.sonarLevel!==level)b.dataset.sonarLevel=level;
      const isCore=a.n==="SOL",lo=profile?(isCore?Math.max(.84,profile.lo):profile.lo):1,hi=profile?(isCore?Math.min(1.10,profile.hi):profile.hi):1;
      if(wasUnknown&&profile&&b.isConnected&&!b.classList.contains("qa42-sonar-enter")){
        b.style.setProperty("--qa42-entry-scale",String(1/lo));b.classList.add("qa42-sonar-enter");
      }
      const sonarStyleKey=lo+":"+hi+":"+(profile?.seconds||6);
      if(b.dataset.sonarStyleKey!==sonarStyleKey){
        b.dataset.sonarStyleKey=sonarStyleKey;
      b.style.setProperty("--sonar-lo",lo);b.style.setProperty("--sonar-hi",hi);
      b.style.setProperty("--sonar-mid",(lo+hi)/2);
      b.style.setProperty("--sonar-period",(profile?.seconds||6)+"s");
      // Scale the labels by a small fraction of the actual V14 glass motion.
      b.style.setProperty("--logo-low",String(1+(lo-1)*.12));
      b.style.setProperty("--logo-high",String(1+(hi-1)*.12));
      b.style.setProperty("--text-low",String(1+(lo-1)*.07));
      b.style.setProperty("--text-high",String(1+(hi-1)*.07));
      }
      const label=b.querySelector("span"),reading=fmtRadar(shown(a));if(label.textContent!==reading)label.textContent=reading;
      const name=profile?state.label:"Daily Sonar state unavailable";
      const detail=a.n+" · "+name+" · "+(state?.day||sonarAsOf||"date unavailable")+" · "+period+" "+(ownUsd(a)?"USD change":metric)+": "+fmtRadar(shown(a));
      if(b.title!==detail)b.title=detail;setAttrIfChanged(b,"aria-label",detail);
    }
    function val(a) {
      return snapshot ? a.v : metric === "vs SOL" ? a.v : metric === "Volume activity" ? a.vol : null;
    }
    /* SOL is the benchmark, so its vs SOL value is always 0. In the vs SOL view the SOL center shows its own USD change for the selected period instead. */
    const ownUsd=a=>!snapshot&&metric==="vs SOL"&&a.n==="SOL"&&Number.isFinite(a.own?.[period]);
    const shown=a=>ownUsd(a)?a.own[period]:val(a);
    // Summary cards always show price performance independently of the plotted metric.
    const summaryOwnUsd=a=>!snapshot&&a.n==="SOL";
    const summaryPerformance=a=>summaryOwnUsd(a)?a.own?.[period]??null:a.v;
    const summaryPerformanceLabel=(a,includePeriod=false)=>snapshot?"Unusual behavior":(includePeriod?period+" ":"")+(summaryOwnUsd(a)?"USD change":includePeriod?"performance vs SOL":"Performance vs SOL");
    let volumeHistory=null,volumeLoading=false,volumeFailed=false,volumeAttempt=0,volumeHydrated=false,qa28VolumeFetchMs=null,qa28CacheChecked=false;
    const volumeCacheKey="mf:historical-turnover:v1",volumeFreshMs=3600000,volumeMaxAge=86400000;
    let qa34HistoryStatus="not-requested",qa34NextRetry=0;
    let qa41ServerRetry=0,qa41RetryTimer=null,qa41AutoRetries=0;
    const qa41Transport=()=>["network","timeout","offline"].includes(qa34HistoryStatus);
    const qa41Online=()=>globalThis.navigator?.onLine!==false;
    function qa41ClearRetry(){if(qa41RetryTimer!==null){clearTimeout(qa41RetryTimer);qa41RetryTimer=null}}
    function qa41ScheduleRetry(){
      qa41ClearRetry();
      if(!volumeFailed||qa41AutoRetries>=2||document.hidden||!qa41Online()||!needsVolumeHistory())return;
      const wait=Math.max(1000,qa34NextRetry-Date.now(),qa41ServerRetry-Date.now(),volumeAttempt+30000-Date.now());
      qa41RetryTimer=setTimeout(()=>{
        qa41RetryTimer=null;
        if(document.hidden||!qa41Online()||!needsVolumeHistory()||volumeLoading)return;
        qa41AutoRetries++;void loadVolumeHistory(false);
      },wait);
      qa41RetryTimer?.unref?.();
    }
    function qa41ResumeHistory(reconnected=false,manual=false){
      if(!needsVolumeHistory()||volumeLoading||document.hidden||!qa41Online())return;
      if(manual||reconnected)qa41AutoRetries=0;
      // Only bypass a local transport cooldown, never an upstream Retry-After.
      if((manual||reconnected)&&qa41Transport()&&Date.now()>=qa41ServerRetry&&(reconnected||Date.now()-volumeAttempt>=5000)){
        qa34NextRetry=0;volumeAttempt=0;
      }
      if(Date.now()>=Math.max(qa34NextRetry,qa41ServerRetry)&&Date.now()-volumeAttempt>=30000)void loadVolumeHistory(false);
      else qa41ScheduleRetry();
    }
    const qa34ErrorCodes=new Set(["rate-limit","provider-auth","provider-config","provider-5xx","provider-http","timeout","network","no-complete-window","partial-refresh","unexpected","invalid-json","invalid-snapshot","older-snapshot","http-502","http-503","http-504","http-401","http-403","http-429","http-error"]);
    function qa34Failure(code){const e=new Error(code);e.qa34Code=code;return e}
    async function qa34FetchHistory(options,ms){
      // AbortController works without depending on AbortSignal.timeout; keep timeout through body decode.
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
      try{
        let shared=null;try{if(options.cache!=="only-if-cached"&&window.parent!==window&&window.parent.origin===window.origin)shared=window.parent.mfHistoryResponse}catch{}
        const r=shared?await shared():await fetch("/api/volume-history",{...options,priority:"low",signal:controller.signal});
        let d;try{d=await r.json()}catch{if(r.ok)throw qa34Failure("invalid-json")}
        if(!r.ok){
          const retry=Number(r.headers?.get("Retry-After"));
          if(options.cache!=="only-if-cached"&&Number.isFinite(retry)&&retry>0){qa41ServerRetry=Math.max(qa41ServerRetry,Date.now()+Math.max(30,Math.min(300,retry))*1000);qa34NextRetry=Math.max(qa34NextRetry,qa41ServerRetry)}
          const candidate=qa34ErrorCodes.has(d?.code)?d.code:"http-"+r.status;
          throw qa34Failure(qa34ErrorCodes.has(candidate)?candidate:"http-error");
        }
        return d;
      }catch(e){throw qa34Failure(controller.signal.aborted?"timeout":e?.qa34Code||"network")}finally{clearTimeout(timer)}
    }
    function qa34PersistVolume(next){
      try{localStorage.setItem(volumeCacheKey,JSON.stringify({source:"CoinGecko",asOf:next.asOf,sampleThrough:next.sampleThrough,stale:next.stale,rows:[...next.rows.values()]}))}catch{}
    }
    function validateVolumeSnapshot(d,now=Date.now()){
      if(d?.source!=="CoinGecko"||!Array.isArray(d.rows)||d.rows.length!==Object.keys(ids).length)return null;
      const at=Date.parse(d.asOf);
      if(!Number.isFinite(at)||at>now+120000||now-at>=volumeMaxAge)return null;
      const allowed=new Set(Object.values(ids)),rows=new Map();
      let sampleThrough=null;
      if(d.sampleThrough!=null){
        const through=Date.parse(d.sampleThrough),midnight=Math.floor(at/86400000)*86400000;
        if(!Number.isFinite(through)||through%86400000!==0||through>midnight||through<midnight-86400000)return null;
        sampleThrough=new Date(through).toISOString();
      }
      for(const row of d.rows){
        if(!row||!allowed.has(row.id)||rows.has(row.id))return null;
        for(const p of ["7D","30D"])if(row[p]!==null&&(!Number.isFinite(row[p])||row[p]<0))return null;
        rows.set(row.id,{id:row.id,"7D":row["7D"],"30D":row["30D"]});
      }
      if(![...rows.values()].some(row=>Number.isFinite(row["7D"])||Number.isFinite(row["30D"])))return null;
      return {at,asOf:d.asOf,sampleThrough,stale:d.stale===true,rows};
    }
    function hydrateVolume(){
      if(volumeHydrated)return;
      volumeHydrated=true;
      try{volumeHistory=validateVolumeSnapshot(JSON.parse(localStorage.getItem(volumeCacheKey)));if(volumeHistory)qa34HistoryStatus="local-cache"}catch{}
    }
    function expireVolume(now=Date.now()){
      if(volumeHistory&&now-volumeHistory.at>=volumeMaxAge)volumeHistory=null;
    }
    function volumeCoverage(p){return volumeHistory?[...volumeHistory.rows.values()].filter(row=>Number.isFinite(row[p])).length:0}
    function volumeIsSaved(now=Date.now()){return !!volumeHistory&&(volumeFailed||volumeHistory.stale||now-volumeHistory.at>=volumeFreshMs)}
    function volumeTimestamp(){
      if(!volumeHistory)return "";
      return volumeHistory.sampleThrough?"Through "+volumeHistory.sampleThrough.slice(0,10)+" UTC · fetched "+new Date(volumeHistory.at).toLocaleTimeString():new Date(volumeHistory.at).toLocaleString();
    }
    const volumeLabel=()=>period==="24H"?"24h volume / market cap":period+" average daily turnover";
    // Empty-state wording must follow the requested metric, never a different request.
    function emptyMetricMessage(fallback="No readings available"){
      if(snapshot)return fallback;
      if(metric==="Volume activity"&&period!=="24H"){
        if(volumeLoading)return "Loading "+volumeLabel()+"…";
        if(volumeFailed)return "Historical turnover unavailable";
      }
      if(loading)return "Loading market data…";
      return fallback;
    }
    function volumeNote(a){if(snapshot)return "Not available for recorded example";if(period==="24H")return "Latest 24h market snapshot";if(volumeLoading&&!Number.isFinite(a.vol))return "Loading historical turnover…";if(!Number.isFinite(a.vol))return !volumeHistory&&!volumeFailed?"Historical turnover · open Info or Volume activity to load":"Historical turnover unavailable";const stamp=volumeTimestamp();return (volumeIsSaved()?"Saved daily turnover":"Daily turnover snapshots")+(volumeFailed?" · refresh unavailable":volumeLoading?" · refreshing":"")+(stamp?" · "+stamp:"");}
    const visibleVolumeSummary=()=>panorama||window.parent===window||document.documentElement.classList.contains("details-open")||matchMedia("(orientation:landscape) and (max-height:650px), (min-width:700px) and (min-height:651px), (min-width:1000px) and (min-height:400px)").matches;
    let parentInfoOpen=false;
    function needsVolumeHistory(){
      if(snapshot||!(metric==="Volume activity"||period!=="24H"&&(parentInfoOpen||visibleVolumeSummary())))return false;
      hydrateVolume();expireVolume();
      return !volumeHistory||volumeFailed||volumeHistory.stale||volumeCoverage("7D")<Object.keys(ids).length||volumeCoverage("30D")<Object.keys(ids).length||Date.now()-volumeHistory.at>=volumeFreshMs;
    }
    async function qa28CheckLocalHttpCache(){
      if(qa28CacheChecked||volumeHistory||volumeLoading||document.hidden)return;
      qa28CacheChecked=true;
      try{
        const next=validateVolumeSnapshot(await qa34FetchHistory({cache:"only-if-cached",mode:"same-origin"},1500));
        if(!next||volumeHistory||volumeLoading||volumeAttempt)return;
        volumeHistory=next;qa34HistoryStatus="http-cache";qa34PersistVolume(next);
        qa28WarmVolumeStates();updateVolumeDetails();
      }catch{}
    }
    function updateVolumeDetails(){if(period==="24H"||snapshot)return;if(metric==="Volume activity"){present();return}for(const a of data)a.vol=volumeHistory?.rows.get(ids[a.n])?.[period]??null;if(parentInfoOpen||visibleVolumeSummary())showDetail()}
    async function loadVolumeHistory(renderStart=true){
      hydrateVolume();expireVolume();
      const now=Date.now();
      if(volumeLoading||now-volumeAttempt<30000||now<Math.max(qa34NextRetry,qa41ServerRetry))return;
      if(!qa41Online()){volumeFailed=true;qa34HistoryStatus="offline";qa33SchedulePerf();if(renderStart)updateVolumeDetails();else idleWork(()=>updateVolumeDetails());return}
      qa41ClearRetry();
      volumeAttempt=now;volumeLoading=true;volumeFailed=false;qa34HistoryStatus="loading";const volumeStart=performance.now();
      if(renderStart)updateVolumeDetails();
      // Let the current mode/timeframe commit synchronously before starting the network work.
      await new Promise(resolve=>setTimeout(resolve,0));
      try{
        const d=await qa34FetchHistory({},12000),next=validateVolumeSnapshot(d);
        if(!next)throw qa34Failure("invalid-snapshot");
        if(volumeHistory&&(next.at<volumeHistory.at||volumeHistory.sampleThrough&&next.sampleThrough&&next.sampleThrough<volumeHistory.sampleThrough))throw qa34Failure("older-snapshot");
        // Keep the previous complete, coherent snapshot rather than mixing times or losing known readings.
        if(volumeHistory&&[...volumeHistory.rows].some(([id,row])=>["7D","30D"].some(p=>Number.isFinite(row[p])&&!Number.isFinite(next.rows.get(id)?.[p]))))throw qa34Failure("partial-refresh");
        volumeHistory=next;const complete=[...next.rows.values()].every(row=>Number.isFinite(row["7D"])&&Number.isFinite(row["30D"]));volumeFailed=next.stale||!complete;qa34HistoryStatus=next.stale?"saved-server":complete?"ready":"partial";qa34NextRetry=volumeFailed?Date.now()+30000:0;if(!volumeFailed){qa41AutoRetries=0;qa41ServerRetry=0}
        qa34PersistVolume(next);if(qa77Resident)qa31QueueTint();
      }catch(e){volumeFailed=true;qa34HistoryStatus=e?.qa34Code||"network";qa34NextRetry=Math.max(qa34NextRetry,Date.now()+30000)}
      finally{
        qa28VolumeFetchMs=performance.now()-volumeStart;volumeLoading=false;expireVolume();qa41ScheduleRetry();
        // Truthful data becomes immediately available to the next tap; only the passive redraw waits.
        idleWork(()=>{updateVolumeDetails();qa23ScheduleVolumePrep();qa33SchedulePerf()});
        qa33SchedulePerf();
      }
    }
    let detailFrame = null;
    function scheduleVisibleDetail(){
      if(detailFrame===null)detailFrame=requestAnimationFrame(()=>{
        detailFrame=null;
        if(parentInfoOpen||visibleVolumeSummary())showDetail();
      });
    }
    function syncSpectrumSelection() {
      for (const b of document.querySelectorAll(".half[role=button]")) {
        b.setAttribute("aria-pressed", String(b.dataset.asset === selected));
      }
    }
    function wireSpectrumKeys(h) {
      let spaceHeld = false;
      h.onkeydown = e => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) h.click();
        } else if (e.key === " ") {
          e.preventDefault();
          if (!e.repeat) spaceHeld = true;
        }
      };
      h.onkeyup = e => {
        if (e.key === " ") {
          e.preventDefault();
          if (spaceHeld) { spaceHeld = false; h.click(); }
        }
      };
      h.onblur = () => { spaceHeld = false; };
    }
    function selectRadarAsset(symbol) {
      selected = symbol;
      syncSpectrumSelection();
      // Forward every tap in the gesture. Only the visual details can wait.
      window.dispatchEvent(new CustomEvent("mf:user-selection", {detail: symbol, cancelable: true}));
      if(parentInfoOpen||visibleVolumeSummary())scheduleVisibleDetail();
    }
    const performanceSamples=[];
    let performanceEnabled=false;try{performanceEnabled=(()=>{const l=window.parent!==window?window.parent.location:location;return new URLSearchParams(l.search).get("perf")==="1"||new URLSearchParams(l.hash.slice(1)).get("perf")==="1"})()}catch{}
    let perfTicket=0,qa30Verbose=qa30Param("detail")==="1",qa31PerfTimer=0,qa31PerfPending=null;
    let qa33PerfBase="";
    function qa33Suffix(){
      return " | tap "+qa33Touch.accepted+"/"+qa33Touch.attempt+" · cancel "+qa33Touch.cancel+" (move/off/sys "+qa33Touch.move+"/"+qa33Touch.off+"/"+qa33Touch.system+") · edge/gap "+qa33Touch.edge+"/"+qa33Touch.gap+" · dup "+qa33Touch.duplicate+" · same "+qa33Touch.same+" · click "+qa33Touch.click+(qa50Shared?" | shared mask "+(qa50SharedImage?"1/1":"0/1")+" "+qa29MaskStatus:"")+(qa35Instant?" | instant "+qa31TintCache.size+"/"+qa31TintColors().length+" "+(qa31TintFailed||!window.Worker||!window.OffscreenCanvas?"fallback":qa31TintBusy?"warming":"idle"):"")+(qa36Precision?" | precision75 "+(qa36Composite?"GPU isolate":"control"):"")+(qa37CanvasEnabled?(qa74DirectGL?" | zero-copy ":qa38Direct?" | direct ":" | canvas ")+(qa37Failed?"fallback:"+qa37Failed:qa37Ready?qa37Ack+"/"+qa37Revision+" "+(qa37Cost==null?"":qa37Cost.toFixed(1)+"ms draw "+qa37CommitMs.toFixed(1)+"ms commit"):"warming"):"")+(qa78Pixi?" | Pixi "+(qa78Failure?"fallback:"+qa78Failure:qa78Frame?"1 context · "+qa78Ack+"/"+qa78Revision+" · "+qa78Frame.cost.toFixed(1)+"ms commit":"warming"):"")+" | history "+qa34HistoryStatus+" "+volumeCoverage("7D")+"/"+volumeCoverage("30D")+(qa28VolumeFetchMs==null?"":" "+Math.round(qa28VolumeFetchMs)+"ms");
    }
    function qa33SchedulePerf(){
      if(!performanceEnabled||qa31PerfTimer)return;
      const flush=()=>{
        qa31PerfTimer=0;
        if(inputBusy()){qa31PerfTimer=setTimeout(flush,160);return}
        if(qa31PerfPending&&qa31PerfPending.ticket===perfTicket)qa33PerfBase=qa31PerfPending.label;
        qa31PerfPending=null;
        const el=$("mfPerf");if(el){const label=(qa33PerfBase||"QA89 · Touch diagnostics")+qa33Suffix();if(el.textContent!==label)el.textContent=label}
      };
      qa31PerfTimer=setTimeout(flush,240);
    }
    function qa31DisplayPerf(label,ticket){
      if(!performanceEnabled||ticket!==perfTicket)return;
      qa31PerfPending={label,ticket};
      if(qa31LiveOverlay){qa33PerfBase=label;const el=$("mfPerf");if(el)el.textContent=label+qa33Suffix();return}
      qa33SchedulePerf();
    }
    function qa30Percentile(xs,p){const v=[...xs].sort((a,b)=>a-b);return v.length?v[Math.max(0,Math.ceil(v.length*p)-1)]:null}
    const frameGaps={Orbit:[],Spectrum:[]};let lastPerfFrame=0,lastPerfView=null;
    if(performanceEnabled){
      const tick=t=>{
        const visible=!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
        const gaps=frameGaps[view];
        if(visible&&gaps&&lastPerfView===view&&lastPerfFrame&&t-lastPerfFrame<500){gaps.push(t-lastPerfFrame);if(gaps.length>90)gaps.shift()}
        lastPerfView=visible?view:null;lastPerfFrame=visible?t:0;requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    function noteTimeframe(start,period,handlerStart=start,prepMs=0,interaction="timeframe",eventTiming=null){
      if(!performanceEnabled)return;
      const ticket=++perfTicket,dom=performance.now()-start,handler=performance.now()-handlerStart,modeAtTap=view,metricAtTap=metric,dataReady=!!market&&!snapshot&&data.length===Object.keys(ids).length&&data.every(a=>Number.isFinite(metric==="Volume activity"?a.vol:a.v));
      requestAnimationFrame(()=>{
        const firstFrame=performance.now()-start;
        requestAnimationFrame(()=>{
        if(ticket!==perfTicket)return;
        const paint=performance.now()-start,ready=[...rasterPlan].filter(k=>rasterCache.has(k)).length,pending=coronaLayers().filter(el=>el.dataset.pendingKey).length;
        const sorted=[...(frameGaps[modeAtTap]||[])].sort((a,b)=>a-b);
        const frameP95=sorted.length?sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]:null;
        const phases={contact:eventTiming?.contact??0,queue:eventTiming?.queue??0,handler,prepare:prepMs,frame:Math.max(0,paint-dom)};
        const bottleneck=Object.entries(phases).sort((a,b)=>b[1]-a[1])[0][0];
        const afterRelease=Math.max(0,paint-(eventTiming?.contact??0)),afterReleaseFirst=Math.max(0,firstFrame-(eventTiming?.contact??0));
        const qa35VisibleClouds=document.querySelectorAll('.turnover-plasma[data-plasma-present="true"]').length,qa35Tinted=document.querySelectorAll('.turnover-plasma[data-plasma-present="true"][data-qa31-tint]').length;
        const sample={interaction,metric:metricAtTap,dataReady,qa35VisibleClouds,qa35Tinted,eventTiming,phases,bottleneck,afterRelease,afterReleaseFirst,qa30PredictedHits,qa30GpuHint,qa29BackgroundYields,qa29MaskStatus,qa28VolumeComputed,qa28VolumeHits,qa28VolumeFetchMs,qa23SceneReuses,qa23VolumePrepared,qa23MaskState,period,dom,handler,prepMs,paint,qa22Rasterized,qa22RasterFailures,qa22RasterLost,qa21Mounted,qa21Reveals,qa21DemandHits,qa21DemandStored,rasterBudget,qa20NativeImages,qa20VectorSwaps,qa20Cancelled,qa20DecodeFallbacks,view:modeAtTap,frameP95,directOrbit,directWorkerHits,directCanvasHits,directSurfaceSwaps,directWorkerReason,directFailures,rasterHits,rasterMisses,rasterPrepared,rasterSkipped,rasterWorkerHits,ready,planned:rasterPlan.size,pending,warmState,warmDeferred,warmBatches,nativeOrbit,nativeSpriteSwaps,nativeFastDraws,orbitBuilds,orbitReuses,rasterWorkerStarts,rasterBytes};
        performanceSamples.push(sample);if(performanceSamples.length>120)performanceSamples.shift();
        const groupSamples=performanceSamples.filter(x=>x.view===modeAtTap&&x.metric===sample.metric&&x.eventTiming?.activation==="release"&&x.interaction==="timeframe"),group=groupSamples.map(x=>x.afterRelease),readySamples=groupSamples.filter(x=>x.dataReady).length;
        const hotSamples=groupSamples.filter(x=>x.dataReady&&x.qa35Tinted===x.qa35VisibleClouds&&x.qa35VisibleClouds>0).map(x=>x.afterRelease);
        const readyGroup=groupSamples.filter(x=>x.dataReady).map(x=>x.afterRelease);
        const p50=qa30Percentile(readyGroup,.5),p95=qa30Percentile(readyGroup,.95),ms=x=>x==null?"—":x.toFixed(1);
        let label="";if(!qa30Verbose)label="QA89 · "+modeAtTap+" "+period+" · "+sample.metric+" | total "+ms(paint)+" · "+(eventTiming?.activation==="release"?"release ":"activation ")+ms(afterRelease)+" ms | first frame "+ms(afterReleaseFirst)+" · contact "+ms(eventTiming?.contact)+" · queue "+ms(eventTiming?.queue)+" · JS "+ms(handler)+" | ready p50/p95 "+ms(p50)+"/"+ms(p95)+" (n="+group.length+", data "+readySamples+") · frame p95 "+ms(frameP95)+" · textures "+ready+"/"+rasterPlan.size+" · "+(qa28NativeMask?qa29MaskStatus:qa23MaskState)+" · GPU hint "+(qa30GpuHint?"on":"off")+(qa35Instant&&hotSamples.length?" · hot "+ms(qa30Percentile(hotSamples,.5))+"/"+ms(qa30Percentile(hotSamples,.95))+" n="+hotSamples.length:"")+" · tint "+document.querySelectorAll(".turnover-plasma[data-qa31-tint][data-plasma-present=\"true\"]").length+"/"+qa31TintCache.size;
        else label=(rasterCompositor?"QA89 Orbit":residentOrbit?"QA21 Resident":directOrbit?"QA20 Direct":nativeOrbit?"PNG":"Legacy")+" · "+interaction+" · "+modeAtTap+" "+period+": DOM "+dom.toFixed(1)+" ms · handler "+handler.toFixed(1)+" ms · paint "+paint.toFixed(1)+" ms · prep "+prepMs.toFixed(1)+" ms"+(eventTiming?" · touch "+eventTiming.contact.toFixed(1)+" · queue "+eventTiming.queue.toFixed(1)+" ms · "+eventTiming.activation+" · "+bottleneck:"")+" · vol data "+(volumeLoading?"loading":qa28VolumeFetchMs===null?"cache/no fetch":qa28VolumeFetchMs.toFixed(1)+" ms")+" · memo "+qa28VolumeComputed+"/"+qa28VolumeHits+" · img "+qa20NativeImages+"/"+qa20VectorSwaps+" · miss "+qa20DecodeFallbacks+" · rasterized "+qa22Rasterized+"/"+qa22RasterFailures+"/"+qa22RasterLost+" · scenes "+qa23SceneReuses+" · volume prep "+qa23VolumePrepared+" · mask "+(qa28NativeMask?qa29MaskStatus:qa23MaskState)+" · mounted "+qa21Mounted+" · reveal "+qa21Reveals+" · reuse "+qa21DemandHits+" · demand "+qa21DemandStored+" · raster "+rasterHits+"/"+(rasterHits+rasterMisses)+" · ready "+ready+"/"+rasterPlan.size+" · offthread "+rasterWorkerHits+" · vectors "+[...rasterPlan].filter(k=>vectorUrls.has(k)).length+"/"+rasterPlan.size+" · "+warmState+" · pending "+pending+" · sprites "+nativeSpriteSwaps+" · surfaces "+directSurfaceSwaps+" · worker "+directWorkerHits+" · canvas "+directCanvasHits+" · "+directWorkerReason+" · frame p95 "+(frameP95===null?"…":frameP95.toFixed(1)+" ms")+" · "+(rasterBytes/1048576).toFixed(1)+"/"+(rasterBudget/1048576)+" MiB"+(ambientBenchmark?" · ambient paused":"");
        // Record when exact texture tickets have settled, independently of DOM and paint proxy.
        // Superseded samples never update the latest reading. Diagnostics only, bounded to 1 second.
        const check=()=>{
          if(ticket!==perfTicket||view!==modeAtTap)return;
          if(!coronaLayers().some(l=>l.dataset.pendingKey)){
            sample.textureSettle=performance.now()-start;
            qa31DisplayPerf(label+" · settled "+sample.textureSettle.toFixed(1)+" ms",ticket);
          }else if(performance.now()-start<1000)requestAnimationFrame(check);
          else qa31DisplayPerf(label+" · decode >1s",ticket);
        };
        check();
      });});
    }
    if(performanceEnabled){const el=document.createElement("div");el.id="mfPerf";el.style.cssText="position:fixed;bottom:1px;left:2px;z-index:9999;background:#08111e;color:#a7f3c5;pointer-events:none;font:10px system-ui;padding:3px;border:1px solid #326";el.textContent=(rasterCompositor?"QA89 Orbit":residentOrbit?"QA21 Resident":directOrbit?"QA20 Direct":nativeOrbit?"PNG":"Legacy")+" · Tap timeframe, Orbit, Spectrum or Volume"+(ambientBenchmark?" · ambient paused":"");document.body.append(el)}
    if(performanceEnabled)window.mfQa58Report=()=>({
      version:"QA89", timingMethod:"release-to-second-requestAnimationFrame proxy; firstFrame is first-rAF proxy, not measured display scanout", flags:{hapticRequested:qa52Pulse>0,hapticAvailable:typeof navigator.vibrate==="function",gpuHint:qa30GpuHint,cloudScope:qa48ScopedCloud,dpr:devicePixelRatio,nativePlasma:qa49Native,sharedPlasma:qa50Shared},
      plasma:{pixiRequested:qa78Pixi,pixiActive:!!qa78Engine&&qa78Sig!=="inactive"&&qa78Ack>0,pixiFailure:qa78Failure,pixiFrame:qa78Frame,pixiContextCount:qa78Engine?1:0,gpuRequested:qa78Pixi||qa74DirectGL||qa73GPU,residentRequested:qa77Resident,residentNative:qa77Resident?qa31TintCache.size:null,residentWanted:qa77Resident?qa31TintColors().length:null,gpuBackend:qa78Engine&&qa78Sig!=="inactive"&&qa78Ack>0?"pixijs-webgl":(qa74DirectGL||qa73GPU)&&qa37Ready&&!qa37Failed&&qa37Vessels.some(v=>v.hasAttribute("data-qa37-canvas"))?(qa74DirectGL?"webgl2-direct":"webgl2-atlas"):(qa77Resident?"css-resident":"css"),gpuCopiesPerFrame:qa78Engine?0:qa74DirectGL?0:qa73GPU?10:null,gpuFailure:qa37Failed||null,gpuRevision:qa37Revision,gpuAck:qa37Ack,gpuCost:qa37Cost,gpuCommitMs:qa37CommitMs,gpuTimingMethod:qa78Engine?"PixiJS CPU submission time; not GPU completion or display scanout":qa74DirectGL?"synchronous GPU command submission; not GPU completion or display scanout":"worker state-to-frame acknowledgement; not display scanout",gpuFrames:qa37Frames,sharedReady:qa50Shared?Number(!!qa50SharedImage):null,sharedWanted:qa50Shared?1:null,sharedReadyMs:qa50SharedReadyMs,maskStatus:qa29MaskStatus,size:qa28MaskSize,ready:qa31TintCache.size,wanted:qa31TintColors().length,bytes:qa31TintBytes,budget:qa31TintLimit,failed:qa31TintFailed,busy:qa31TintBusy,visible:document.querySelectorAll('.turnover-plasma[data-plasma-present="true"]').length,tinted:document.querySelectorAll('.turnover-plasma[data-plasma-present="true"][data-qa31-tint]').length},
      samples:performanceSamples.map(x=>({view:x.view,metric:x.metric,period:x.period,interaction:x.interaction,dataReady:x.dataReady,release:x.afterRelease,firstFrame:x.afterReleaseFirst,contact:x.phases.contact,queue:x.phases.queue,handler:x.handler,frameP95:x.frameP95,settle:x.textureSettle,visibleClouds:x.qa35VisibleClouds,tintedClouds:x.qa35Tinted,maskStatus:x.qa29MaskStatus})),
      touch:{...qa33Touch},feedback:{...qa52Stats,audioContextState:qa52Ctx?.state??"not-created"},history:{state:qa34HistoryStatus,coverage7:volumeCoverage("7D"),coverage30:volumeCoverage("30D"),fetchMs:qa28VolumeFetchMs},
      marks:performance.getEntriesByType("mark").filter(m=>m.name.startsWith("mf:")).map(m=>({name:m.name,ms:m.startTime}))
    });
    function updateOrbitReading(b,a,j){
          const plotted=val(a),tint=metric==="Volume activity"&&!snapshot?a.v:plotted;
          const unknown=tint==null||plotted==null;
          b.classList.add("bubble");
          b.classList.toggle("unknown",unknown);b.classList.toggle("neg",!unknown&&tint<0);
          b.classList.toggle("anchor",a.n==="SOL");b.classList.toggle("selected",a.n===selected);
          b.classList.toggle("standout",snapshot&&a.n==="DRIFT");
          if (b.classList.contains("neg")) {
            const v=((j * 23) % 67) - 34 + "deg";if(b.style.getPropertyValue("--pool")!==v)b.style.setProperty("--pool",v);
          } else if (a.n !== "SOL") {
            const v=((j * 13) % 23) - 71 + "deg";if(b.style.getPropertyValue("--reflection")!==v)b.style.setProperty("--reflection",v);
          }
          const img = b.querySelector(":scope > img");
          if ((img?.getAttribute("src") || "") !== (a.logo || "")) {
            img?.remove();
            if (a.logo) b.querySelector("b").insertAdjacentHTML("beforebegin", logo(a));
          }
          applySonarVisual(b,a);applyVolumePlasma(b,a);applyPerformanceCorona(b,a);
          setAttrIfChanged(b,"aria-pressed",String(selected===a.n));
    }
    let timeframeRequest=null,timeframeCommitImages=null,qa20NativeImages=0,qa20VectorSwaps=0,qa20Cancelled=0,qa20DecodeFallbacks=0;
    let qa30Prediction=null,qa30PredictedHits=0;
    const qa30PredictEnabled=qa30Param("predict")!=="0";
    const qa30Context=()=>[market,view,metric,symmetricStyle,snapshot,rasterEpoch,period];
    const qa30SameContext=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
    function qa30CancelPrediction(){
      const old=qa30Prediction;qa30Prediction=null;
      if(old)for(const item of old.images.values()){item.cancel?.();item.image?.removeAttribute("src")}
    }
    function qa30Predict(target){
      if(!qa30PredictEnabled||!directOrbit||symmetricStyle==="tendrils"||target===period||timeframeRequest||view!=="Orbit"||!market||snapshot||!texturesReady)return;
      if(rasterPlan.size&&[...rasterPlan].every(k=>rasterCache.has(k)))return;
      qa30CancelPrediction();
      const t={target,context:qa30Context(),images:new Map()};qa30Prediction=t;
      setTimeout(()=>{
        if(qa30Prediction!==t||!qa30SameContext(t.context,qa30Context()))return;
        t.images=new Map([...qa30PlanTimeframe(target,false).entries()].slice(0,2));
        for(const item of t.images.values())item.promise=prepareTimeframeImage(item);
      },0);
    }
    function syncPendingTimeframe(){
      const root=$("times");
      for(const button of root.children){
        const pending=timeframeRequest?.target===button.textContent;
        if(button.hasAttribute("data-qa20-pending")!==pending)button.toggleAttribute("data-qa20-pending",pending);
        if(pending)setAttrIfChanged(button,"aria-label",button.textContent+" (preparing)");
        else if(button.hasAttribute("aria-label"))button.removeAttribute("aria-label");
      }
      setAttrIfChanged(root,"aria-busy",String(!!timeframeRequest));
    }
    function cancelTimeframe(){
      const old=timeframeRequest;if(!old)return;
      timeframeRequest=null;qa20Cancelled++;
      for(const entry of old.images.values()){entry.cancel?.();entry.image?.removeAttribute("src")}
      syncPendingTimeframe();
    }
    window.addEventListener("pagehide",()=>{qa30CancelPrediction();cancelTimeframe()});
    function prepareTimeframeImage(entry){
      return new Promise(resolve=>{
        const image=new Image();entry.image=image;
        let done=false,timer;
        const finish=(ok)=>{
          if(done)return;done=true;clearTimeout(timer);entry.cancel=null;
          if(!ok||!image.complete||!image.naturalWidth){entry.image=null;image.removeAttribute("src");entry.failed=true}
          resolve();
        };
        entry.cancel=()=>finish(false);
        timer=setTimeout(()=>finish(false),1200);
        image.src=entry.nativeSource||entry.source;
        try{
          if(typeof image.decode==="function")image.decode().then(()=>finish(true),()=>finish(false));
          else if(image.complete)finish(true);
          else{image.onload=()=>finish(true);image.onerror=()=>finish(false)}
        }catch{finish(false)}
      });
    }
    function requestTimeframe(target,event,originalStart){
      if(timeframeRequest?.target===target)return;
      cancelTimeframe();
      if(period===target){qa30CancelPrediction();return}
      const now=performance.now();
      const mark=originalStart??qa29EventMark(event,now);qa29Prioritize();
      const clicked=Number.isFinite(event?.timeStamp)&&event.timeStamp>=mark&&event.timeStamp<=now?event.timeStamp:now;
      const timing={activation:event?.type==="pointerup"?"release":"click",contact:Math.max(0,clicked-mark),queue:Math.max(0,now-clicked)};
      const context=[market,view,metric,symmetricStyle,snapshot,rasterEpoch];
      const images=qa30PlanTimeframe(target,true),candidate=qa30Prediction;qa30Prediction=null;
      if(candidate&&candidate.target===target&&qa30SameContext(candidate.context,qa30Context())){
        for(const [layer,item] of candidate.images){
          if(images.get(layer)?.key===item.key&&!item.failed){images.set(layer,item);qa30PredictedHits++}
          else {item.cancel?.();item.image?.removeAttribute("src")}
        }
      }else if(candidate)for(const item of candidate.images.values()){item.cancel?.();item.image?.removeAttribute("src")}
      return qa30CommitTimeframe(target,mark,now,timing,images,context);
    }
    function qa30PlanTimeframe(target,countHits){
      const images=new Map();
      // The old view remains completely truthful during a cold cache miss. No
      // asynchronous work is inserted on the fully prepared path or Spectrum.
      if(directOrbit&&view==="Orbit"&&market&&!snapshot&&texturesReady&&symmetricStyle!=="tendrils"){
        const bySymbol=new Map(market.rows.map(a=>[a.n,a]));
        for(const b of $("stage").querySelectorAll(".bubble:not(.anchor)")){
          const row=bySymbol.get(b.dataset.asset),layer=b.querySelector(".symmetric-corona");
          const v=row?.[target];
          if(!layer||!Number.isFinite(v)||v===0)continue;
          const visualReturn=amplifiedPerformance(v);
          const {key,step,rays,bearing}=coronaSpec(b,{v},Math.sqrt(Math.min(1,visualReturn/10)),visualReturn,target);
          const hit=usableRaster(key,layer);
          if(hit&&residentOrbit){if(countHits)qa21DemandHits++;continue}
          if(hit||layer.dataset.key===key)continue;
          const source=exactVectorSource(key,step,v<0,rays,bearing);
          const item={key,source,image:null,cancel:null};
          if(residentOrbit&&rasterSize>0){
            // Use the same original vector, sized to the existing native target.
            const uri=coronaUri(symmetricStyle,step,v<0,rays,bearing);
            const svg=decodeURIComponent(uri.slice(uri.indexOf(",")+1)).replace(/^(<svg[^>]*?) width="\d+" height="\d+"/,'$1 width="'+rasterSize+'" height="'+rasterSize+'"');
            item.nativeSource="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
            item.uri=uri;item.nativeSize=rasterSize;
          }
          images.set(layer,item);
          if(!countHits&&images.size>=2)break;
        }
      }
      return images;
    }
    function qa30CommitTimeframe(target,mark,now,timing,images,context){
      const commit=()=>{
        const commitStart=performance.now();
        timeframeRequest=null;
        period=target;
        timeframeCommitImages=images;
        // QA47: speculative prep is not on the data/scene commit path.
        const priorModeCommit=qa23ModeCommit;qa23ModeCommit=true;
        try{chooseMarket()}finally{qa23ModeCommit=priorModeCommit;timeframeCommitImages=null;syncPendingTimeframe()}
        qa47QueuePrep();
        noteTimeframe(mark,target,commitStart,commitStart-now,"timeframe",timing);
      };
      if(!images.size){commit();return;}
      const ticket={target,images};timeframeRequest=ticket;syncPendingTimeframe();
      Promise.all([...images.values()].map(item=>item.promise||prepareTimeframeImage(item))).then(()=>{
        if(timeframeRequest!==ticket)return;
        if(context.some((x,i)=>x!==[market,view,metric,symmetricStyle,snapshot,rasterEpoch][i])){
          cancelTimeframe();requestTimeframe(target,null,mark);return;
        }
        qa20DecodeFallbacks += [...images.values()].filter(x=>x.failed).length;
        if(residentOrbit){
          for(const [layer,item] of images){
            if(!item.image||!item.nativeSize||item.image.naturalWidth!==item.nativeSize||item.image.naturalHeight!==item.nativeSize)continue;
            if(rasterCache.has(item.key))continue;
            const bytes=item.nativeSize*item.nativeSize*4;
            if(!reserveRaster(bytes))continue;
            const entry={key:item.key,image:item.image,uri:item.uri,bytes,backend:"demand-image"};
            rasterCache.set(item.key,entry);rasterBytes+=bytes;qa21DemandStored++;
            mountResidentSprite(layer,entry);
            queueRasterUpgrade(item.key);
          }
        }
        commit();
      });
    }
    let qa23ModeCommit=false,qa23ModeGeneration=0;
    let qa47PrepTicket=0,qa75PrepTimer=0;
    function qa47QueuePrep(){
      if(panorama)return;
      const ticket=++qa47PrepTicket;
      const current=()=>ticket===qa47PrepTicket&&view==="Orbit"&&market&&!snapshot&&!document.hidden&&!document.documentElement.classList.contains("mf-inactive");
      if(qa75Input){
        clearTimeout(qa75PrepTimer);
        qa75PrepTimer=setTimeout(()=>{if(current())idleWork(()=>{if(current()){warmCoronas();qa23ScheduleVolumePrep()}},current)},650);
      }else requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(!current())return;
        idleWork(()=>{if(current()){warmCoronas();qa23ScheduleVolumePrep()}},current);
      }));
    }
    function requestMode(kind,target,event){
      if((kind==="view"?view:metric)===target)return;
      const now=performance.now(),mark=qa29EventMark(event,now);qa29Prioritize();
      const generation=++qa23ModeGeneration;
      qa30CancelPrediction();cancelTimeframe();qa23IdleTicket++;
      qa23ModeCommit=true;
      try{
        if(kind==="view"){
          view=target;
          // A completed warm generation remains valid when the scene is parked.
          if(view!=="Orbit"&&warmState!=="ready"&&!(rasterCompositor&&rasterSize>0&&["geometry","raster","partial"].includes(warmState)))stopWarm();
          if(snapshot)draw();else chooseMarket();
        }else{metric=target;chooseMarket()}
      }finally{qa23ModeCommit=false}
      const clicked=Number.isFinite(event?.timeStamp)&&event.timeStamp>=mark&&event.timeStamp<=now?event.timeStamp:now;
      noteTimeframe(mark,period,now,0,kind+":"+target,{activation:event?.type==="pointerup"?"release":"click",contact:Math.max(0,clicked-mark),queue:Math.max(0,now-clicked)});
      // Size checks and warm restart are not on the button's synchronous path.
      if(view==="Orbit")requestAnimationFrame(()=>requestAnimationFrame(()=>{if(view==="Orbit"&&generation===qa23ModeGeneration){const target=rasterTarget();if(target>rasterSize&&rasterSize)clearRaster();warmCoronas();qa23ScheduleVolumePrep()}}));
    }
    // Everything the panoramic Orbit shows for one token. Same values and color rules as the
    // circular Orbit; radar-orbit.js only draws them and never looks at market data itself.
    function orbitReading(a){
      const state=sonarState(a.n),profile=state&&sonarProfiles[state.level]||null,core=a.n==="SOL";
      const plotted=val(a),volume=metric==="Volume activity"&&!snapshot,direction=volume?a.v:plotted;
      const unknown=plotted==null||direction==null;
      const tone=core?"anchor":unknown?"unknown":direction<0?"negative":direction>0?"positive":"neutral";
      const level=volume?(Number.isFinite(a.vol)&&a.vol>0?Math.min(1,a.vol/50):0):core?.6:unknown?0:Math.sqrt(Math.min(1,amplifiedPerformance(a.v)/10));
      // Starts with the text on the token, so it can also be selected by voice.
      let label=a.n+" "+fmtRadar(shown(a))+" · "+period+" "+(ownUsd(a)?"USD change":metric)+" · "+(profile?state.label:"Daily Sonar state unavailable")+" · "+(state?.day||sonarAsOf||"date unavailable");
      if(volume)label+=" · "+(core?"SOL benchmark":Number.isFinite(a.v)?"Relative performance "+fmt(a.v):"Relative performance unavailable")+(a.vol>=50?" · maximum glow (50%+ turnover)":"");
      return {symbol:a.n,logo:a.logo||"",reading:fmtRadar(shown(a)),label,tone,level,selected:a.n===selected,
        // Volume activity has no sign, so an arrow beside the logo shows the direction against SOL without relying on color.
        trend:volume&&!core&&!unknown&&direction?(direction<0?"down":"up"):"",
        breath:profile?{lo:core?Math.max(.84,profile.lo):profile.lo,hi:core?Math.min(1.10,profile.hi):profile.hi,seconds:profile.seconds,level:state.level}:null};
    }
    function draw() {
      nav("views", ["Spectrum", "Orbit"], view, (x,event) => requestMode("view",x,event));
      nav("metrics", ["vs SOL", "Volume activity"], metric, (x,event) => requestMode("metric",x,event));
      nav("times", Object.keys(periods), period, (x,event) => {
        requestTimeframe(x,event);
      });
      syncPendingTimeframe();
      let list = data.filter((a) => a.n !== "SOL" && Number.isFinite(val(a)));
      const volumeSpectrum=view==="Spectrum"&&!snapshot&&metric==="Volume activity";
      const turnoverValues=volumeSpectrum?list.map(val).sort((a,b)=>a-b):[];
      const mid=Math.floor(turnoverValues.length/2);
      const benchmark=turnoverValues.length?(turnoverValues.length%2?turnoverValues[mid]:(turnoverValues[mid-1]+turnoverValues[mid])/2):0;
      const spectrumValue=a=>val(a)-(volumeSpectrum?benchmark:0);
      const max=Math.max(volumeSpectrum?0.000001:1,...list.map(a=>Math.abs(spectrumValue(a))));
      let stage = $("stage");
      stage.classList.toggle("paused", paused);
      stage.classList.toggle("orbit-view", view !== "Spectrum");
      if(panorama)document.documentElement.dataset.radarView=view.toLowerCase();
      // Preserve the lights and their animation phase during a data refresh.
      // No counterfeit/neutral plasma on a cache miss. Controls and the stable
      // dark shell remain available; build the real Orbit once data is available.
      if(!market&&!snapshot){
        if(!stage.querySelector(".qa11-wait")){
          const wait=document.createElement("div");wait.className="qa11-wait";stage.replaceChildren(wait);qa23OrbitKey=qa23SpectrumKey="";qa23LastView=null;
        }
        if(qa37CanvasEnabled)qa37Destroy();
        stage.querySelector(".qa11-wait").textContent=loading?"Loading market data…":"Market data unavailable. Use Info → Refresh data.";stage.querySelector(".qa11-wait").classList.toggle("failed",!loading);
        if(parentInfoOpen||visibleVolumeSummary())showDetail();
        return;
      }
      const shell=stage;
      shell.querySelector(".qa11-wait")?.remove();
      stage=showScene(shell,view);
      const visual=qa23VisualKey(),currentOrbit=view!=="Spectrum"&&stage.querySelector(panorama?".panoramaScene":".orbit");
      const reuse=view==="Spectrum"?qa23SpectrumKey===visual&&stage.children.length:qa23OrbitKey===visual&&currentOrbit;
      if(reuse){qa23SceneReuses++;}
      else if(view==="Spectrum")qa23SpectrumKey=visual;
      else qa23OrbitKey=visual;
      if(!reuse&&!currentOrbit)stage.replaceChildren();
      if(reuse){ /* unchanged scene, exact data already rendered */ }
      else if (!list.length && view === "Spectrum") {
        stage.textContent = emptyMetricMessage("No data available for this metric.");
      } else if (view === "Spectrum") {
        stage.innerHTML =
          '<div class="heads"><span class="pink">UNDERPERFORM</span><span class="cyan">OUTPERFORM</span></div><div class="bars"><div class="axis" aria-hidden="true"></div></div><div class="zero-label">0</div>';
        if(volumeSpectrum){
          stage.querySelector(".heads").innerHTML="<span>BELOW MEDIAN</span><span>AT / ABOVE MEDIAN</span>";
          stage.querySelector(".zero-label").textContent="Token median: "+fmtVolume(benchmark)+" · bars show deviation";
        }
        let neg=list.filter(a=>spectrumValue(a)<0).sort((a,b)=>spectrumValue(a)-spectrumValue(b)),
          pos=list.filter(a=>spectrumValue(a)>=0).sort((a,b)=>spectrumValue(b)-spectrumValue(a));
        for (let i = 0; i < Math.max(neg.length, pos.length); i++) {
          let row = document.createElement("div");
          row.className = "pair";
          [neg[i], pos[i]].forEach((a, k) => {
            let h = document.createElement("div");
            h.className = "half " + (k ? "right" : "left");
            if (a) {
              h.style.setProperty("--offset", -((i * 3.7 + k * 5.1) % 16) + "s");
              h.innerHTML =
                '<div class="bar" style="width:' +
                (Math.abs(spectrumValue(a)) / max) * 55 +
                '%"></div><span class="tag ' +
                (k ? "cyan" : "pink") +
                '">' +
                logo(a) +
                a.n +
                " " +
                (a.n === "SOL" ? "Benchmark" : fmtRadar(val(a))) +
                "</span>";
              if(volumeSpectrum)h.title=a.n+" · turnover "+fmtVolume(val(a))+" · "+(spectrumValue(a)>=0?"+":"")+spectrumValue(a).toFixed(2)+" percentage points vs token median";
              h.tabIndex = 0;
              h.setAttribute("role", "button");
              h.dataset.asset = a.n;
              h.setAttribute("aria-pressed", String(selected === a.n));
              h.onclick = () => { selectRadarAsset(a.n); };
              wireSpectrumKeys(h);
            }
            row.append(h);
          });
          stage.querySelector(".bars").append(row);
        }
      } else if (panorama) {
        window.mfOrbitView.render(stage,data.map(orbitReading),{select:selectRadarAsset,paused});
        let legend=stage.querySelector(".breadth");
        if(!legend){legend=document.createElement("div");legend.className="breadth";stage.append(legend)}
        const text=!list.length?emptyMetricMessage():(metric==="Volume activity"&&!snapshot?"Glow = turnover · Color and arrow = vs SOL · Breathing = compression":"Color and glow = vs SOL · Breathing = compression · SOL = its own USD change")+" · Orbits are decorative";
        if(legend.textContent!==text)legend.textContent=text;
      } else {
        const o = currentOrbit || document.createElement("div");
        if (!currentOrbit) {
          orbitBuilds++;o.className = "orbit";
          stage.append(o);
        }
        // The cold loading shell keeps all token buttons but does not instantiate the
        // expensive ambient light layers until a real snapshot arrives (or request fails).
        if(!o.querySelector(".lighting")&&(!loading||market||snapshot))drawLighting(o);
        const existingBubbles=new Map(Array.from(o.querySelectorAll(".bubble"),b=>[b.dataset.asset,b]));
        function bubble(a, x, y, size) {
          // Reuse the glass so the breath continues when a period or metric changes.
          const existing = existingBubbles.get(a.n);
          const b = existing || document.createElement("button");
          if(!existing)b.className="bubble";
          const layoutKey=x+":"+y+":"+size;
          const layoutChanged=b.dataset.layoutKey!==layoutKey;
          if(layoutChanged){b.dataset.asset=a.n;b.dataset.orbitX=String(x);b.dataset.orbitY=String(y);b.dataset.layoutKey=layoutKey}
          let j = Object.keys(ids).indexOf(a.n);
          if(layoutChanged){
          const duration = 15 + (j * 2.15) % 6;
          b.style.setProperty("--duration", (duration * .72) + "s");
          b.style.setProperty("--delay", -((j * .39) % 1) * duration + "s");
          b.style.setProperty("--dx", 1.75 * Math.sin(j * 2) + "%");
          b.style.setProperty("--dy", 1.75 * Math.cos(j * 2) + "%");
          b.style.left = x + "%";
          b.style.top = y + "%";
          b.style.width = b.style.height = size + "%";
          }
          if (!existing) {
            b.innerHTML = '<i class="orb" aria-hidden="true"><i class="turnover-vessel"><i class="turnover-cloud"></i></i><i class="corona"><i></i><i></i></i><i class="symmetric-corona" aria-hidden="true" hidden></i><svg class="performance-tongues" viewBox="-40 -40 180 180" aria-hidden="true" focusable="false"></svg></i><b>' + a.n + "</b><span></span>";
            const corona = b.querySelector(".corona");
            corona.style.setProperty("--tide", (7 + (j * 1.37) % 5) + "s");
            corona.style.setProperty("--twist", (a.n === "SOL" ? 0 : (137 * j) % 360) + "deg");
            o.append(b);
          }
          updateOrbitReading(b,a,j);
          if(!existing)b.onclick = () => {
            selectRadarAsset(b.dataset.asset);
            const previous = o.querySelector(".bubble.selected");
            if (previous === b) return;
            previous?.classList.remove("selected");
            previous?.setAttribute("aria-pressed", "false");
            b.classList.add("selected");
            b.setAttribute("aria-pressed", "true");
          };
        }
        const stableScene=nativeOrbit&&currentOrbit&&o.dataset.qa18Layout===symmetricStyle+":"+data.map(a=>a.n).join(",")&&existingBubbles.size===data.length&&data.every(a=>existingBubbles.has(a.n));
        if(stableScene){
          nativeFastDraws++;
          // Existing glass layout, lights, token logos and listeners stay attached.
          // Only market-dependent readings, classes, and corona are committed.
          for(const a of data)updateOrbitReading(existingBubbles.get(a.n),a,Object.keys(ids).indexOf(a.n));
        }else{
        let sol = data.find((a) => a.n === "SOL");
        bubble(sol, 50, 50, 26.8);
        data
          .filter((a) => a.n !== "SOL")
          .forEach((a, i) => {
            let t = ((i * 40 - 90) * Math.PI) / 180;
            const radius=symmetricStyle==="tendrils"?35.7:(dramaticStyles.includes(symmetricStyle)||["vortex","ripples","magnetic","crystal","pulsar","waves"].includes(symmetricStyle))?31.5:33.4;
            bubble(a, 50 + radius * Math.cos(t), 50 + radius * Math.sin(t), 18);
          });
        o.dataset.qa18Layout=symmetricStyle+":"+data.map(a=>a.n).join(",");
        }
        let breadth = stage.querySelector(".breadth");
        if(!breadth){breadth=document.createElement("div");breadth.className="breadth";stage.append(breadth)}
        const readingSummary = !list.length ? emptyMetricMessage() : metric==="Volume activity"&&!snapshot ? "Gas shade = turnover · 0–50%+ · color family = vs SOL" : list.filter(a=>val(a)<0).length+" of "+list.length+(snapshot?" below usual-behavior baseline":" underperforming SOL");
        const nextBreadth = !snapshot && list.length ? (metric==="Volume activity" ? "Gas glow = turnover · Color & flares = vs SOL · Breathing = compression" : "Color & flares = vs SOL · Breathing = compression · SOL in the center = its own USD change") : readingSummary;
        if(breadth.textContent!==nextBreadth)breadth.textContent=nextBreadth;
      }
      if(parentInfoOpen||visibleVolumeSummary())showDetail();
      if(qa37CanvasEnabled)qa37Sync();if(qa78Pixi)qa78Sync();
      if((qa77Resident||qa74DirectGL||qa73GPU)&&view==="Orbit"&&market&&!snapshot&&(!qa40InitialPrepPending||metric==="Volume activity"))qa29ScheduleMask();
      // QA27: hidden details are rebuilt on demand, not on the Orbit paint frame.
    }
    function showDetail() {
      let a = data.find((a) => a.n === selected) || data[0];
      $("detail").innerHTML =
        '<div class="tile"><small>Selected asset</small><b>' +
        a.n +
        '</b></div><div class="tile"><small>' +
        summaryPerformanceLabel(a,true) +
        '</small><b class="' +
        (Number.isFinite(summaryPerformance(a)) ? (summaryPerformance(a) < 0 ? "pink" : "cyan") : "") +
        '">' +
        fmt(summaryPerformance(a)) +
        '</b></div><div class="tile"><small>' + volumeLabel() + '</small><b>' +
        fmtVolume(a.vol) +
        '</b><small>' + esc(volumeNote(a)) + '</small></div><div class="tile"><small>Market data mode</small><b>' +
        mode() +
        "</b></div>";
    }
    // Store just the ten public quotes. A snapshot always has a single source time.
    const cacheKey = "discovery-radar:markets:v2";
    const maxSavedAge = 24 * 60 * 60 * 1000;
    const freshFor = 2 * 60 * 1000;
    const horizons = Object.keys(periods);
    const fields = [...horizons, "vol"];
    const known = Number.isFinite;
    function quotes(rows) {
      if (!Array.isArray(rows)) throw Error("Bad response");
      const byId = new Map(rows.filter(row => row?.id).map(row => [row.id, row]));
      const bench = byId.get(ids.SOL);
      const prices = Object.entries(ids).map(([n, id]) => {
        const row = byId.get(id);
        const out = { n, logo: n==="JTO"?"/jto-logo.svg":typeof row?.image === "string" ? row.image : "" };
        const own = {};
        for (const h of horizons) {
          const key = "price_change_percentage_" + periods[h] + "_in_currency";
          const sol = bench?.[key], change = row?.[key];
          own[h] = known(change) && change > -100 ? change : null;
          const relative = known(sol) && sol > -100 && known(change) && change >= -100
            ? 100 * ((1 + change / 100) / (1 + sol / 100) - 1) : null;
          out[h] = known(relative) ? relative : null;
        }
        out.own = own;
        const cap = row?.market_cap, volume = row?.total_volume;
        const ratio = known(cap) && cap > 0 && known(volume) && volume >= 0 ? 100 * volume / cap : null;
        out.vol = known(ratio) ? ratio : null;
        return out;
      });
      if (!prices.slice(1).some(p => horizons.some(h => known(p[h])))) throw Error("No usable returns");
      return prices;
    }
    function readSaved() {
      try {
        const entry = JSON.parse(localStorage.getItem(cacheKey));
        if (!known(entry?.at) || entry.at > Date.now() || Date.now() - entry.at >= maxSavedAge) return null;
        const names = Object.keys(ids);
        if (entry.rows?.length !== names.length || !entry.rows.every((p, i) =>
          p.n === names[i] && typeof p.logo === "string" && fields.every(k => p[k] === null || known(p[k])) && p.own && typeof p.own === "object"
        )) return null;
        return entry;
      } catch { return null; }
    }
    function readParentSaved(){try{const d=window.parent!==window&&window.parent.mfSavedMarket?.();if(!d)return null;const at=Date.parse(d.retrievedAt);if(!known(at)||at>Date.now()||Date.now()-at>=maxSavedAge)return null;return {at,rows:quotes(d.markets)}}catch{return null}}
    // Prefer the newest validated snapshot, even when the parent refreshed first.
    function latestSaved(){const local=readSaved(),parent=readParentSaved();return parent&&(!local||parent.at>local.at)?parent:local}
    let market = latestSaved(), loading = false, lastAttempt = 0;
    hydrateVolume();expireVolume();
    function mode() {
      if (snapshot) return "Recorded";
      if (!market) return loading ? "Loading" : "Unavailable";
      return live && Date.now() - market.at < freshFor ? "Live" : "Saved";
    }
    let ageTimer,lastVisualKey="",texturesReady=panorama,textureWaitScheduled=false;
    // QA40 startup-only: the first exact scene is presented before optional native warm work.
    // All subsequent touch/render/paint paths use the unmodified QA38 implementation.
    const qa40Startup=qa30Param("startup")!=="0";
    let qa40InitialPrepPending=qa40Startup;
    function qa40FinishInitialPrep(){
      if(!qa40InitialPrepPending)return;
      qa40InitialPrepPending=false;
      if(market&&!snapshot&&view==="Orbit"){if(qa77Resident)qa29ScheduleMask();qa47QueuePrep()}
    }

    // Exact artwork loads concurrently with the document and market data.
    // The shell stays usable; a failed asset must never prevent the radar from opening.
    Promise.race([window.mfTextureReady||Promise.resolve(),new Promise(resolve=>setTimeout(resolve,1200))]).then(()=>{
      texturesReady=true;
      if(textureWaitScheduled){textureWaitScheduled=false;present()}
    });
    function present() {
      clearTimeout(ageTimer);
      expireVolume();
      if (market && Date.now() - market.at >= maxSavedAge) market = null;
      if(market&&!snapshot&&!texturesReady){
        textureWaitScheduled=true;
        // Freshness, timeframes and selections remain intact while the original artwork loads.
        // No invented values or old-data substitution; resume the normal draw on readiness.
        return;
      }
      if (market && !snapshot) {
        // Re-label older data on an idle screen without scheduling more requests.
        const boundary = mode() === "Live" ? freshFor : maxSavedAge;
        const volumeBoundary=volumeHistory?(volumeIsSaved()?volumeMaxAge:volumeFreshMs):Infinity;
        const deadline=Math.min(market.at+boundary,volumeHistory?volumeHistory.at+volumeBoundary:Infinity);
        ageTimer = setTimeout(present, Math.max(1,deadline-Date.now()+1));
      }
      data = Object.keys(ids).map((n, i) => {
        const asset = market?.rows[i];
        return {
          n, logo: n==="JTO"?"/jto-logo.svg":asset?.logo || "",
          v: snapshot ? sample[i] : asset?.[period] ?? null,
          own: snapshot ? null : asset?.own ?? null,
          vol: snapshot ? null : period==="24H" ? asset?.vol ?? null : volumeHistory?.rows.get(ids[n])?.[period] ?? null
        };
      });
      let status;
      if (snapshot) {
        status = "Recorded Dec 9 unusual-behavior example · not live relative returns";
      } else if (!market) {
        status = loading ? "Loading market data…" : "Live feed unavailable. Please refresh in a moment.";
      } else {
        const date = new Date(market.at);
        const time = date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString() : date.toLocaleString();
        const label = metric === "vs SOL" ? period + " vs SOL" : volumeLabel();
        const source = mode() === "Saved" ? "Saved · CoinGecko" : "CoinGecko";
        status = source + " · " + label + " · " + (metric==="Volume activity"&&period!=="24H"&&volumeHistory?.asOf?new Date(volumeHistory.asOf).toLocaleTimeString():time);
        if(metric==="Volume activity"&&period!=="24H"){
          const count=volumeCoverage(period);
          if(!count){status=volumeLoading?"CoinGecko · Loading "+volumeLabel()+"…": "CoinGecko · "+volumeLabel()+" · Historical data unavailable · Scan to retry"}
          else {
            status=(volumeIsSaved()?"Saved · CoinGecko":"CoinGecko")+" · "+volumeLabel()+" · "+volumeTimestamp();
            if(count<Object.keys(ids).length)status+=" · "+count+"/"+Object.keys(ids).length+" available";
            if(volumeLoading)status+=" · Refreshing history…";else if(volumeFailed)status+=" · Historical refresh unavailable";
          }
        }
        if (loading) status += " · Refreshing…";
        else if (!live) status += " · Refresh unavailable";
      }
      const statusNode=$("status");if(statusNode.textContent!==status)statusNode.textContent=status;statusNode.title=status;statusNode.classList.toggle("long",status.length>45);
      const visualKey=JSON.stringify([view,metric,period,snapshot,symmetricStyle,!market&&loading,metric==="Volume activity"?[volumeLoading,volumeFailed,!!volumeHistory]:null,data.map(a=>[a.n,a.logo,a.v,a.own?.[period],metric==="Volume activity"?a.vol:null])]);
      if(visualKey!==lastVisualKey){lastVisualKey=visualKey;draw()}else if(parentInfoOpen||visibleVolumeSummary())showDetail();
      if(market&&!snapshot&&!qa23ModeCommit&&!qa40InitialPrepPending){qa47QueuePrep();}
      if(market&&!snapshot){if(!present.usableScheduled){present.usableScheduled=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(window.parent!==window)window.parent.postMessage({type:"mf:usable-paint"},window.origin);if(qa40InitialPrepPending)setTimeout(qa40FinishInitialPrep,0);setTimeout(()=>{if(!document.hidden&&!snapshot){hydrateVolume();expireVolume();if(!volumeHistory||volumeHistory.stale||volumeCoverage("7D")<10||volumeCoverage("30D")<10||Date.now()-volumeHistory.at>=volumeFreshMs)void loadVolumeHistory(false)}},0)}))}const saved=mode()==="Saved",key=saved?"saved":"live";present.marked ||= new Set();if(!present.marked.has(key)){present.marked.add(key);try{performance.mark("mf:radar-"+key+"-data-dom");if(window.parent!==window)window.parent.postMessage({type:"mf:data-dom",saved},window.origin)}catch{}}}

    }
    function chooseMarket() {
      snapshot = false;
      const now = Date.now();
      if(needsVolumeHistory())void loadVolumeHistory(false);
      if (!loading && (!market || !live || now - market.at >= freshFor) && now - lastAttempt >= 30000) {
        void load();
      } else {
        present();
      }
    }
    async function load() {
      snapshot = false;
      if (loading) return present();
      loading = true;
      lastAttempt = Date.now();
      present();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        // Market Frequencies: the same CoinGecko /coins/markets data (24h, 7d, 30d) through our
        // server, so the API key stays server side.
        let shared=null;
        try { if(window.parent!==window&&window.parent.origin===window.origin)shared=window.parent.mfMarketSnapshot; } catch {}
        const payload=shared?await shared():await (async()=>{const res=await fetch("/api/markets",{signal:controller.signal});if(!res.ok)throw Error("HTTP "+res.status);return res.json()})();
        const rows=quotes(payload.markets);
        // Avoid mixing times or replacing a good reading with an incomplete refresh.
        if (market && rows.some((p, i) => fields.some(k => known(market.rows[i][k]) && p[k] == null))) {
          throw Error("Incomplete refresh");
        }
        rows.forEach((p, i) => { if (!p.logo) p.logo = market?.rows[i].logo || ""; });
        const at=Date.parse(payload.retrievedAt);
        if(!Number.isFinite(at)||at>Date.now()||Date.now()-at>=maxSavedAge||market&&at<market.at)throw Error("Invalid or older source time");
        market = { at, rows };
        live = Date.now()-at<freshFor;
        try { localStorage.setItem(cacheKey, JSON.stringify(market)); }
        catch { /* Remain usable in memory if the browser disallows storage. */ }
      } catch {
        live = false;
      } finally {
        clearTimeout(timeout);
        loading = false;
        if (!snapshot) present();
      }
    }
    window.addEventListener("online", () => {
      if (!snapshot && !loading && !live) load();
      qa41ResumeHistory(true);
    });
    setInterval(()=>{if(!document.hidden)checkCoronaDay()},30000);
    document.addEventListener("visibilitychange", () => {
      if(!document.hidden){checkCoronaDay();qa41ResumeHistory()}else qa41ClearRetry();
      if (document.visibilityState === "visible" && !snapshot && !loading && mode() !== "Live") chooseMarket();
    });
    $("refresh").onclick = ()=>{qa41ResumeHistory(false,true);void load()};
    function setMotion(stopped){
      paused = stopped;
      $("stage").classList.toggle("paused", paused);
      $("motion").textContent = paused ? "Resume motion" : "Pause motion";if(qa37CanvasEnabled)qa37Sync();if(qa78Pixi)qa78Sync();
      $("motion").dataset.paused = String(paused);
      window.mfOrbitView?.setPaused(paused);
    }
    // A visitor who asks for less motion starts with a still Orbit and can still choose to start it.
    let stillByPreference=false;
    $("motion").onclick = () => { stillByPreference=false;setMotion(!paused); };
    if(panorama){
      const lessMotion=matchMedia("(prefers-reduced-motion: reduce)");
      const follow=()=>{
        if(lessMotion.matches){if(!paused){stillByPreference=true;setMotion(true)}}
        else if(stillByPreference){stillByPreference=false;setMotion(false)}
      };
      lessMotion.addEventListener?.("change",follow);follow();
    }
    // Market Frequencies: the recorded example button is left out of the live app.
    if ($("snapshot")) $("snapshot").onclick = () => {
      qa30CancelPrediction();cancelTimeframe();snapshot = true;
      metric = "vs SOL";
      view = "Orbit";
      selected = "DRIFT";
      present();
    };
    load();
  