// QA79: one shared button feedback engine. No initialization until a user action.
(()=>{const params=new URLSearchParams(location.hash.slice(1)),query=new URLSearchParams(location.search);
const opt=k=>params.get(k)??query.get(k);
const click=opt("click")??"crisp",sound=click==="soft"||click==="mechanical"||click==="steel"||click==="crisp",requestedHaptics=opt("haptic"),haptic=requestedHaptics==="off"?"rumble":requestedHaptics??"rumble",pulse=haptic==="rumble"?360:haptic==="steady"?260:haptic==="snap"?105:haptic==="strong"?100:haptic==="1"?16:0;
const pattern=haptic==="snap"?[40,24,65]:pulse;
let hapticsEnabled=requestedHaptics!=="off";try{if(localStorage.getItem("slushy.haptics.enabled")==="0")hapticsEnabled=false}catch{}
const stats={version:"QA79",hapticsEnabled,hapticMode:haptic,pattern,hardwareAmplitude:false,click:sound?click:"off",pulseMs:pulse,activations:0,soundsStarted:0,soundsSuppressed:0,radioSuppressed:0,vibrationRequests:0,vibrationAccepted:0,bySection:{radar:0,chart:0,radio:0,nav:0,other:0}};
let ctx=null,buffer=null,source=null,ticket=0;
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

const muted=()=>document.hidden||document.querySelector(".navMute")?.getAttribute("aria-pressed")==="true";
// Playback mode covers buffered, recorded and device speech, even while another tab is visible.
const radioActive=()=>{try{return Boolean(mode&&!paused)}catch{return Boolean(document.querySelector("#dock.is-playing"))}};
function silenceClick(){++ticket;try{source?.stop()}catch{}}
function feedback(touch,section="other",radioStart=false){
 stats.activations++;stats.bySection[section]=(stats.bySection[section]||0)+1;
 if(touch&&hapticsEnabled&&pulse&&!document.hidden&&typeof navigator.vibrate==="function"){try{stats.vibrationRequests++;if(navigator.vibrate(pattern))stats.vibrationAccepted++}catch{}}
 if(!sound)return;if(muted()||radioStart||radioActive()){stats.soundsSuppressed++;if(radioStart||radioActive())stats.radioSuppressed++;silenceClick();return}
 try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 ctx ||= new C({latencyHint:"interactive"});buffer ||= qa52MakeClick(ctx,click==="steel"||click==="crisp"?click:click==="mechanical");
 const own=++ticket,requested=performance.now();
 const play=()=>{if(own!==ticket||performance.now()-requested>80||muted()||radioActive()||ctx.state!=="running")return;
  try{source?.stop()}catch{}const node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;
  gain.gain.value=1;
  node.connect(gain);gain.connect(ctx.destination);source=node;
  node.onended=()=>{node.disconnect();gain.disconnect();if(source===node)source=null};node.start();stats.soundsStarted++;
 };
 if(ctx.state==="running")play();else ctx.resume().then(play).catch(()=>{});
 }catch{}
}
window.mfButtonFeedback=feedback;
window.mfJoystickContactAudio=()=>{if(click==="steel"||click==="crisp")feedback(false,"joystick")};
// One master browser vibration toggle; defaults to maximum continuous button pulse.
window.mfHapticsEnabled=()=>hapticsEnabled;
window.mfSilenceButtonClick=silenceClick;
window.mfButtonFeedbackReport=()=>({...stats,bySection:{...stats.bySection},audioContextState:ctx?.state??"not-created"});
// Match Radar timeframe controls: suppress callouts/selection/drag, never intercept activation.
const qa62Controls='button,summary,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],.prototypeNav a';
const qa62IsControl=e=>Boolean(e.target?.closest?.(qa62Controls));
const qa62SetInput=kind=>{if(document.documentElement.dataset.mfInput!==kind)document.documentElement.dataset.mfInput=kind};
document.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")qa62SetInput("touch");else if(e.pointerType==="mouse"||e.pointerType==="pen")qa62SetInput("pointer")},true);
document.addEventListener("keydown",e=>{if(e.key==="Tab"||e.key==="Enter"||e.key===" "||e.key.startsWith("Arrow"))qa62SetInput("keyboard")},true);
for(const event of ["contextmenu","selectstart","dragstart"])document.addEventListener(event,e=>{
 if(qa62IsControl(e)&&(event!=="contextmenu"||document.documentElement.dataset.mfInput!=="keyboard"))e.preventDefault();
},true);
document.addEventListener("click",e=>{
 if(!e.isTrusted)return;const b=e.target?.closest?.(qa62Controls+",a");
 if(!b||b.hasAttribute?.("data-mf-manual-haptic")||b.disabled||b.getAttribute("aria-disabled")==="true"||b.closest("[hidden],[inert]")||b.getAttribute("role")==="slider")return;
 if(b.tagName==="A"&&!b.closest(".prototypeNav"))return;
 const section=b.closest(".prototypeNav")?"nav":b.closest("#chartSection,#chartToolsPanel")?"chart":b.closest("#radioDesk,#dock")?"radio":b.closest("#radarCard")?"radar":"other";
 const radioStart=Boolean(b.closest("#hifiStations")||b.matches("#hifiPlay,#hifiPrev,#hifiNext,#dockPlay,#dockPrev,#dockNext,#standoutPlay,#listen,#pause,#dockPause"));
 feedback(e.pointerType==="touch"||e.sourceCapabilities?.firesTouchEvents===true,section,radioStart);
},true);
})();

/* Desktop keyboard navigation (Slushy, 14 Dec 2026). In Desktop navigation mode, entering Chart Labs
   puts keyboard focus on the chart, so the arrow keys work at once without clicking the chart first.
   A mouse click on a chart button (timeframe, 16:9, reset) hands focus back to the chart; keyboard
   users keep their own focus, and text fields, selects and open menus are never taken over. */
(()=>{
  const chart=document.getElementById('chartTouch');
  if(!chart)return;
  const typing='input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="slider"]';
  function focusChart(){
    if(document.body.dataset.navigation!=='desktop'||document.body.dataset.view!=='chartSection')return;
    if(document.body.classList.contains('chart-immersive')&&!chart.offsetParent)return;
    if(document.querySelector('dialog[open]'))return;
    const active=document.activeElement;
    if(active&&active!==document.body&&active.matches(typing))return;
    if(active&&active.closest&&active.closest('#chartToolsPanel:not([hidden]),#navPreferences[open]'))return;
    chart.focus({preventScroll:true});
  }
  let view=document.body.dataset.view;
  new MutationObserver(()=>{
    const next=document.body.dataset.view;
    if(next===view)return;
    view=next;
    if(next==='chartSection')requestAnimationFrame(focusChart);
  }).observe(document.body,{attributes:true,attributeFilter:['data-view']});
  document.addEventListener('click',e=>{
    if(e.detail===0)return;
    const button=e.target.closest&&e.target.closest('button');
    if(!button||!button.closest('#chartSection'))return;
    if(button.closest('#chartToolsPanel,#navPreferences,#sonarPanel,dialog')||button.hasAttribute('aria-controls'))return;
    requestAnimationFrame(focusChart);
  });
  if(view==='chartSection')requestAnimationFrame(focusChart);
})();

;

(()=>{const root=el('hifi'),desk=el('radioDesk'),select=el('radioAssetSelect'),slider=el('hifiVolume'),dial=el('hifiDial');if(!root||!desk||!select)return;
const buttons=new Map();for(const a of assets){const b=document.createElement('button');b.type='button';b.textContent=a[0];b.setAttribute('aria-label','Tune into '+a[2]);b.onclick=()=>{if(select.value!==a[1]){select.value=a[1];select.dispatchEvent(new Event('change',{bubbles:true}));sync()}};el('hifiStations').append(b);buttons.set(a[1],b)}
let volume=88;try{const v=localStorage.getItem('slushy.radio.volume');if(v!==null&&Number.isFinite(Number(v)))volume=Math.max(0,Math.min(100,Number(v)))}catch{}
function setVolume(v){volume=Math.max(0,Math.min(100,Math.round(v)));slider.value=volume;dial.setAttribute('aria-valuenow',volume);el('hifiPointer').style.transform='rotate('+(-135+2.7*volume)+'deg)';radio.setVolume(volume/100);try{localStorage.setItem('slushy.radio.volume',String(volume))}catch{}}
slider.oninput=()=>setVolume(Number(slider.value));let drag=null;dial.onpointerdown=e=>{if(e.button!==0)return;drag={id:e.pointerId,y:e.clientY,x:e.clientX,v:volume};dial.setPointerCapture(e.pointerId)};dial.onpointermove=e=>{if(drag?.id===e.pointerId)setVolume(drag.v+(drag.y-e.clientY+e.clientX-drag.x)*.65)};dial.onpointerup=dial.onpointercancel=()=>{drag=null};dial.onlostpointercapture=()=>{drag=null};dial.onkeydown=e=>{const v={ArrowUp:volume+5,ArrowRight:volume+5,ArrowDown:volume-5,ArrowLeft:volume-5,Home:0,End:100}[e.key];if(v!==undefined){e.preventDefault();setVolume(v)}};
el('hifiPlay').onclick=()=>el('dockPlay').click();el('hifiPrev').onclick=()=>el('dockPrev').click();el('hifiNext').onclick=()=>el('dockNext').click();el('hifiMute').onclick=()=>{el('dockMute').click();sync()};el('hifiSeek').oninput=()=>{if(mode==='recorded')radio.seek(Number(el('hifiSeek').value))};
const txt=(n,v)=>{if(n.textContent!==v)n.textContent=v},attr=(n,k,v)=>{if(n.getAttribute(k)!==v)n.setAttribute(k,v)};
function sync(){const a=active;for(const [id,b] of buttons)attr(b,'aria-pressed',String(id===a[1]));txt(el('hifiName'),a[2]);txt(el('hifiSymbol'),a[0]);txt(el('hifiFallback'),a[0]);const img=el('hifiLogo'),url=logoFor(a[1]);if(typeof url==='string'&&(url.startsWith('https://')||url.startsWith('/'))){if(img.getAttribute('src')!==url){img.hidden=true;el('hifiFallback').hidden=false;img.onload=()=>{img.hidden=false;el('hifiFallback').hidden=true};img.onerror=()=>{img.hidden=true;el('hifiFallback').hidden=false};img.src=url}}else{img.removeAttribute('src');img.hidden=true;el('hifiFallback').hidden=false}const p=!!mode&&!paused;attr(el('hifiPlay'),'aria-label',p?'Pause':'Play');attr(el('hifiMute'),'aria-pressed',String(muted));attr(el('hifiMute'),'aria-label',muted?'Unmute':'Mute');txt(el('hifiMute'),muted?'◖×':'◖))');const seek=el('hifiSeek');if(seek.disabled!==el('progress').disabled)seek.disabled=el('progress').disabled;if(document.activeElement!==seek&&seek.value!==el('progress').value)seek.value=el('progress').value;const status=el('playing').textContent;txt(el('hifiTime'),mode==='recorded'&&!seek.disabled?el('elapsed').textContent:status==='Slushy Radio · recorded briefing'?'Playing':status);}
const ns='http://www.w3.org/2000/svg';function meter(id){const svg=el(id),make=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);return n};for(let i=0;i<=24;i++){const a=(-58+i*116/24)*Math.PI/180,r=i%4===0?65:70;make('line',{x1:90+Math.sin(a)*r,y1:87-Math.cos(a)*r,x2:90+Math.sin(a)*77,y2:87-Math.cos(a)*77,stroke:'currentColor','stroke-width':i%4===0?1.5:.8})}make('path',{d:'M25 46 Q90 -4 155 46',stroke:'currentColor',fill:'none',opacity:'.5'});return make('line',{x1:90,y1:87,x2:90,y2:11,stroke:'#fff','stroke-width':2,transform:'rotate(-58 90 87)'})}
let needles=null;let smooth=0,raf=0,last=0;function frame(t){if(document.hidden||document.body.dataset.view!=='dock'){raf=0;return}if(t-last>32){last=t;const wave=radio.readSignal();let rms=0,peak=0;if(wave){for(const v of wave){const x=(v-128)/128;rms+=x*x;peak=Math.max(peak,Math.abs(x))}rms=Math.sqrt(rms/wave.length)}smooth=.72*smooth+.28*Math.min(1,rms*4);needles[0].setAttribute('transform','rotate('+(-58+116*smooth)+' 90 87)');needles[1].setAttribute('transform','rotate('+(-58+116*Math.min(1,peak*1.5))+' 90 87)');el('hifiWavePath').setAttribute('d',wave?Array.from(wave,(v,i)=>(i?'L':'M')+(i*240/(wave.length-1)).toFixed(1)+' '+(12-(v-128)/128*11).toFixed(1)).join(' '):'M0 12H240');sync()}raf=requestAnimationFrame(frame)}
function visibility(){if(!document.hidden&&document.body.dataset.view==='dock'&&!raf){needles ||= [meter('hifiMeterA'),meter('hifiMeterB')];raf=requestAnimationFrame(frame);}else if(document.hidden||document.body.dataset.view!=='dock'){cancelAnimationFrame(raf);raf=0}}
window.mfRadioSync=sync;new MutationObserver(visibility).observe(document.body,{attributes:true,attributeFilter:['data-view']});document.addEventListener('visibilitychange',visibility);setVolume(volume);sync();root.hidden=false;select.closest('label').hidden=true;desk.classList.add('hifiActive');visibility();
})();

;

(()=>{function startPlasma(){(()=>{const root=document.getElementById('hifi');if(!root)return;
const ranges=['hifiSeek','hifiVolume'].map(id=>{const input=el(id),wrap=document.createElement('div'),canvas=document.createElement('canvas');wrap.className='plasmaRange';canvas.setAttribute('aria-hidden','true');input.before(wrap);wrap.append(canvas,input);return {input,canvas}});
const meters=[...root.querySelectorAll('.hifiMeter')].map((host,i)=>{const canvas=document.createElement('canvas');canvas.className='meterPlasma';canvas.setAttribute('aria-hidden','true');host.prepend(canvas);return {canvas,violet:i===1}});
const reduced=matchMedia('(prefers-reduced-motion: reduce)');let raf=0,last=0;
function setup(c){const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return null;const native=Math.max(1,devicePixelRatio||1),d=Math.min(native,Math.max(1,Math.sqrt(360000/(w*h))));if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}const ctx=c.getContext('2d');if(!ctx)return null;ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h}}
const filamentTables=new Map();
function filamentTable(n){
  if(filamentTables.has(n))return filamentTables.get(n);
  const layers=[];
  for(let j=0;j<4;j++){
    const a=new Float64Array((n+1)*7);
    for(let i=0;i<=n;i++){const u=i/n,k=i*7;a[k]=Math.sin(Math.PI*u)**.45;
      const p=u*17+j*1.9,q=u*43-j*2.2,r=u*97+j;
      a[k+1]=Math.sin(p);a[k+2]=Math.cos(p);a[k+3]=Math.sin(q);a[k+4]=Math.cos(q);a[k+5]=Math.sin(r);a[k+6]=Math.cos(r);}
    layers.push(a);
  }
  if(filamentTables.size>=32)filamentTables.delete(filamentTables.keys().next().value);
  filamentTables.set(n,layers);return layers;
}
function filament(ctx,x0,x1,y,amp,time,violet=false){
  if(x1<=x0)return;const hue=violet?'#9a6bff':'#49e9ff',core=violet?'#e9ddff':'#dff8ff';
  ctx.save();ctx.globalCompositeOperation='lighter';const n=Math.max(2,Math.ceil((x1-x0)/4)),layers=filamentTable(n);
  const s1=Math.sin(time*1.6),c1=Math.cos(time*1.6),s2=Math.sin(-time*2.1),c2=Math.cos(-time*2.1),s3=Math.sin(time*3),c3=Math.cos(time*3);
  for(let j=0;j<4;j++){const a=layers[j];ctx.beginPath();for(let i=0;i<=n;i++){const k=i*7,x=x0+(x1-x0)*i/n;
    const dy=a[k]*amp*(.52*(a[k+1]*c1+a[k+2]*s1)+.27*(a[k+3]*c2+a[k+4]*s2)+.13*(a[k+5]*c3+a[k+6]*s3));
    if(i===0)ctx.moveTo(x,y+dy);else ctx.lineTo(x,y+dy);}
    ctx.strokeStyle=j===0?core:hue;ctx.globalAlpha=j===0?1:.48;ctx.lineWidth=j===0?1.8:1.35;ctx.shadowColor=hue;ctx.shadowBlur=j===0?8:12;ctx.stroke();
  }ctx.restore();
}
function draw(t){if(document.hidden||document.body.dataset.view!=='dock'){raf=0;return}const interval=reduced.matches?40:1000/60;if(!last||t-last>=interval-.75){last=t;const time=reduced.matches?0:t/1000;for(const {input,canvas} of ranges){const z=setup(canvas);if(!z)continue;const {ctx,w,h}=z,y=h/2,x0=8,x1=w-8,f=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min)),end=x0+(x1-x0)*Math.max(0,Math.min(1,f));ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x1,y);ctx.strokeStyle='#353b39';ctx.lineWidth=4;ctx.stroke();if(!input.disabled){ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(end,y);ctx.strokeStyle='#49e9ff';ctx.lineWidth=4;ctx.stroke();filament(ctx,x0,end,y,6,time)}}for(const {canvas,violet} of meters){const z=setup(canvas);if(!z)continue;const {ctx,w,h}=z;filament(ctx,2,w-2,h*.75,Math.min(12,h*.3),time*.7,violet)}}raf=requestAnimationFrame(draw)}
function visible(){if(!document.hidden&&document.body.dataset.view==='dock'&&!raf)raf=requestAnimationFrame(draw);else if(document.hidden||document.body.dataset.view!=='dock'){cancelAnimationFrame(raf);raf=0;last=0}}
new MutationObserver(visible).observe(document.body,{attributes:true,attributeFilter:['data-view']});document.addEventListener('visibilitychange',visible);visible();
})(); }
if(document.body.dataset.view==='dock')startPlasma();
else{const observer=new MutationObserver(()=>{if(document.body.dataset.view==='dock'){observer.disconnect();startPlasma()}});observer.observe(document.body,{attributes:true,attributeFilter:['data-view']})}
})();

;

(()=>{if(new URLSearchParams(location.search).get("perf")!=="1"&&new URLSearchParams(location.hash.slice(1)).get("perf")!=="1")return;
const out=document.createElement("div");out.style.cssText="position:fixed;top:44px;right:2px;z-index:99999;pointer-events:none;background:#08111e;color:#a7f3c5;font:10px system-ui;padding:4px;max-width:85vw;border:1px solid #326";document.body.append(out);
function update(){const n=performance.getEntriesByType("navigation")[0],p=performance.getEntriesByType("paint").find(x=>x.name==="first-contentful-paint"),m=window.mfStartup?.marks||{},ms=x=>Number.isFinite(x)?Math.round(x)+" ms":"…";
const start=m["market-request-init"],response=m["market-response"];
out.textContent="TTFB "+ms(n?.responseStart>0?n.responseStart:NaN)+" | Head "+ms(start)+" | FCP "+ms(p?.startTime)+" | Market "+ms(response)+" (+"+ms(response-start)+") | Radar "+ms(m["radar-usable-paint"])+" | HTML "+ms(n?.responseEnd)+" | pre-request "+ms(n?.requestStart>0?n.requestStart:NaN)+" | request wait "+ms(n?.requestStart>0&&n?.responseStart>=n.requestStart?n.responseStart-n.requestStart:NaN)+(window.mfAudioTiming?" | "+window.mfAudioTiming.station+" play "+ms(window.mfAudioTiming.ms)+" ("+(window.mfAudioTiming.cached?"cache":"network")+", ready "+window.mfAudioTiming.ready+", retries "+window.mfAudioTiming.retries+")":"")+(window.mfAudioCache?" | Audio cache "+window.mfAudioCache.count+"/10":"");
out.title="DNS "+ms(n?.domainLookupEnd-n?.domainLookupStart)+" | connect "+ms(n?.connectEnd-n?.connectStart)+" | request "+ms(n?.requestStart)+" | Frame loaded "+ms(m["radar-frame-load"])+" | Hidden panel styles "+ms(m["panel-styles-ready"])+" | Radar painted "+ms(m["radar-painted"]);}
const copy=document.createElement("button");copy.type="button";copy.textContent="Copy QA79 diagnostics";copy.style.cssText="display:block;margin-top:2px;pointer-events:auto;font:inherit;min-height:30px;padding:4px 8px;color:#a7f3c5;background:#08111e;border:1px solid #326";
copy.addEventListener("click",async()=>{
 const n=performance.getEntriesByType("navigation")[0];const hapticsEnabled=window.mfHapticsEnabled?.()??true;
const stats={version:"QA79",hapticsEnabled,timestamp:new Date().toISOString(),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},navigation:n?Object.fromEntries(["type","domainLookupStart","domainLookupEnd","connectStart","connectEnd","secureConnectionStart","requestStart","responseStart","responseEnd","domInteractive","domContentLoadedEventEnd","loadEventEnd","transferSize","encodedBodySize","decodedBodySize"].map(k=>[k,n[k]])):null,marks:{...window.mfStartup?.marks},audio:window.mfAudioTiming?{ms:window.mfAudioTiming.ms,cached:window.mfAudioTiming.cached,ready:window.mfAudioTiming.ready,retries:window.mfAudioTiming.retries}:null};
 try{stats.radar=document.getElementById("radarFrame").contentWindow.mfQa58Report?.()}catch{}
 stats.feedback=window.mfButtonFeedbackReport?.();stats.joystickHaptics=window.mfJoystickHapticsReport?.();stats.tilt=window.mfTiltReport?.();const json=JSON.stringify(stats,null,2);
 try{await navigator.clipboard.writeText(json);copy.textContent="Copied QA79 diagnostics"}catch{const blob=new Blob([json],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="QA79-diagnostics.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);copy.textContent="Saved diagnostics"}
});
out.after(copy);copy.style.cssText+=";position:fixed;bottom:2px;right:2px;z-index:99999";
window.addEventListener("mf:audio-latency",update);update();let count=0;const t=setInterval(()=>{update();if(++count===12)clearInterval(t)},1000);
})();
