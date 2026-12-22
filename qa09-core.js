
const assets=[['SOL','solana','Solana','Ecosystem benchmark'],['JUP','jupiter-exchange-solana','Jupiter','Trading aggregation'],['BONK','bonk','Bonk','Community token'],['RAY','raydium','Raydium','Decentralized exchange'],['PYTH','pyth-network','Pyth Network','Market data oracles'],['PENGU','pudgy-penguins','Pudgy Penguins','Consumer ecosystem'],['JTO','jito-governance-token','Jito','Staking infrastructure'],['ORCA','orca','Orca','Decentralized exchange'],['HNT','helium','Helium','Wireless infrastructure'],['DRIFT','drift-protocol','Drift','Derivatives infrastructure']];
// All shipped recordings work even if the optional transcript request is slow or offline.
const recordings=Object.fromEntries(assets.map(([symbol])=>[symbol,{file:'briefings/'+symbol.toLowerCase()+'.mp3'}]));
let playingEditorial=null;
const radioEditorialDiagnostics=typeof location!=="undefined"&&new URLSearchParams(location.search).get("utm_source")==="mission_control";
function radioEditorialLabel(value){
  switch(value){
    case 'adaptive-v2': return 'Adaptive V2.3';
    case 'adaptive': return 'Adaptive V1';
    case 'approved-fallback': return 'Adaptive V1 fallback';
    case 'legacy-fallback': return 'Standard fallback';
    default: return 'Mode unrecorded';
  }
}
function syncRadioEditorial(){
  const device=el('source').value==='device';
  const rec=playingEditorial?.symbol===active[0]?playingEditorial.recording:recordings[active[0]];
  const label=device?'Device voices':radioEditorialLabel(rec?.editorialMode);
  const subtitle=el('radioSubtitle'),hifi=el('hifiEditorialMode');
  if(!radioEditorialDiagnostics){
    if(subtitle){const text=active[0]+' Market Briefing · '+(device?'Snapshot':'Recorded');if(subtitle.textContent!==text)subtitle.textContent=text;subtitle.title='';}
    if(hifi){hifi.hidden=true;hifi.textContent='';hifi.title='';hifi.dataset.edition='other';}
    return;
  }
  const detail=device?'Live snapshot using device voices':(rec?.timestamp?'Recorded market snapshot '+new Date(rec.timestamp).toLocaleString():'Recorded editorial metadata unavailable');
  if(subtitle){const text=active[0]+' · '+label;if(subtitle.textContent!==text)subtitle.textContent=text;subtitle.title=detail;}
  if(hifi){hifi.hidden=false;if(hifi.textContent!==label)hifi.textContent=label;hifi.title=detail;hifi.dataset.edition=device?'device':rec?.editorialMode==='adaptive-v2'?'v2':rec?.editorialMode==='legacy-fallback'?'fallback':'other';}
}

const el=id=>document.getElementById(id),usd=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:7}):'—',compact=v=>Number.isFinite(v)?'$'+Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(v):'—';
let active=assets[0],markets=new Map(),cache=new Map(),controller,seq=0,current=null,windowDays=10;
let chartGeometry=null,standoutSelectionRevision=0;
let chartLoadState={state:'loading',detail:''};
function stats(refreshRanks=true){const m=markets.get(active[1]);el('price').textContent=usd(m?.price);el('change').textContent=Number.isFinite(m?.change)?signed(m.change)+'% / 24h':'—';el('cap').textContent=compact(m?.cap);el('volume').textContent=compact(m?.volume);el('updated').textContent=m?.updated?new Date(m.updated).toLocaleString():'—';el('snapshotTime').textContent=m?.updated?'Snapshot '+new Date(m.updated).toLocaleString():'Snapshot unavailable';renderRadio();if(refreshRanks)renderDiscovery();}
function svg(tag,attrs,text){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;el('chart').append(n)}
function drawVolatility(all,start,end,W,right,origin=start){const root=el('volChart');root.replaceChildren();root.setAttribute('viewBox','0 0 '+W+' 64');const values=[];for(let i=start;i<end;i++)values.push(volatilityRadar(all.slice(0,i+1),chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000));const valid=values.filter(Boolean);const max=Math.max(.01,...valid.map(v=>Math.max(v.latest,v.mean??0)));const step=(right-8)/viewCount,left=8+(start-origin)*step;const add=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);root.append(e)};values.forEach((v,i)=>{if(!v)return;const height=44*v.latest/max;add('rect',{x:left+step*i,y:56-height,width:Math.max(.5,step*.7),height,fill:v.z===null?'#a0afbf':v.z>=2?'#ff36c7':v.z>=1?'#9945ff':v.z<=-1?'#00e5ff':'#a0afbf'})});if(valid.some(v=>v.mean!==null)){let path='';values.forEach((v,i)=>{if(v&&v.mean!==null)path+=(path?' L':'M')+(left+step*(i+.5))+' '+(56-44*v.mean/max)});add('path',{d:path,stroke:'#a0afbf','stroke-dasharray':'3 3',fill:'none'})}const slider=el('historyPosition');slider.max=Math.max(0,all.length-viewCount);slider.value=Number(slider.max)-Math.max(0,viewOffset);slider.disabled=Number(slider.max)===0}
function axisPrice(v,step){const digits=Math.min(12,Math.max(0,Math.ceil(-Math.log10(Math.max(step,1e-12)))+1));return '$'+v.toFixed(digits)}
function draw(d,fast=false){current=d;const chart=el('chart'),W=chart.clientWidth||160,H=chart.clientHeight||120,top=Math.min(18,H*.12),bottom=Math.max(top+1,H-Math.min(32,H*.22)),plotHeight=bottom-top,right=Math.max(10,W-Math.min(88,Math.max(58,W*.22)));chart.setAttribute('viewBox',`0 0 ${W} ${H}`);chart.setAttribute('preserveAspectRatio','xMidYMid meet');const all=d.candles;const replayEnd=window.sonarChart?.replayEnd;const win=Number.isInteger(replayEnd)?window.ChartNavigation.replayWindow(replayEnd,all.length):window.ChartNavigation.fluidWindow(viewOffset,viewCount,all.length);viewCount=win.count;viewOffset=win.offset;const {start,end,axisEnd}=win,origin=win.origin??start,c=all.slice(start,end),scaleCandles=!Number.isInteger(replayEnd)&&viewOffset<0?all.slice(-viewCount):c;if(!fast){drawVolatility(all,start,end,W,right,origin);const vr=volatilityRadar(all.slice(0,end),chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000);el('volatilityReading').textContent=vr?'Volatility · '+volatilityLabel(vr)+' · '+vr.latest.toFixed(2)+'% per '+chartTf+' candle (6-candle window)':'Volatility · insufficient history';}const prior=Number.isInteger(replayEnd)?all.slice(Math.max(0,end-21),end-1):all.slice(-21,-1),s=Math.min(...prior.map(x=>x[3])),r=Math.max(...prior.map(x=>x[2]));const low=Math.min(...scaleCandles.map(x=>x[3])),high=Math.max(...scaleCandles.map(x=>x[2])),pad=(high-low||high*.01)*.08;const y=v=>bottom-(v-low+pad)/(high-low+2*pad)*plotHeight;const step=(right-8)/viewCount,left=8+(start-origin)*step;chartGeometry={W,H,top,bottom,right,step,start,end,axisEnd,origin,count:viewCount,left,y,priceAt:py=>low-pad+(bottom-py)*(high-low+2*pad)/plotHeight};el('chart').replaceChildren();for(let i=0;i<5;i++){const v=low+(high-low)*i/4;svg('line',{x1:8,x2:right,y1:y(v),y2:y(v),stroke:'#80ff00','stroke-opacity':.23,'stroke-dasharray':'3 5'});svg('text',{x:right+5,y:y(v)+4,fill:'#a0afbf','font-size':12},axisPrice(v,(high-low)/4))}
for(let i=1;i<5;i++){const x=8+(right-8)*i/5;svg('line',{x1:x,x2:x,y1:top,y2:bottom,stroke:'#80ff00','stroke-opacity':.10,'stroke-dasharray':'3 5'})}svg('defs',{});const defs=chart.lastChild,clip=document.createElementNS('http://www.w3.org/2000/svg','clipPath'),clipRect=document.createElementNS('http://www.w3.org/2000/svg','rect');clip.id='fluidPlotClip';for(const [k,v] of Object.entries({x:8,y:top,width:right-8,height:plotHeight}))clipRect.setAttribute(k,v);clip.append(clipRect);defs.append(clip);const first=chart.children.length;if(window.sonarChart?.enabled)window.sonarChart.overlay(all,end,c.length,step,y,left);
c.forEach((a,i)=>{const x=left+step*(i+.5),color=a[4]>=a[1]?'#00e5ff':'#ff36c7',edge=a[4]>=a[1]?'#2456dc':'#c61048';svg('line',{x1:x,x2:x,y1:y(a[2]),y2:y(a[3]),stroke:color,'stroke-width':Math.min(1,step*.6)});svg('rect',{class:'candle-body',x:x-step*.32,y:Math.min(y(a[1]),y(a[4])),width:step*.64,height:Math.max(1,Math.abs(y(a[1])-y(a[4]))),fill:color,stroke:edge,'stroke-width':Math.min(1.5,step*.19)})});

for(const n of Array.from(chart.children).slice(first))n.setAttribute('clip-path','url(#fluidPlotClip)');svg('text',{x:8,y:H-6,fill:'#a0afbf','font-size':12},new Date(c[0][0]).toLocaleDateString());svg('text',{x:right,y:H-6,fill:'#a0afbf','font-size':12,'text-anchor':'end'},new Date(all[Math.min(axisEnd,end)-1][0]+(axisEnd-Math.min(axisEnd,end))*(chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000)).toLocaleDateString());
el('support').textContent='Recent low '+usd(s);el('resistance').textContent='Recent high '+usd(r);el('chartStatus').textContent=c.length+' of '+all.length+' candles · Last candle '+new Date(all[all.length-1][0]).toLocaleString()+' · Retrieved '+new Date(d.retrievedAt).toLocaleString();if(!fast)renderRadio();window.chartTools?.render();window.microHistory?.render?.();window.chartVolume?.draw();window.chartElastic?.apply();window.chartScrubUI?.draw();window.chartScrubUI?.resetEvent();}
window.drawScrubChart=draw;
// Lightweight free cursor overlay; do not rebuild the chart on mouse movement.
(()=>{const chart=el('chart'),surface=el('chartTouch');let id=0,last=null;function clear(){last=null;cancelAnimationFrame(id);id=0;chart.querySelector('#fluidCursor')?.remove()}function paint(){id=0;chart.querySelector('#fluidCursor')?.remove();if(!last||!chartGeometry||window.chartTools?.mode()!=='pan'||last.buttons||window.sonarChart?.playing)return;const g=chartGeometry,m=chart.getScreenCTM();if(!m)return;const p=chart.createSVGPoint();p.x=last.x;p.y=last.y;const q=p.matrixTransform(m.inverse());if(q.x<8||q.x>g.right||q.y<g.top||q.y>g.bottom)return;const ns='http://www.w3.org/2000/svg',group=document.createElementNS(ns,'g');group.id='fluidCursor';group.setAttribute('pointer-events','none');for(const coords of [[q.x,q.x,g.top,g.bottom],[8,g.right,q.y,q.y]]){const line=document.createElementNS(ns,'line');for(const [k,v] of Object.entries({x1:coords[0],x2:coords[1],y1:coords[2],y2:coords[3],stroke:'#a6c4d4','stroke-opacity':.7,'stroke-dasharray':'3 4'}))line.setAttribute(k,v);group.append(line)}chart.append(group)}surface.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;last={x:e.clientX,y:e.clientY,buttons:e.buttons};if(!id)id=requestAnimationFrame(paint)});surface.addEventListener('pointerleave',clear);surface.addEventListener('pointerdown',clear);window.addEventListener('blur',clear)})();
let chartTf='1d',chartWait=null,chartDeferred=true;async function loadChart(a){chartDeferred=false;window.chartElastic?.cancel();const tf=chartTf,token=++seq;chartWait?.();controller?.abort();controller=new AbortController();current=null;chartGeometry=null;window.sonarChart?.clear('Loading Sonar data…');window.microHistory?.render?.();window.chartTools?.resetForMarket();chartLoadState={state:'loading',detail:''};window.prototypeUI?.chartMessage('loading');el('chart').replaceChildren();el('volChart').replaceChildren();el('chartVolume')?.replaceChildren();el('volatilityReading').textContent='Loading '+tf+' candles…';el('chartStatus').textContent='Loading '+tf+' candles…';try{if(el('chartSection').hidden&&recordings[a[0]]){await new Promise(resolve=>{const timer=setTimeout(done,165);function done(){clearTimeout(timer);chartWait=null;resolve()}chartWait=done});if(token!==seq)return;}const key=tf==='4h'?a[1]:a[1]+':'+tf;let d=cache.get(key);if(!d||Date.now()-d.saved>900000){const res=await fetch('/api/candles?id='+encodeURIComponent(a[1])+'&tf='+tf,{signal:controller.signal});d=await res.json();if(!res.ok)throw Error(d.error||'Chart request failed');d.saved=Date.now();cache.set(key,d)}if(token===seq){if(el('chartSection').hidden){current=d;if(el('source').value==='device')renderRadio()}else draw(d);chartLoadState={state:'ready',detail:''};window.prototypeUI?.chartMessage('ready')}}catch(e){if(token===seq){window.sonarChart?.clear('Sonar unavailable · chart request failed');el('chartStatus').textContent='Chart unavailable: '+e.message;el('volatilityReading').textContent=tf+' unavailable · try another timeframe';chartLoadState={state:'error',detail:e.message};window.prototypeUI?.chartMessage('error',e.message)}}}function tune(a,play=false){
  stopRadio();
  if(window.sonarChart?.playing)window.sonarChart.stop();
  standoutSelectionRevision++;
  active=a;
  window.mfRadioSync?.();
  el('source').value='recorded';
  el('recorded').hidden=false;
  if(play)listenRadio(true);else scheduleSelectedWarm();
  el('assetSelect').value=a[1];el('radioAssetSelect').value=a[1];viewCount=60;viewOffset=0;manualView=false;for(const b of el('radar').children)b.setAttribute('aria-pressed',String(b.dataset.asset===a[0]));el('dockAsset').textContent=a[0];current=null;for(const b of el('dial').children)b.setAttribute('aria-pressed',String(b.dataset.id===a[1]));el('symbol').textContent=a[0];el('name').textContent=a[2];el('role').textContent=a[3];el('brief').textContent='Exploring '+a[2]+' · '+a[3];stats(false);el('chart').replaceChildren();el('volatilityReading').textContent='Volatility · loading';el('support').textContent='Support —';el('resistance').textContent='Resistance —';el('chartStatus').textContent='Loading '+a[0]+' candles…';if(document.body.dataset.view!=='chartSection'&&el('source').value==='recorded'){chartWait?.();controller?.abort();++seq;chartGeometry=null;chartDeferred=true;chartLoadState={state:'loading',detail:''};return Promise.resolve()}return loadChart(a)}
for(const a of assets){const b=document.createElement('button');b.textContent=a[0];b.dataset.id=a[1];b.setAttribute('aria-label','Tune into '+a[2]);b.addEventListener('click',()=>selectAsset(a));el('dial').append(b)}
const signed=v=>(v>0?'+':'')+v.toFixed(2);
function metrics(){const c=current?.candles;if(!c||c.length<2)return {};const last=c[c.length-1],first=c[0],target=last[0]-7*86400000;const old=c.filter(x=>x[0]<=target).pop();const prior=c.slice(-21,-1),lo=Math.min(...prior.map(x=>x[3])),hi=Math.max(...prior.map(x=>x[2]));const returns=c.slice(1).map((x,i)=>Math.log(x[4]/c[i][4]));const mean=returns.reduce((a,b)=>a+b,0)/returns.length;return {week:old?100*(last[4]/old[4]-1):null,span:100*(last[4]/first[4]-1),lo,hi,vol:100*Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length),position:hi>lo?100*(last[4]-lo)/(hi-lo):null};}
function renderRadio(){
syncRadioEditorial();
const rec=recordings[active[0]];
if(el('source').value==='recorded'&&!rec?.lines){
  el('radioTitle').textContent='Recorded '+active[0]+' briefing';
  el('recorded').textContent='Recorded '+active[0]+' snapshot';
  el('dialogue').replaceChildren();
  el('brief').textContent=active[2]+' · Recorded snapshot · Transcript unavailable';
  return;
}
if(rec?.lines&&el('source').value==='recorded'){const title='Recorded '+active[0]+' briefing';if(el('radioTitle').textContent!==title||renderRadio.lastRecording!==rec){el('radioTitle').textContent=title;renderRadio.lastRecording=rec;el('recorded').textContent='Market snapshot '+new Date(rec.timestamp).toLocaleString()+' · recorded briefing';el('dialogue').replaceChildren(...rec.lines.map((line,i)=>{const p=document.createElement('div'),head=document.createElement('strong');p.className='speech';head.textContent=rec.speakers?.[i]||(i%2?'Dusty':'Slushy');p.append(head,document.createTextNode(line));return p}))}el('brief').textContent=active[2]+' · Recorded snapshot '+new Date(rec.timestamp).toLocaleString()+' · Not live chart data';return}renderRadio.lastRecording=null;el('radioTitle').textContent=recordings[active[0]]&&el('source').value==='recorded'?'Recorded '+active[0]+' briefing':'Current '+active[0]+' · device voices';const m=markets.get(active[1]),sol=markets.get('solana'),q=metrics();const change=Number.isFinite(m?.change)?signed(m.change)+'% over 24 hours':'unavailable';const rel=Number.isFinite(m?.change)&&Number.isFinite(sol?.change)?signed(m.change-sol.change)+' percentage points versus SOL':'unavailable';const ratio=Number.isFinite(m?.volume)&&m?.cap>0?(100*m.volume/m.cap).toFixed(1)+'%':'unavailable';const week=Number.isFinite(q.week)?signed(q.week)+'%':'unavailable';const vol=Number.isFinite(q.vol)?q.vol.toFixed(2)+'%':'unavailable';const range=Number.isFinite(q.lo)?usd(q.lo)+' to '+usd(q.hi):'unavailable';const span=Number.isFinite(q.span)?signed(q.span)+'%':'unavailable';const pos=Number.isFinite(q.position)?q.position.toFixed(0)+'% of the prior range (values outside 0–100% are outside that range)':'unavailable';
const scripts={
SOL:['Is the whole ecosystem moving together, Dusty?','SOL is our benchmark. Its 24-hour change is '+change+'. Across the retrieved historical dataset, close-to-close performance is '+span+'.','How does that compare with the past week?','The seven-day close-to-close return is '+week+'. Different time horizons answer different questions.'],
JUP:['Jupiter routes swaps. Does that mean its token must follow SOL?','Not necessarily. JUP is '+rel+' in 24-hour return difference. That measures token performance, not routing activity.','What would tell us about the actual service?','We would need protocol swap data. Token trading volume here is '+compact(m?.volume)+', not Jupiter protocol volume.'],
BONK:['Community tokens can move quickly. How jumpy has BONK been?','The standard deviation of successive candle log returns is '+vol+' per candle, not annualized.','And where is it relative to its recent trading range?','The prior range is '+range+'. Its latest candle close sits at '+pos+'. This is descriptive, not a forecast.'],
RAY:['Raydium is an exchange. Is its token volume the same as exchange activity?','No. RAY token volume is '+compact(m?.volume)+'. Its volume-to-market-cap ratio is '+ratio+'.','Can we call that liquidity?','No. Pool reserves and price impact require separate on-chain measurements. The ratio only compares reported turnover with market capitalization.'],
PYTH:['Pyth delivers price data. What does its own price tell us?','The PYTH token has a 24-hour change of '+change+'. That is not a measure of oracle accuracy or adoption.','What about the longer picture?','Its seven-day candle return is '+week+'. To evaluate the oracle itself we would need usage and feed-quality data.'],
PENGU:['A consumer brand and a token are two different things, right?','Right. PENGU market capitalization is '+compact(m?.cap)+'. That is not the value of the brand or its sales.','What is the token market doing?','Its close-to-close return across the historical dataset is '+span+'. We cannot infer consumer demand from that alone.'],
JTO:['Does buying JTO mean I am measuring staking yields?','No. JTO token performance is '+rel+' in 24-hour return difference. It is distinct from liquid staking returns.','What would we need to assess staking?','Staking-specific data. Here we can observe the token’s seven-day return of '+week+', not staking yield.'],
ORCA:['Concentrated liquidity sounds like a narrow trading lane. Is that what this chart shows?','This chart shows ORCA token prices, not liquidity positions. Its prior candle range is '+range+'.','So the lines are not liquidity walls?','Correct. They are observed price extremes. Pool-level data would be needed to locate actual liquidity.'],
HNT:['Helium is about wireless infrastructure. Can the chart tell us how much the network is used?','No. HNT market capitalization is '+compact(m?.cap)+' and its seven-day candle return is '+week+'.','What would measure network use?','Network-specific usage metrics, not token prices. The market chart is only one part of the story.'],
DRIFT:['Derivatives can involve leverage. Does DRIFT token volatility measure that leverage?','No. Its historical per-candle log-return volatility is '+vol+'. That describes token price variability.','What about trading activity?','Reported token volume is '+compact(m?.volume)+'. We would need separate derivatives open interest and liquidation data to assess protocol leverage.']};
if(active[0]==='SOL'&&Number.isFinite(m?.change)&&Number.isFinite(q.span)){scripts.SOL[2]=m.change*q.span<0?'Those time horizons point in opposite directions. What about the past week?':'How does that compare with the past week?'}const day=Math.floor(Date.now()/86400000),rotation=((day+assets.indexOf(active))%3+3)%3;
const alternatives={
SOL:[['What does a week of trading reveal that a single day cannot?','The seven-day candle return is '+week+', compared with a market snapshot change of '+change+'.','Are those measurements directly interchangeable?','No. They cover different periods and may end at different timestamps.'],['How wide has Solana’s recent trading range been?','The preceding candle extremes are '+range+'.','Does that establish a floor or ceiling?','No. Those are observed extremes, not guaranteed barriers.']],
JUP:[['How much JUP changes hands compared with its market cap?','Reported daily turnover relative to capitalization is '+ratio+'.','Does that measure Jupiter swap activity?','No. Token turnover and protocol swap activity are separate.'],['Is Jupiter moving with our benchmark today?','Its return difference is '+rel+'.','Can that explain why traders are using Jupiter?','No. We would need routing and usage data.']],
BONK:[['Can a single daily return hide a volatile market?','BONK’s per-candle log-return variability is '+vol+'.','Does that tell us which direction comes next?','No. Variability measures dispersion, not direction.'],['How much BONK trading is reported today?','Token volume is '+compact(m?.volume)+', relative to capitalization of '+compact(m?.cap)+'.','Is that the amount available to buy or sell at one price?','No. That requires order-book or pool-depth information.']],
RAY:[['What does RAY’s performance look like beside SOL?','The daily return difference is '+rel+'.','Does that tell us how much Raydium earns?','No. Protocol revenue requires separate evidence.'],['Can we use the token chart to study recent price behavior?','The preceding range is '+range+'.','Are those actual pool boundaries?','No. They are token price observations.']],
PYTH:[['How does a data network’s token compare with SOL?','PYTH’s daily return difference is '+rel+'.','Does that measure the quality of its price feeds?','No. Feed accuracy and availability require separate measurements.'],['What is the market paying attention to in PYTH?','We can observe reported volume of '+compact(m?.volume)+', but not traders’ motives.','Can volume tell us how many applications use Pyth?','No. Application usage needs separate data.']],
PENGU:[['How active is the PENGU token market?','Its reported volume-to-cap ratio is '+ratio+'.','Does that measure merchandise sales?','No. Token turnover is distinct from consumer sales.'],['How has PENGU behaved over the past week?','Its seven-day candle return is '+week+'.','Can we infer community growth from that?','Not from price alone.']],
JTO:[['How variable has JTO’s token price been?','Historical per-candle log-return volatility is '+vol+'.','Is that the variability of staking rewards?','No. Those rewards require staking-specific data.'],['What does JTO’s market capitalization represent?','Reported token capitalization is '+compact(m?.cap)+'.','Is that the total value staked through Jito?','No. Those are different measurements.']],
ORCA:[['How active is ORCA’s token market?','Reported daily volume is '+compact(m?.volume)+'.','Does that show how much liquidity is concentrated near the current price?','No. We need pool-level liquidity data for that.'],['How has ORCA moved relative to Solana?','Its daily return difference is '+rel+'.','Does that tell us whether its exchange is efficient?','No. Execution quality needs separate measurements.']],
HNT:[['What does HNT’s recent price range look like?','The preceding candle extremes are '+range+'.','Can we read wireless coverage from that chart?','No. Coverage requires network data.'],['How does Helium’s token behave relative to SOL?','The daily return difference is '+rel+'.','Does that measure demand for wireless connectivity?','No. Token performance and network demand are distinct.']],
DRIFT:[['How does DRIFT compare with SOL today?','The daily return difference is '+rel+'.','Does that reveal traders’ leverage?','No. We need derivatives position data.'],['What can we learn from DRIFT’s recent price range?','The preceding extremes are '+range+'.','Are those liquidation levels?','No. Actual liquidation levels require position-specific data.']]
};
if(rotation) scripts[active[0]]=alternatives[active[0]][rotation-1];
if(Number.isFinite(m?.change)&&Number.isFinite(q.week)){const contrast=m.change*q.week<0?'The daily snapshot and weekly candle return point in opposite directions.':m.change===0||q.week===0?'At least one measured return is flat.':'The daily snapshot and weekly candle return have the same sign.';scripts[active[0]].push('What about the difference between today and the past week?','The daily snapshot is '+change+', and the seven-day candle return is '+week+'. '+contrast+' Neither establishes what happens next.');}
el('dialogue').replaceChildren();scripts[active[0]].forEach((line,i)=>{const p=document.createElement('div');p.className='speech';const s=document.createElement('strong');s.textContent=i%2?'Dusty':'Slushy';p.append(s,document.createTextNode(line));el('dialogue').append(p)});el('brief').textContent=active[2]+' · Market snapshot '+(m?.updated?new Date(m.updated).toLocaleString():'unavailable')+' · Historical close '+(current?new Date(current.candles[current.candles.length-1][0]).toLocaleString():'unavailable');}
function logoFor(id){const u=markets.get(id)?.image;if(typeof u==='string'&&u.startsWith('https://'))return u;const r=radarToken.byId?.get(id)?.logo;return typeof r==='string'&&r.startsWith('https://')?r:null}
function radarToken(a){const token=document.createElement('span');token.className='radarToken';const url=logoFor(a[1]);if(typeof url==='string'&&url.startsWith('https://')){const img=document.createElement('img');img.src=url;img.alt='';img.onerror=()=>img.remove();token.append(img)}const name=document.createElement('span'),symbol=document.createElement('strong'),full=document.createElement('small');symbol.textContent=a[0];full.textContent=a[2];name.append(symbol,full);token.append(name);return token}
function compactRadarRow(a,label,value,scale,color,detail){const b=document.createElement('button');b.className='radarRow';const score=document.createElement('span');score.className='radarScore';score.textContent=label;score.style.color=color;const bar=document.createElement('span');bar.className='diffbar';if(Number.isFinite(value)){const fill=document.createElement('i');fill.style.width=Math.min(100,Math.abs(value)/scale*100)+'%';fill.style.left='0';fill.style.background=color;bar.append(fill)}b.append(radarToken(a),score,bar);b.title=detail;b.setAttribute('aria-label',a[2]+' '+detail);b.onclick=()=>selectAsset(a);return b}
let perfWindow=7;
function renderDiscovery(){const root=el('discover');root.replaceChildren();if(radarData){const rows=radarData.tokens.map(t=>({a:assets.find(x=>x[1]===t.id),p:t.performance.find(p=>p.window===perfWindow)})).filter(x=>x.a&&x.p).sort((a,b)=>Math.abs(b.p.vsSolPts)-Math.abs(a.p.vsSolPts));const solP=radarData.tokens.map(t=>t.performance.find(p=>p.window===perfWindow)).find(Boolean);el('perfBaseline').textContent=solP?'SOL baseline: 0 pp · SOL actual '+perfWindow+'D return '+signed(solP.solChangePct)+'% · '+solP.fromDay+' to '+solP.toDay:'Not enough shared days for '+perfWindow+'D';const scale=Math.max(1,Math.ceil(Math.max(0,...rows.map(x=>Math.abs(x.p.vsSolPts)))));el('perfAxis').textContent='Magnitude / '+scale+' pp';for(const {a,p} of rows)root.append(compactRadarRow(a,signed(p.vsSolPts)+' pp',p.vsSolPts,scale,p.vsSolPts>=0?'#00e5ff':'#ff36c7',perfWindow+'D return '+signed(p.tokenChangePct)+'% versus SOL '+signed(p.solChangePct)+'%, a difference of '+signed(p.vsSolPts)+' percentage points'));if(!rows.length)root.textContent='Insufficient historical data';return}const sol=markets.get('solana');if(!Number.isFinite(sol?.change)){root.textContent='Benchmark unavailable';return}el('perfBaseline').textContent='Market snapshot until the scan finishes · SOL actual 24h return '+signed(sol.change)+'%';const rows=assets.filter(a=>a[0]!=='SOL'&&Number.isFinite(markets.get(a[1])?.change)).map(a=>({a,d:markets.get(a[1]).change-sol.change})).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d));const scale=Math.max(1,Math.ceil(Math.max(0,...rows.map(x=>Math.abs(x.d)))));el('perfAxis').textContent='Magnitude / '+scale+' pp';for(const x of rows)root.append(compactRadarRow(x.a,signed(x.d)+' pp',x.d,scale,x.d>=0?'#00e5ff':'#ff36c7','24h return difference versus SOL '+signed(x.d)+' percentage points'))}
for(const b of document.querySelectorAll('.windowPills button'))b.onclick=()=>{perfWindow=Number(b.dataset.window);for(const x of document.querySelectorAll('.windowPills button'))x.setAttribute('aria-pressed',String(x===b));renderDiscovery()};
function setWindow(n){windowDays=n;viewCount=n===30?180:60;viewOffset=0;if(current)draw(current)}
let viewCount=60,viewOffset=0,manualView=false,gesture=null,frame=0;
const touch=el('chartTouch');
function readChartPref(key,fallback){try{return localStorage.getItem('slushy.chart.'+key)??fallback}catch{return fallback}}
function saveChartPref(key,value){try{localStorage.setItem('slushy.chart.'+key,value)}catch{}}
let navigationMode=readChartPref('navigationMode',window.matchMedia('(pointer: coarse)').matches?'touch':'desktop');if(!['touch','joystick','desktop'].includes(navigationMode))navigationMode='touch';
let reversePan=readChartPref('reversePan','false')==='true',reverseZoom=readChartPref('reverseZoom','false')==='true';
function navigationHint(){if(navigationMode==='tilt')return 'Tilt left/right to pan · forward/back to zoom · tap Tilt to stop';if(navigationMode==='touch')return 'Drag left/right · Pinch either chart or across both';if(navigationMode==='desktop')return '← → move through candles · ↑ ↓ zoom · Shift for faster · Drag and scroll wheel work too';return 'Touch to center + zoom · Hold: '+(reverseZoom?'↑ zoom out · ↓ zoom in':'↑ zoom in · ↓ zoom out')+' · '+(reversePan?'← later · → earlier':'← earlier · → later')+'. Diagonal: pan + zoom. Move farther to accelerate.'}
for(const [id,key] of [['invertPan','reversePan'],['invertZoom','reverseZoom']]){const input=el(id);input.checked=key==='reversePan'?reversePan:reverseZoom;input.addEventListener('change',()=>{endGesture();if(key==='reversePan')reversePan=input.checked;else reverseZoom=input.checked;saveChartPref(key,String(input.checked));if(window.chartTools?.mode()==='pan')el('chartHint').textContent=navigationHint()})}
const clampNav=(v,a,b)=>Math.max(a,Math.min(b,v));
let navTurbo=readChartPref('turboDefault','true')==='true';const navRate=(v,axis)=>window.ChartNavigation.rate(v,axis,navTurbo);
// QA57: discrete, optional touch-only joystick learning feedback. No continuous motor or timer.
const qa57JoySelect=el('joyHapticMode');
const qa65MasterOff=typeof location!=='undefined'&&((new URLSearchParams(location.hash.slice(1)).get('haptic')??new URLSearchParams(location.search).get('haptic'))==='off');
const qa67HapticsOff=()=>typeof window.mfHapticsEnabled==='function'?!window.mfHapticsEnabled():qa65MasterOff;
let qa57JoyMode=readChartPref('joyHapticMode','rumble');
if(!['off','contact','training','light','rumble'].includes(qa57JoyMode))qa57JoyMode='rumble';
if(qa57JoySelect){qa57JoySelect.value=qa57JoyMode;qa57JoySelect.addEventListener('change',()=>{qa61JoyStop(gesture);qa57JoyMode=qa57JoySelect.value;saveChartPref('joyHapticMode',qa57JoyMode)})}
const qa57JoyStats={contact:0,pan:0,zoom:0,diagonal:0,boost:0,accepted:0,rumbleUpdates:0,rumbleStops:0,rumbleLevel:0};
function qa57JoyPulse(kind,ms){
 if(qa67HapticsOff()||qa57JoyMode==='off'||document.hidden||typeof navigator.vibrate!=='function')return false;
 try{qa57JoyStats[kind]++;if(navigator.vibrate(ms))qa57JoyStats.accepted++;return true}catch{return false}
}
function qa57JoyContact(g,e){
 if(navigationMode!=='joystick'||e.pointerType!=='touch'||!e.isPrimary)return;
 window.mfJoystickContactAudio?.();
 if(qa67HapticsOff()||qa57JoyMode==='off')return;
 g.qa57Haptic={last:performance.now(),sector:'',boost:false};
 qa57JoyPulse('contact',qa57JoyMode==='rumble'?[55,25,85]:qa57JoyMode==='light'?20:70);
}
function qa57JoyMotion(g,vx,vy){
 const h=g.qa57Haptic;if(!h||!['training','light'].includes(qa57JoyMode)||navigationMode!=='joystick'||g.direct||g.overview)return;
 const now=performance.now();const light=qa57JoyMode==='light';if(now-h.last<(light?140:240))return;
 const ax=Math.abs(vx),ay=Math.abs(vy),max=Math.max(ax,ay);if(max<.015)return;
 // Classify actual effective pan/zoom rates (including the configured dead zone).
 // A pulse occurs only on a new motion sector or the upper speed band, never per candle/frame.
 const sector=Math.min(ax,ay)>=max*.30?'diagonal':ax>ay?'pan':'zoom';
 if(!h.boost&&max>=.55){h.boost=true;h.sector=sector;h.last=now;qa57JoyPulse('boost',light?28:[55,25,55]);return}
 if(max<.35)h.boost=false;
 if(sector!==h.sector){h.sector=sector;h.last=now;qa57JoyPulse(sector,light?(sector==='pan'?12:sector==='zoom'?18:22):(sector==='pan'?40:sector==='zoom'?55:[35,25,35]))}
}
// QA61: intensity illusion via duty cycle, not hardware amplitude. Reuse the existing joystick rAF.
// 360 ms bounded leases; 240 ms renewal aligned to two 120 ms cycles.
const qa61RumblePatterns=[[65,55,65,55,65,55],[90,30,90,30,90,30],[110,10,110,10,110,10],360];
function qa61JoyStop(g){
 const h=g?.qa57Haptic;if(!h?.rumbleLevel)return;
 h.rumbleLevel=0;qa57JoyStats.rumbleLevel=0;qa57JoyStats.rumbleStops++;
 try{navigator.vibrate(0)}catch{}
}
function qa61JoyRumble(g,vx,vy){
 const h=g?.qa57Haptic;
 if(!h||qa67HapticsOff()||qa57JoyMode!=='rumble'||navigationMode!=='joystick'||g.direct||g.overview||document.hidden||!(vx||vy)||typeof navigator.vibrate!=='function'){
  qa61JoyStop(g);return;
 }
 const N=window.ChartNavigation;
 const distance=Math.min(1,Math.hypot(N.joystickTravel(g.dx,'x',navTurbo),N.joystickTravel(g.dy,'y',navTurbo)));
 let level=distance<.25?1:distance<.5?2:distance<.75?3:4;const now=performance.now(),previous=h.rumbleLevel||0;
 // Schmitt band avoids rapid motor restarts near boundaries; skip tiny, fast reversals.
 if(previous&&level!==previous){
  const boundary=level>previous?previous*.25:(previous-1)*.25;
  if((level>previous&&distance<boundary+.025)||(level<previous&&distance>boundary-.025))level=previous;
 }
 if(previous&&level!==previous&&now-h.rumbleAt<48)return;
 // Refresh a bounded pattern only at a level transition or a 240ms lease renewal.
 if(h.rumbleLevel===level&&now-h.rumbleAt<240)return;
 h.rumbleLevel=level;h.rumbleAt=now;qa57JoyStats.rumbleLevel=level;
 qa57JoyPulse('rumbleUpdates',qa61RumblePatterns[level-1]);
}
window.mfJoystickHapticsReport=()=>({version:'QA79',radiusX:window.ChartNavigation.joystickRadius('x',navTurbo),radiusY:window.ChartNavigation.joystickRadius('y',navTurbo),speedCap:window.ChartNavigation.JOY_SPEED_CAP,mode:qa57JoyMode,masterOff:qa67HapticsOff(),hardwareAmplitude:false,leaseMs:240,patterns:qa61RumblePatterns,supported:typeof navigator.vibrate==='function',...qa57JoyStats});

const fingers=new Map();let pinch=null;
function hideFloatingJoy(){const j=el('floatingJoy');if(j)j.hidden=true}
function paintFloatingJoy(g){const j=el('floatingJoy');if(!j)return;if(!g||navigationMode!=='joystick'||g.direct||window.chartTools?.mode()!=='pan'){hideFloatingJoy();return}const N=window.ChartNavigation,rx=N.joystickRadius('x',navTurbo),ry=N.joystickRadius('y',navTurbo),dx=g.dx*90/rx,dy=g.dy*75/ry,m=Math.max(1,Math.hypot(dx/90,dy/75)),x=dx/m,y=dy/m; j.style.left=g.x+'px';j.style.top=g.y+'px';el('joyPuck').setAttribute('transform','translate('+x+' '+y+')');el('joyVector').setAttribute('x2',x);el('joyVector').setAttribute('y2',y);el('joyHalo').setAttribute('opacity',String(.1+.65*Math.max(Math.abs(navRate(g.dx,'x')),Math.abs(navRate(g.dy,'y')))/N.JOY_SPEED_CAP));j.hidden=false}
// Boundary feedback is purely visual; the data viewport stays within its legal range.
let elasticX=0,elasticFrame=0;
function elasticAllowed(){return !matchMedia('(prefers-reduced-motion: reduce)').matches&&!window.sonarChart?.playing&&!document.hidden;}
function elasticLayer(root,clipId,dx){if(!root)return;let layer=root.querySelector('[data-elastic-layer]');if(!layer&&dx){const nodes=Array.from(root.children).filter(n=>n.getAttribute('clip-path')==='url(#'+clipId+')');if(!nodes.length)return;const ns='http://www.w3.org/2000/svg',outer=document.createElementNS(ns,'g');layer=document.createElementNS(ns,'g');outer.setAttribute('clip-path','url(#'+clipId+')');layer.setAttribute('data-elastic-layer','');root.insertBefore(outer,nodes[0]);outer.append(layer);for(const n of nodes){n.removeAttribute('clip-path');layer.append(n)}}if(layer)layer.setAttribute('transform','translate('+dx+' 0)');}
function applyElastic(){const g=chartGeometry;if(!g)return;const dx=elasticAllowed()?elasticX:0;elasticLayer(el('chart'),'fluidPlotClip',dx);const volume=el('chartVolume');elasticLayer(volume,'fluidVolumeClip',dx*(volume?.clientWidth||g.W)/g.W);}
function setElastic(x){elasticX=elasticAllowed()&&Number.isFinite(x)?x:0;applyElastic()}
function cancelElastic(){cancelAnimationFrame(elasticFrame);elasticFrame=0;setElastic(0)}
function returnElastic(x){cancelElastic();if(!x||!elasticAllowed())return;const start=performance.now(),d=current;setElastic(x);function spring(t){if(current!==d||document.body.dataset.view!=='chartSection'||!elasticAllowed()){cancelElastic();return}const dx=window.ChartNavigation.elasticReturn(x,t-start);setElastic(dx);if(Math.abs(dx)>.1)elasticFrame=requestAnimationFrame(spring);else cancelElastic()}elasticFrame=requestAnimationFrame(spring)}
window.chartElastic={apply:applyElastic,cancel:cancelElastic};
let glideFrame=0;function stopGlide(){cancelAnimationFrame(glideFrame);glideFrame=0;cancelElastic()}function glide(v,joystick=false){if(matchMedia('(prefers-reduced-motion: reduce)').matches||Math.abs(v)<.05)return;const d=current,N=window.ChartNavigation,scale=viewCount/Math.max(1,(chartGeometry?.right||touch.clientWidth)-8);let last=performance.now(),elapsed=0;function step(t){if(current!==d||document.hidden||document.body.dataset.view!=='chartSection'||window.chartTools?.mode()!=='pan'||window.sonarChart?.playing){glideFrame=0;return}const timing=N.glideFrameTiming(t-last);last=t;if(timing.stop){glideFrame=0;draw(d);return}if(!timing.dt){glideFrame=requestAnimationFrame(step);return}const dt=timing.dt;elapsed+=dt;const raw=viewOffset+N.glideDistance(v,dt,joystick)*scale,o=N.fluidWindow(raw,viewCount,d.candles.length).offset;const excess=N.edgePull(raw,o,viewCount,chartGeometry.right-8);if(Math.abs(excess)>.01){viewOffset=o;glideFrame=0;draw(d);returnElastic(N.elasticPixels(excess+Math.sign(excess)*Math.abs(v)*45,chartGeometry.right-8));return}v=N.momentum(v,dt,joystick);if(elapsed>(joystick?N.JOY_MAX_MS:N.GLIDE_MAX_MS)||Math.abs(v)<.025||Math.abs(o-viewOffset)<1e-6){glideFrame=0;draw(d);return}viewOffset=o;draw(d,true);glideFrame=requestAnimationFrame(step)}glideFrame=requestAnimationFrame(step)}
function endGesture(){qa61JoyStop(gesture);stopGlide();hideFloatingJoy();const changed=!!(gesture?.changed||pinch?.changed);gesture=null;pinch=null;fingers.clear();cancelAnimationFrame(frame);if(changed&&current)draw(current)}
function tick(t){if(!gesture)return;const g=gesture,dt=Math.min(.15,Math.max(0,(t-(g.last||t))/1000));g.last=t;paintFloatingJoy(g);if(current&&(g.overview||window.chartTools?.mode()==='pan')){
const ax=Math.abs(g.dx),ay=Math.abs(g.dy);if(Math.max(ax,ay)>=4)g.engaged=true;const vx=(g.engaged?navRate(g.dx,'x'):0)*(reversePan?-1:1),vy=(g.engaged?navRate(g.dy,'y'):0)*(reverseZoom?1:-1),n=current.candles.length;
if(document.body.dataset.view==='chartSection')qa61JoyRumble(g,vx,vy);else qa61JoyStop(g);
if(!g.overview){g.joySampleAt=performance.now();g.joyVelocity=0;}if(vx||vy){const oldCenter=n-viewOffset-viewCount/2;manualView=true;g.moved=true;g.count=clampNav(g.count*Math.exp(-vy*dt*(navTurbo?9:2.5)),Math.min(8,n),n);const desired=g.center+vx*dt*(navTurbo?Math.max(g.count*8,n*2.5):g.count*1.8);g.center=clampNav(desired,g.count/2,n+g.count/2-1);const w=window.ChartNavigation.fluidWindow(n-g.center-g.count/2,g.count,n),{count,offset}=w;if(!g.overview){const N=window.ChartNavigation,plot=Math.max(1,(chartGeometry?.right||touch.clientWidth)-8),pull=N.edgePull(n-desired-g.count/2,offset,count,plot);g.edgePull=Math.abs(pull)>.01&&Math.abs(vx)>0?Math.max(-plot,Math.min(plot,(Math.sign(pull)===Math.sign(g.edgePull)?g.edgePull:0)+pull)):0;setElastic(N.elasticPixels(g.edgePull,plot));}if(!g.overview&&vx&&dt>0){g.joyVelocity=-(n-offset-count/2-oldCenter)*Math.max(1,(chartGeometry?.right||touch.clientWidth)-8)/count/(dt*1000);}if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;g.changed=true;draw(current,true);qa57JoyMotion(g,vx,vy)}}}else qa61JoyStop(g);
frame=requestAnimationFrame(tick)}
function beginSingle(e){const n=current.candles.length;let focus=null;
if(navigationMode==='joystick'&&chartGeometry){const chart=el('chart'),m=chart.getScreenCTM(),g=chartGeometry;if(m){const p=chart.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse());if(q.y>=g.top&&q.y<=g.bottom)focus=window.ChartNavigation.focusAt(g,(q.x-8)/Math.max(1,g.right-8),n);}}
if(focus){manualView=true;viewCount=focus.count;viewOffset=focus.offset;draw(current,true);}
const count=Math.min(n,viewCount);gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,last:0,count,center:n-viewOffset-count/2,moved:false,axis:null,changed:!!focus,focusIndex:focus?.index};cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
function pinchMetrics(){const [a,b]=[...fingers.values()];return {distance:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2}}
touch.addEventListener('pointerdown',e=>{if(!current||e.button!==0||window.chartTools?.mode()!=='pan'||fingers.size>=2)return;stopGlide();if(window.sonarChart?.playing){window.sonarChart.stop();draw(current,true)}fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(e.cancelable)e.preventDefault();try{touch.setPointerCapture(e.pointerId)}catch{}if(fingers.size===1){beginSingle(e);qa57JoyContact(gesture,e);if(navigationMode!=='joystick'){cancelAnimationFrame(frame);gesture.direct=true;gesture.offset=viewOffset;gesture.plot=Math.max(1,(chartGeometry?.right||touch.clientWidth)-8);gesture.sampleAt=performance.now();gesture.sampleOffset=viewOffset;gesture.sampleX=e.clientX}return}qa61JoyStop(gesture);gesture=null;cancelElastic();hideFloatingJoy();cancelAnimationFrame(frame);const p=pinchMetrics(),n=current.candles.length,count=Math.min(n,viewCount),rect=el('chart').getBoundingClientRect(),fraction=clampNav((p.x-rect.left-8)/Math.max(1,(chartGeometry?.right||rect.width)-8),0,1);pinch={distance:p.distance,x:p.x,count,anchor:n-viewOffset-count+count*fraction,fraction};manualView=true});
touch.addEventListener('pointermove',e=>{if(!fingers.has(e.pointerId))return;if(e.cancelable)e.preventDefault();fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&fingers.size===2&&current){const p=pinchMetrics(),n=current.candles.length,count=clampNav(pinch.count*pinch.distance/p.distance,Math.min(8,n),n),rect=el('chart').getBoundingClientRect(),plot=Math.max(1,(chartGeometry?.right||rect.width)-8),fraction=clampNav(pinch.fraction-(p.x-pinch.x)/plot,0,1),offset=window.ChartNavigation.fluidWindow(n-(pinch.anchor-count*fraction)-count,count,n).offset;if(count!==viewCount||offset!==viewOffset){viewCount=count;viewOffset=offset;pinch.changed=true;draw(current,true)}return}if(!gesture||gesture.id!==e.pointerId)return;gesture.dx=e.clientX-gesture.x;gesture.dy=e.clientY-gesture.y;if(Math.hypot(gesture.dx,gesture.dy)>(gesture.direct?8:4))gesture.moved=true;if(gesture.direct&&gesture.moved&&current){const n=current.candles.length,N=window.ChartNavigation,raw=gesture.offset+gesture.dx*gesture.count/gesture.plot,offset=N.fluidWindow(raw,gesture.count,n).offset;setElastic(N.elasticPixels(N.edgePull(raw,offset,gesture.count,gesture.plot),gesture.plot));manualView=true;const now=performance.now();if(gesture.sampleAt!==undefined&&now>gesture.sampleAt)gesture.velocity=window.ChartNavigation.sampleVelocity(gesture.velocity,e.clientX-gesture.sampleX,now-gesture.sampleAt);gesture.sampleAt=now;gesture.sampleOffset=offset;gesture.sampleX=e.clientX;if(offset!==viewOffset){viewOffset=offset;gesture.changed=true;draw(current,true)}}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])touch.addEventListener(event,e=>{if(!fingers.has(e.pointerId))return;if(pinch){endGesture();return}if(!gesture||gesture.id!==e.pointerId){fingers.delete(e.pointerId);return}if(event==='pointerup'&&!gesture.moved&&current&&chartGeometry){const chart=el('chart'),p=chart.createSVGPoint(),m=chart.getScreenCTM();if(m){p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse()),g=chartGeometry;if(q.x>=8&&q.x<=g.right&&q.y>=g.top&&q.y<=g.bottom){const i=gesture.focusIndex??Math.floor(g.origin+(q.x-8)/g.step),a=current.candles[i];if(i<g.end&&a)el('chartToolStatus').textContent=new Date(a[0]).toLocaleDateString()+' · O '+usd(a[1])+' · H '+usd(a[2])+' · L '+usd(a[3])+' · C '+usd(a[4]);}}}const joy=!gesture.direct,N=window.ChartNavigation,now=performance.now();if(event==='pointerup'&&!joy&&gesture.moved&&Number.isFinite(gesture.sampleX)&&now>gesture.sampleAt&&Math.abs(e.clientX-gesture.sampleX)>=1){gesture.velocity=N.sampleVelocity(gesture.velocity,e.clientX-gesture.sampleX,now-gesture.sampleAt);gesture.sampleAt=now;}const v=event==='pointerup'&&e.pointerType==='touch'&&gesture.moved?(joy?N.joystickRelease(gesture.joyVelocity,now-gesture.joySampleAt,gesture.dx,gesture.dy):N.releaseVelocity(gesture.velocity,now-gesture.sampleAt)):0;const edge=event==='pointerup'?elasticX:0;endGesture();if(edge)returnElastic(edge);else if(v)glide(v,joy)});
// Scope native gesture suppression to the joystick chart, not the rest of the page.
for(const type of ['touchstart','touchmove'])touch.addEventListener(type,e=>{if(navigationMode==='joystick'&&window.chartTools?.mode()==='pan'&&current&&e.cancelable)e.preventDefault()},{passive:false});
touch.addEventListener('contextmenu',e=>{if(navigationMode==='joystick'&&window.chartTools?.mode()==='pan')e.preventDefault()});
touch.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!touch.hasPointerCapture(e.pointerId))endGesture()});
window.addEventListener('blur',endGesture);window.addEventListener('pagehide',endGesture);document.addEventListener('visibilitychange',()=>{if(document.hidden)endGesture()});
let wheelTimer=0;touch.addEventListener('wheel',e=>{if(navigationMode==='joystick'||!current||window.chartTools?.mode()!=='pan')return;e.preventDefault();if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();const n=current.candles.length,rect=el('chart').getBoundingClientRect(),fraction=clampNav((e.clientX-rect.left-8)/Math.max(1,(chartGeometry?.right||rect.width)-8),0,1),count=clampNav(Math.round(viewCount*Math.exp(clampNav(e.deltaY*(e.deltaMode===1?16:1),-250,250)*.0025)),Math.min(8,n),n),anchor=n-viewOffset-viewCount+viewCount*fraction;viewOffset=window.ChartNavigation.offsetFor(n-anchor-count*(1-fraction),count,n);viewCount=count;manualView=true;draw(current,true);clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>{if(current)draw(current)},100)},{passive:false});
function jumpHistory(offset){if(!current)return;endGesture();if(window.sonarChart?.playing)window.sonarChart.stop();manualView=true;viewOffset=Math.max(0,Math.min(offset,Math.max(0,current.candles.length-viewCount)));draw(current)}el('oldest').onclick=()=>jumpHistory(current?current.candles.length-viewCount:0);el('latest').onclick=()=>jumpHistory(0);el('historyPosition').oninput=()=>jumpHistory(Number(el('historyPosition').max)-Number(el('historyPosition').value));el('timeframe').onchange=()=>{chartTf=el('timeframe').value;viewCount=60;viewOffset=0;manualView=true;loadChart(active)};el('resetChart').onclick=()=>{if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();window.microHistory?.cancelNavigation?.();manualView=false;setWindow(10)};
touch.tabIndex=0;touch.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0)touch.focus({preventScroll:true})},true);touch.setAttribute('aria-label','Chart navigation. Arrow keys pan and zoom; Home and End jump to history and latest.');document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||document.body.dataset.view!=='chartSection'||!current?.candles?.length||document.querySelector('dialog[open]'))return;const target=e.target;if(target?.closest?.('input,select,textarea,button,a,[contenteditable]:not([contenteditable="false"]),[role="slider"],#microHistoryMap'))return;if(window.chartTools?.mode()!=='pan'){if(touch.contains(target))window.chartTools?.handleKey(e);return;}if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();if(window.sonarChart?.playing)window.sonarChart.stop();endGesture();window.microHistory?.cancelNavigation?.();const w=window.ChartNavigation.keyWindow(e.key,viewOffset,viewCount,current.candles.length,e.shiftKey);if(!w)return;manualView=true;viewCount=w.count;viewOffset=w.offset;draw(current);});

let speechRun=0,mode='',paused=false,utterance=null,context=null,tuningOscillator=null;
let audioEnabled=false,muted=false;
const radio=createRadioPlayer(el('authentic'),{
  latency(sample){window.mfAudioTiming=sample;window.dispatchEvent(new Event("mf:audio-latency"));scheduleSelectedWarm();},
  status(message){
    el('playing').textContent=message==='Tuning…'?'Tuning '+active[0]+'…':message;
    window.prototypeUI?.syncRadio();
    window.mfRadioSync?.();
  },
  progress(media){
    const p=el('progress'),t=media.currentTime,d=media.duration;
    p.disabled=mode!=='recorded'||!Number.isFinite(d)||d<=0;
    if(p.disabled)return;
    p.value=t/d;
    const fmt=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0');
    el('elapsed').textContent=fmt(t)+' / '+fmt(d)+' · −'+fmt(Math.max(0,d-t));
  },
  ended(){finish(speechRun)},
  interrupted(){paused=true;el('pause').textContent='Resume';window.prototypeUI?.syncRadio()},
  failed(blocked){
    stopRadio();
    const retry=el('radioRetry');
    retry.textContent=blocked?'Tap to play '+active[0]:'Retry '+active[0]+' audio';
    el('playing').textContent=blocked?'Tap Play to enable audio':'Audio unavailable · Tap to retry';
    retry.hidden=false;
  }
});
let warmTimer=0,lastWarmTap=0;
const warmTried=new Map(),warmAttempts=new Map(),warmRetryAt=new Map();
const audioCache=createBriefingCache({
  limit:5*1024*1024,
  pinned:url=>radio.references(url),
  onChange(result){if(result.retryable&&warmTried.get(result.path)===result.revision&&(warmAttempts.get(result.path)||0)<2){warmTried.delete(result.path);warmRetryAt.set(result.path,Date.now()+1200);}window.mfAudioCache=audioCache.stats();window.dispatchEvent(new Event("mf:audio-latency"));scheduleSelectedWarm();}
});
function scheduleSelectedWarm(delay=120){
  if(warmTimer)return;
  if(document.hidden||navigator.connection?.saveData||/^(slow-)?2g$/.test(navigator.connection?.effectiveType||""))return;
  if(!window.mfStartup?.marks["radar-usable-paint"]&&document.body.dataset.view==="radarCard")return;
  warmTimer=setTimeout(()=>{
    warmTimer=0;
    const run=()=>{
      if(document.hidden||el('source').value!=='recorded')return;
      if(radio.waiting()||Date.now()-lastWarmTap<350){scheduleSelectedWarm(350);return}
      if(audioCache.stats().busy)return;
      audioCache.reap();
      const selected=recordings[active[0]],path='/'+selected.file;
      const cached=audioCache.get(path,selected.timestamp);
      if(cached&&!mode&&Date.now()>=(window.mfRadarPriorityUntil||0))radio.prepare(path,cached);
      const order=[active[0],...assets.map(a=>a[0]).filter(s=>s!==active[0])];
      let nextRetry=Infinity;
      for(const symbol of order){
        const rec=recordings[symbol],url='/'+rec.file,revision=rec.timestamp;
        if(!revision||audioCache.get(url,revision)||warmTried.get(url)===revision)continue;
        const retryAt=warmRetryAt.get(url)||0;
        if(retryAt>Date.now()){nextRetry=Math.min(nextRetry,retryAt);continue;}
        warmRetryAt.delete(url);
        warmTried.set(url,revision);warmAttempts.set(url,(warmAttempts.get(url)||0)+1);
        void audioCache.warm(url,revision);
        return;
      }
      if(Number.isFinite(nextRetry))scheduleSelectedWarm(Math.max(120,nextRetry-Date.now()));
    };
    run(); // Only low-priority encoded fetch; no audio decoding on this path.
  },delay);
}
window.addEventListener("message",e=>{
  if(e.origin===location.origin&&e.source===el("radarFrame").contentWindow&&e.data?.type==="mf:usable-paint")scheduleSelectedWarm();
});
document.addEventListener("visibilitychange",()=>{if(document.hidden)audioCache.cancel();else {void loadManifest();scheduleSelectedWarm()}});
window.addEventListener("pagehide",()=>audioCache.cancel());
el('radioRetry').onclick=()=>listenRadio();
function clearFocus(){el('chart').classList.remove('range-focus','history-focus');for(const id of ['price','change','cap','volume'])el(id).classList.remove('metric-focus');for(const p of el('dialogue').children)p.classList.remove('active')}
function stopRadio(immediate=false){
  speechRun++;
  const voice=mode==='device';
  mode='';paused=false;playingEditorial=null;syncRadioEditorial();
  radio.stop(!immediate);
  if(tuningOscillator){try{tuningOscillator.stop()}catch{}tuningOscillator=null}
  if(voice&&'speechSynthesis' in window){window.speechSynthesis.cancel();window.speechSynthesis.resume()}
  clearFocus();
  el('radioRetry').hidden=true;
  el('progress').value=0;el('progress').disabled=true;
  el('elapsed').textContent='Ready';el('playing').textContent='Ready';
  el('pause').textContent='Pause';
  window.prototypeUI?.syncRadio();
  scheduleSelectedWarm();
}
function tone(){if(muted||!el('tones').checked)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;context=context||new C();context.resume().catch(()=>{});const o=context.createOscillator(),g=context.createGain();o.frequency.value=440+assets.indexOf(active)*35;g.gain.setValueAtTime(.035,context.currentTime);g.gain.exponentialRampToValueAtTime(.001,context.currentTime+.18);o.connect(g);g.connect(context.destination);tuningOscillator=o;o.onended=()=>{if(tuningOscillator===o)tuningOscillator=null;try{o.disconnect();g.disconnect()}catch{}};o.start();o.stop(context.currentTime+.2)}catch{}}
function queue(){if(el('order').value==='sequence')return assets;if(discoveryRows.length){const ranked=discoveryRows.map(r=>r.a);return [...ranked,...assets.filter(a=>!ranked.includes(a))]}const sol=markets.get('solana')?.change;if(!Number.isFinite(sol))return assets;return [...assets].sort((a,b)=>(Number.isFinite(markets.get(b[1])?.change)?Math.abs(markets.get(b[1]).change-sol):-1)-(Number.isFinite(markets.get(a[1])?.change)?Math.abs(markets.get(a[1]).change-sol):-1))}
function finish(run){if(run!==speechRun)return;mode='';playingEditorial=null;syncRadioEditorial();window.prototypeUI?.syncRadio();clearFocus();el('progress').disabled=true;el('progress').value=1;el('playing').textContent='Briefing complete';if(el('continuous').checked){const q=queue(),a=q[(q.indexOf(active)+1)%q.length];tune(a,true)}}
function focusLine(line,i){if(!manualView&&/30-day|historical dataset/i.test(line)&&windowDays!==30)setWindow(30);else if(!manualView&&/recent range|prior range|seven-day/i.test(line)&&windowDays!==10)setWindow(10);clearFocus();const p=el('dialogue').children[i];if(p)p.classList.add('active');if(/range|price extremes|liquidity walls/i.test(line))el('chart').classList.add('range-focus');else if(/candle|close-to-close|historical|seven-day/i.test(line))el('chart').classList.add('history-focus');if(/market capitalization|market cap/i.test(line))el('cap').classList.add('metric-focus');if(/volume|turnover/i.test(line))el('volume').classList.add('metric-focus');if(/24-hour|percentage points/i.test(line))el('change').classList.add('metric-focus')}
function listenRadio(prepared=false){
  window.mfSilenceButtonClick?.();
  void loadManifest();
  window.chartScrubUI?.stop();
  if(window.sonarChart?.playing)window.sonarChart.stop();
  el('startOverlay').hidden=true;
  audioEnabled=true;
  if(prepared!==true)stopRadio();
  const run=speechRun;
  if(el('source').value==='recorded'){
    mode='recorded';
    const rec=recordings[active[0]],path='/'+rec.file,cached=audioCache.get(path,rec.timestamp);
    playingEditorial={symbol:active[0],recording:rec};syncRadioEditorial();
    lastWarmTap=Date.now();
    if(!cached)audioCache.cancel();
    radio.start(path,cached);
    scheduleSelectedWarm();
    return;
  }
  tone();
if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){el('playing').textContent='Device speech unavailable';return}if(!current||!markets.has(active[1])){el('playing').textContent='Wait for market and chart data';return}mode='device';window.prototypeUI?.syncRadio();const lines=Array.from(el('dialogue').children).map(p=>p.lastChild.textContent),voices=window.speechSynthesis.getVoices().filter(v=>v.lang.startsWith('en'));function next(i){if(run!==speechRun)return;if(i>=lines.length){finish(run);return}const u=new SpeechSynthesisUtterance(lines[i].replace(/\bpyth\b/gi,'pith'));utterance=u;u.lang='en-US';u.rate=i%2?.92:1.04;u.pitch=i%2?.8:1.15;if(voices.length)u.voice=voices[i%2%voices.length];el('playing').textContent=(i%2?'Dusty':'Slushy')+' · '+lines[i];el('progress').value=i/lines.length;el('elapsed').textContent='Segment '+(i+1)+' of '+lines.length;focusLine(lines[i],i);u.onend=()=>next(i+1);u.onerror=()=>{if(run===speechRun){stopRadio();el('playing').textContent='Device speech interrupted. Tap Play to retry.'}};window.speechSynthesis.speak(u);if(muted)window.speechSynthesis.pause()}next(0)}
el('progress').oninput=()=>{if(mode==='recorded')radio.seek(Number(el('progress').value))};
el('source').onchange=()=>{stopRadio();el('recorded').hidden=el('source').value!=='recorded';renderRadio();if(el('source').value==='device'&&chartDeferred)void loadChart(active)};
el('listen').onclick=()=>listenRadio();
el('stop').onclick=()=>stopRadio();
el('pause').onclick=()=>{
  if(!mode)return;
  paused=!paused;
  if(!paused)window.mfSilenceButtonClick?.();
  if(mode==='recorded'){
    if(paused)radio.pause();else radio.resume();
  }else if(paused)window.speechSynthesis.pause();else if(!muted)window.speechSynthesis.resume();
  el('pause').textContent=paused?'Resume':'Pause';
  window.prototypeUI?.syncRadio();
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&mode==='recorded'&&!paused)radio.wake()});
window.addEventListener('pagehide',()=>stopRadio(true));
el('dockPause').onclick=()=>el('pause').click();el('dockStop').onclick=()=>{audioEnabled=false;el('autoTune').checked=false;stopRadio()};new MutationObserver(()=>{el('dockPause').textContent=el('pause').textContent}).observe(el('pause'),{childList:true,characterData:true,subtree:true});
function volatilityRadar(c,interval=14400000){const returns=c.slice(1).map((v,i)=>v[0]-c[i][0]===interval&&v[4]>0&&c[i][4]>0?Math.log(v[4]/c[i][4]):NaN);const sd=w=>{if(w.length!==6||!w.every(Number.isFinite))return null;const m=w.reduce((a,b)=>a+b,0)/6;return 100*Math.sqrt(w.reduce((a,b)=>a+(b-m)**2,0)/5)};const latest=sd(returns.slice(-6));const hist=[];for(let end=returns.length-6;end>=6;end-=6){const v=sd(returns.slice(end-6,end));if(v!==null)hist.push(v)}if(latest===null)return null;if(hist.length<14)return {latest,mean:null,z:null,n:hist.length,t:c[c.length-1][0]};const mean=hist.reduce((a,b)=>a+b,0)/hist.length;const sigma=Math.sqrt(hist.reduce((a,b)=>a+(b-mean)**2,0)/(hist.length-1));return {latest,mean,z:sigma>0?(latest-mean)/sigma:null,n:hist.length,t:c[c.length-1][0]}}
function volatilityLabel(v){return v.z===null?'Ranges too even to standardize':v.z>=2?'Unusually turbulent':v.z<=-2?'Unusually quiet':v.z>=1?'More turbulent than usual':v.z<=-1?'Quieter than usual':'Near typical volatility'}
let volatilityRows=[];
function renderVolatility(rows){volatilityRows=rows;const root=el('volatilityResults');root.replaceChildren();for(const {a,v} of [...rows].sort((a,b)=>Math.abs(b.v.z??0)-Math.abs(a.v.z??0))){const color=v.z===null?'#a0afbf':v.z>=1?'#ff36c7':v.z<=-1?'#00e5ff':'#9945ff';root.append(compactRadarRow(a,v.latest.toFixed(2)+'%',v.z,3,color,volatilityLabel(v)+' · '+(v.z===null?'baseline unavailable':signed(v.z)+'σ')+' · range '+v.latest.toFixed(2)+'% on '+v.day+' · typical '+v.mean.toFixed(2)+'% over '+v.n+' days'))}if(!rows.length)root.textContent='Insufficient historical data'}
let discoveryRows=[];
function renderRadarResults(results){discoveryRows=results;const root=el('radar');root.replaceChildren();for(const s of results){const b=document.createElement('button');b.className='radarRow';b.dataset.asset=s.a[0];const token=document.createElement('span');token.className='radarToken';const url=logoFor(s.a[1]);if(typeof url==='string'&&url.startsWith('https://')){const img=document.createElement('img');img.src=url;img.alt='';img.onerror=()=>img.remove();token.append(img)}const name=document.createElement('span'),symbol=document.createElement('strong'),full=document.createElement('small');symbol.textContent=s.a[0];full.textContent=s.a[2];name.append(symbol,full);token.append(name);const score=document.createElement('span');score.className='radarScore';score.textContent=signed(s.z)+'σ';score.style.color=s.z>=0?'#00e5ff':'#ff36c7';const bar=document.createElement('span');bar.className='diffbar';const fill=document.createElement('i');fill.style.width=Math.min(100,Math.abs(s.z)/3*100)+'%';fill.style.left='0';fill.style.background=score.style.color;bar.append(fill);b.append(token,score,bar);b.title='Return difference vs SOL '+signed(s.latest)+' pp; typical '+signed(s.mean)+' pp; '+s.n+' observations';b.setAttribute('aria-pressed',String(active===s.a));b.onclick=()=>selectAsset(s.a);root.append(b)}drawDiscoveryPlot()}
function drawDiscoveryPlot(){const host=el('radarPlot');host.replaceChildren();if(!discoveryRows.length){host.textContent='No radar readings yet. Press Scan.';return}const root=document.createElementNS('http://www.w3.org/2000/svg','svg');root.setAttribute('viewBox','0 0 340 270');root.setAttribute('width','100%');root.setAttribute('height','270');root.setAttribute('role','img');root.setAttribute('aria-label','Absolute deviation from typical behavior; magenta below, cyan above');host.append(root);const add=(tag,attrs,t)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(t)n.textContent=t;root.append(n);return n};const cx=170,cy=125;for(let i=1;i<=3;i++){add('circle',{cx,cy,r:i*30,fill:'none',stroke:'#526581'});add('text',{x:cx+4,y:cy-i*30+10,fill:'#a0afbf','font-size':10},i+'σ')}add('line',{x1:cx,y1:25,x2:cx,y2:225,stroke:'#526581'});add('circle',{cx,cy,r:4,fill:'#fff'});const groups=[discoveryRows.filter(s=>s.z<0),discoveryRows.filter(s=>s.z>=0)];groups.forEach((rows,g)=>rows.forEach((s,i)=>{const angle=(g===0?Math.PI/2:-Math.PI/2)+(i+1)*Math.PI/(rows.length+1),r=Math.min(3,Math.abs(s.z))*30,x=cx+Math.cos(angle)*r,y=cy+Math.sin(angle)*r,color=g===0?'#ff36c7':'#00e5ff';add('line',{x1:cx,y1:cy,x2:x,y2:y,stroke:color,opacity:.35});const dot=add('circle',{cx:x,cy:y,r:6,fill:color});const title=document.createElementNS('http://www.w3.org/2000/svg','title');title.textContent=s.a[0]+' '+signed(s.z)+'σ';dot.append(title);add('text',{x:cx+Math.cos(angle)*105,y:cy+Math.sin(angle)*105+4,'text-anchor':'middle',fill:color,'font-size':11},s.a[0])}));add('text',{x:10,y:258,fill:'#ff36c7','font-size':11},'Below typical');add('text',{x:330,y:258,'text-anchor':'end',fill:'#00e5ff','font-size':11},'Above typical')}
let radarData=null,standout=null;
// The radar picks the token furthest from its usual pattern against SOL and points the radio at it.
// Before anyone presses Play, the radio is tuned to it silently; audio only starts from a click.
let standoutScan=0;
function showStandout(rows,result,selectionRevision){
  const top=rows[0],box=el('standout');standout=top?.a??null;if(!top){box.hidden=true;return}
  const label=el('standoutText');
  if(result.mode==='combined'){
    label.textContent=(top.score>=0.25?"Today's standout: ":"Quiet day · highest combined: ")+top.a[0]+' · '+Math.abs(top.z).toFixed(2)+'σ price · '+top.multiple.toFixed(2)+'× usual volume';
    label.title='Equal weighting: closed-day absolute price anomaly vs SOL (close '+top.last+'), and current 24h turnover relative to the higher of its 7D and 30D average. Turnover '+top.turnover.toFixed(2)+'%, baseline '+top.base.toFixed(2)+'%. Combined score '+(100*top.score).toFixed(1)+'/100. Market snapshot '+result.marketAsOf+'; history through '+result.sampleThrough+'.';
  }else{
    label.textContent='Price-only standout: '+top.a[0]+' · '+Math.abs(top.z).toFixed(2)+'σ · volume ranking unavailable';
    label.title='Combined ranking unavailable: '+result.reason+'. Price-only fallback; closed-day data '+top.last+'.';
  }
  el('standoutPlay').textContent='Play the '+top.a[0]+' briefing';box.hidden=false;
  if(selectionRevision===standoutSelectionRevision&&!audioEnabled&&active===assets[0]&&top.a!==active)tune(top.a)
}
async function combinedStandout(rows,ticket,selectionRevision){
  // Do not block rendering or timeframe controls on turnover history.
  const box=el('standout');box.hidden=true;standout=null;
  const settle=(p)=>Promise.resolve().then(p).catch(()=>null);
  const [market,history]=await Promise.all([
    settle(()=>window.mfMarketSnapshot()),
    settle(async()=>{const r=await window.mfStandoutHistoryResponse();return r.ok?await r.json():null})
  ]);
  if(ticket!==standoutScan)return;
  const result=window.mfStandoutScore?.rank(rows,market,history)||{mode:'price-only',reason:'scoring module unavailable',rows};
  showStandout(result.rows,result,selectionRevision);
}

function renderOnchain(){const root=el('onchainResults');root.replaceChildren();if(!radarData)return;const rows=[radarData.baseline,...radarData.tokens].filter(t=>t.onchain).map(t=>({t,a:assets.find(x=>x[1]===t.id)})).filter(x=>x.a).sort((x,y)=>(y.t.onchain.volume24hUsd??0)-(x.t.onchain.volume24hUsd??0));for(const {t,a} of rows){const o=t.onchain,share=o.buyShare24h,b=document.createElement('button');b.className='radarRow';const score=document.createElement('span');score.className='radarScore';score.textContent=Number.isFinite(share)?Math.round(share*100)+'%':'n/a';score.style.color=!Number.isFinite(share)?'#a0afbf':share>=.5?'#00e5ff':'#ff36c7';const bar=document.createElement('span');bar.className='diffbar splitbar';if(Number.isFinite(share)){const buy=document.createElement('i');buy.style.width=share*100+'%';buy.style.left='0';buy.style.background='#00e5ff';const sell=document.createElement('i');sell.style.width=(1-share)*100+'%';sell.style.left=share*100+'%';sell.style.background='#ff36c7';bar.append(buy,sell)}const detail=(Number.isFinite(share)?Math.round(share*100)+'% of '+(o.buys24h+o.sells24h).toLocaleString('en-US')+' trades were buys ('+o.buys24h.toLocaleString('en-US')+' buys, '+o.sells24h.toLocaleString('en-US')+' sells) in the top '+o.pools+' pools':'Trade counts skipped for SOL')+(Number.isFinite(o.liquidityUsd)?' · liquidity '+compact(o.liquidityUsd):'')+' · 24h DEX volume '+compact(o.volume24hUsd);const meta=document.createElement('small');meta.className='onchainMeta';meta.textContent=Number.isFinite(o.liquidityUsd)?compact(o.liquidityUsd)+' liquidity · '+compact(o.volume24hUsd)+' volume':compact(o.volume24hUsd)+' 24h volume';const right=document.createElement('span');right.className='onchainCell';right.append(bar,meta);b.append(radarToken(a),score,right);b.title=detail;b.setAttribute('aria-label',a[2]+' '+detail);b.onclick=()=>selectAsset(a);root.append(b)}if(!rows.length)root.textContent='Onchain data unavailable'}
async function loadRadar(){const r=await fetch('/api/radar');const d=await r.json();if(!r.ok||!Array.isArray(d.tokens))throw Error(d.error||'Unavailable');radarToken.byId=new Map([d.baseline,...d.tokens].map(t=>[t.id,t]));return d}
el('scan').onclick=async()=>{const standoutTicket=++standoutScan,selectionRevision=standoutSelectionRevision;el('standout').hidden=true;standout=null;el('scan').disabled=true;el('radar').replaceChildren();el('volatilityResults').replaceChildren();el('onchainResults').replaceChildren();el('scanStatus').textContent='Scanning the Solana ecosystem…';el('openRadar').textContent='Scanning…';let results=[];try{const d=await loadRadar();radarData=d;const find=t=>assets.find(x=>x[1]===t.id);const missing=d.tokens.filter(t=>!t.unusual||!find(t)).map(t=>t.symbol);results=d.tokens.filter(t=>t.unusual&&find(t)).map(t=>({a:find(t),z:t.unusual.sigma,latest:t.unusual.latestRelativePts,mean:t.unusual.meanPts,n:t.unusual.samples,last:t.unusual.day}));results.sort((a,b)=>Math.abs(b.z)-Math.abs(a.z));renderRadarResults(results);void combinedStandout(results,standoutTicket,selectionRevision);renderVolatility([d.baseline,...d.tokens].filter(t=>t.volatility&&find(t)).map(t=>({a:find(t),v:{latest:t.volatility.dayRangePct,mean:t.volatility.typicalRangePct,z:t.volatility.rangeSigma,n:t.volatility.samples,day:t.volatility.day}})));renderDiscovery();renderOnchain();el('scanStatus').textContent=results.length+' of '+d.tokens.length+' tokens scored'+(missing.length?' · unavailable: '+missing.join(', '):'')+' · daily candles through '+d.asOfDay+' UTC · '+d.attribution+'. Scores are descriptive, not probabilities.'}catch{el('scanStatus').textContent='Radar data unavailable. Try Scan again in a minute.';el('standout').hidden=true;drawDiscoveryPlot()}finally{el('scan').disabled=false;el('openRadar').textContent='Radar · '+results.length+' results'}};
for(const b of document.querySelectorAll('.categoryTabs button'))b.onclick=()=>{for(const x of document.querySelectorAll('.categoryTabs button')){const on=x===b;x.setAttribute('aria-pressed',String(on));el(x.dataset.category+'Panel').hidden=!on}document.querySelector('.radarScroll').scrollTop=0};el('dockMute').onclick=()=>{muted=!muted;radio.setMuted(muted);if(muted&&tuningOscillator){try{tuningOscillator.stop()}catch{}tuningOscillator=null}el('dockMute').setAttribute('aria-label',muted?'Unmute radio':'Mute radio');window.prototypeUI?.syncRadio();el('dockMute').setAttribute('aria-pressed',String(muted));if(mode==='device'&&'speechSynthesis' in window){if(muted)window.speechSynthesis.pause();else if(!paused)window.speechSynthesis.resume()}};
for(const a of assets){const o=document.createElement('option');o.value=a[1];o.textContent=a[0]+' / USD';el('assetSelect').append(o);const station=document.createElement('option');station.value=a[1];station.textContent=a[0]+' · '+a[2];el('radioAssetSelect').append(station)}el('radioAssetSelect').value=active[1];el('radioAssetSelect').onchange=()=>{const a=assets.find(a=>a[1]===el('radioAssetSelect').value);if(a&&a!==active){tune(a,el('autoTune').checked||!!mode&&!paused);window.prototypeUI?.syncAsset();}};
function selectAsset(a){
  if(!a)return;
  standoutSelectionRevision++;
  const play=el('autoTune').checked;
  if(a!==active){tune(a,play);return}
  if(!play)return;
  if(paused)el('pause').click();
  else if(!mode)listenRadio();
  else if(mode==='recorded')radio.wake();
}
el('assetSelect').onchange=()=>selectAsset(assets.find(a=>a[1]===el('assetSelect').value));
el('standoutPlay').onclick=()=>{if(standout)standout===active?listenRadio():tune(standout,true)};
el('openRadar').onclick=()=>{el('radarCard').scrollIntoView({behavior:'smooth'});if(!el('scan').disabled)el('scan').click()};el('startScan').onclick=()=>{el('startOverlay').hidden=true;listenRadio();if(!el('scan').disabled)el('scan').click()};
// The manifest enriches the transcript only. Never change the selected
// station, start playback, or undo a pause when it arrives.
let manifestTask,manifestChecked=0;function loadManifest(){if(manifestTask)return manifestTask;if(Date.now()-manifestChecked<3600000)return Promise.resolve();return manifestTask=(async()=>{
  try{
    const r=await fetch('/briefings/manifest.json',{cache:'no-cache'});
    if(!r.ok)return;
    const m=await r.json();
    for(const [symbol] of assets){
      const x=m?.[symbol];
      if(x?.file!==symbol.toLowerCase()+'.mp3'||!Array.isArray(x.dialogue)||!x.dialogue.length||
         !x.dialogue.every(d=>typeof d?.text==='string')||!Number.isFinite(Date.parse(x.timestamp)))continue;
      if(recordings[symbol].timestamp!==x.timestamp){audioCache.invalidate('/briefings/'+x.file,x.timestamp);warmTried.delete('/briefings/'+x.file);warmAttempts.delete('/briefings/'+x.file);warmRetryAt.delete('/briefings/'+x.file);}
      recordings[symbol]={file:'briefings/'+x.file,timestamp:x.timestamp,
        editorialMode:typeof x.editorial?.mode==='string'?x.editorial.mode:null,
        speakers:x.dialogue.map(d=>d.voice_id==='w0wrCFJVxWAQEgNWVMsD'?'Dusty':'Slushy'),
        lines:x.dialogue.map(d=>d.text.replace(/^\[.*?\]\s*/,''))};
    }
    manifestChecked=Date.now();
    if(el('source').value==='recorded'){renderRadio();scheduleSelectedWarm();}
  }catch{/* Recordings remain playable without text metadata. */}
})().finally(()=>{manifestTask=null})}
function applyMarket(d,saved=false){
  markets=new Map(d.markets.map(m=>[m.id,m]));
  if(discoveryRows.length)renderRadarResults(discoveryRows);if(volatilityRows.length)renderVolatility(volatilityRows);stats();
  el('marketStatus').textContent=(saved?'Saved · ':'')+markets.size+' of 10 assets · Retrieved '+new Date(d.retrievedAt).toLocaleString()+(d.missing?.length?' · Missing: '+d.missing.join(', '):'');
}
(async()=>{const saved=window.mfSavedMarket();if(saved){applyMarket(saved,true);el('marketStatus').textContent+=' · Refreshing…';}
try{const d=await window.mfMarketSnapshot();if(saved&&(!d.retrievedAt||Date.parse(d.retrievedAt)<Date.parse(saved.retrievedAt)||d.missing?.length||d.markets.length<10))throw Error('Incomplete or older refresh');applyMarket(d,Date.now()-Date.parse(d.retrievedAt)>=120000)}
catch(e){el('marketStatus').textContent=saved?'Saved · refresh unavailable · Retrieved '+new Date(saved.retrievedAt).toLocaleString():'Market data unavailable: '+e.message}})();

;

(()=>{
// SOL Compression Sonar V14 on the token chart. Math, sound and audio recovery come from sonar-v14.js.
const S=window.SonarV14,toggle=el('sonarToggle'),play=el('sonarPlay'),reading=el('sonarReading'),panel=el('sonarPanel'),restore=el('sonarRestore');
let enabled=false,playing=false,timer,run=0,replayEnd=null;
const player=S.createPlayer({canvas:el('sonarWave'),title:el('sonarTitle'),timings:el('sonarTimings'),mute:el('sonarMute'),persistence:el('sonarPersistence'),isPlaying:()=>playing,onSoundControl:show=>{restore.hidden=!show}});
function stop(){run++;clearTimeout(timer);playing=false;replayEnd=null;player.stop();play.textContent='Listen replay';window.microHistory?.render?.()}
let cachedCandles=null,cachedBars=null;
function sonarBars(all){if(cachedCandles!==all){cachedCandles=all;cachedBars=S.calculate(all)}return cachedBars}
function paintSonar(all,end,count,step,y,emit,left=8){const bars=sonarBars(all),v=bars.slice(Math.max(0,end-count),end),x=i=>left+step*(i+.5);for(let i=0;i<v.length;i++){const b=v[i];if(b.compressed){const start=i;while(i+1<v.length&&v[i+1].compressed)i++;const group=v.slice(start,i+1),top=group.map((b,j)=>x(start+j)+','+y(b.top)),bottom=group.map((b,j)=>x(start+j)+','+y(b.bottom)).reverse();const a=x(start)-step*.45,r=x(i)+step*.45,c=S.compressionColor(v[i].pulseBars);emit('polygon',{points:[a+','+y((group[0].top+group[0].bottom)/2),...top,r+','+y((v[i].top+v[i].bottom)/2),...bottom].join(' '),fill:c,'fill-opacity':.20,stroke:c,'stroke-width':1.5})}else if(b.frozen){const n=v[i+1];emit('line',{x1:x(i),x2:n&&!n.compressed?x(i+1):x(i)+step*.45,y1:y(b.frozen.price),y2:y(n&&!n.compressed&&n.frozen?n.frozen.price:b.frozen.price),stroke:S.trackingColor(b),'stroke-width':2})}}return bars}
function clear(message){stop();player.reset();cachedCandles=null;cachedBars=null;reading.textContent=message;el('sonarTitle').textContent='Sonar';el('sonarTimings').replaceChildren();el('sonarWave').setAttribute('aria-label',message);play.disabled=true;restore.hidden=true;}
window.sonarChart={stop,clear,get enabled(){return enabled},get playing(){return playing},get replayEnd(){return replayEnd},paint:paintSonar,overlay(all,end,count,step,y,left=8){const bars=paintSonar(all,end,count,step,y,svg,left),b=bars[end-1];if(!b)return;reading.textContent=(b.compressed?'Compression':b.frozen?'Released · '+Math.round(S.delay(b)*1000)+' ms echo':'Outside compression')+' · '+(b.pulseBars||b.outsideBars)+' candles · '+new Date(b.date).toLocaleString();if(!playing)player.render(b,false,bars[end-2]??null);play.disabled=false}};
toggle.onclick=()=>{stop();enabled=!enabled;toggle.setAttribute('aria-pressed',String(enabled));toggle.checked=enabled;panel.hidden=!enabled;window.dispatchEvent(new Event('sonarvisibilitychange'));play.disabled=!enabled||!current;if(!enabled)player.reset();if(current)draw(current);if(enabled&&window.matchMedia('(max-width:900px), (orientation:landscape) and (max-height:650px)').matches)window.chartTools?.setIndicators(false)};
play.onclick=async()=>{if(playing){stop();if(current)draw(current);return}if(!enabled||!current||el('chartSection').hidden)return;window.chartElastic?.cancel();stopRadio();playing=true;play.textContent='Stop replay';const token=++run;
// enableSound(true) creates and resumes the AudioContext synchronously inside this click, as Safari requires.
await player.enableSound(true);if(token!==run)return;if(!current?.candles?.length){stop();return}player.updateSoundControl();
const d=current,asset=active,tf=chartTf,bars=sonarBars(d.candles);let i=Math.max(14,bars.length-60);
function tick(){if(token!==run)return;if(!enabled||el('chartSection').hidden||active!==asset||chartTf!==tf||current!==d||i>=bars.length){stop();return}replayEnd=i+1;player.beforeCandle();draw(d);player.render(bars[i],true,bars[i-1]);i++;timer=setTimeout(tick,S.candleInterval)}
tick()};
restore.onclick=()=>{void player.enableSound(true)};
el('assetSelect').addEventListener('change',stop);
})();

;

// Chart tools are independent of radio playback and reuse the existing SVG coordinates.
(()=>{
  const chart=el('chart'),surface=el('chartTouch'),status=el('chartToolStatus');
  const crosshairButton=el('chartCrosshair'),trendButton=el('chartTrendline'),measureButton=el('chartMeasure');
  const indicatorButton=el('chartIndicators'),panel=el('chartToolsPanel');
  const linesByMarket=new Map();
  let tool='pan',cursor=null,anchor=null,pointer=null,measurement=null,stroke=null;
  const key=()=>active[1]+':'+chartTf;
  const lines=()=>linesByMarket.get(key())||[];
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function hint(){
    status.textContent=tool==='crosshair'?'Move or tap on the chart to inspect a candle. Arrow keys move the crosshair.':(tool==='trend'||tool==='measure')?(anchor?'Select the second point. Escape cancels.':tool==='measure'?'Select two points to measure price change and time. Escape cancels.':'Touch and drag to draw a trend line, or tap two points. Escape cancels.'):'Tap candle to inspect · Hold either chart to navigate.';
    el('chartHint').textContent=tool==='pan'?navigationHint():'Select the active tool again to return to chart navigation.';
  }
  function setTool(next){
    endGesture();
    if(pointer!==null&&surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer);
    pointer=null;stroke=null;tool=next;cursor=null;anchor=null;if(tool!=='pan')manualView=true;if(tool==='measure')measurement=null;
    crosshairButton.setAttribute('aria-pressed',String(tool==='pan'&&navigationMode==='joystick'));el('chartPinch').setAttribute('aria-pressed',String(tool==='pan'&&['touch','desktop'].includes(navigationMode)));el('chartTilt').setAttribute('aria-pressed',String(tool==='pan'&&navigationMode==='tilt'));
    trendButton.setAttribute('aria-pressed',String(tool==='trend'));
    measureButton.setAttribute('aria-pressed',String(tool==='measure'));
    surface.dataset.tool=tool;
    surface.setAttribute('aria-label',tool==='pan'?'Chart navigation. Arrow keys pan and zoom.':tool==='crosshair'?'Candle crosshair. Arrow keys move, Escape returns to navigation.':(tool==='measure'?'Measure price and time.':'Trend line drawing.')+' Arrow keys move, Enter sets a point, Escape cancels.');
    hint();render();
  }
  function indicators(open,restoreFocus=false,moveFocus=true){
    panel.hidden=!open;indicatorButton.setAttribute('aria-expanded',String(open));
    document.querySelector('.chartWorkspace').classList.toggle('indicators-open',open);
    if(open&&moveFocus){el('startOverlay').hidden=true;el('closeChartIndicators').focus()}
    else if(!open&&restoreFocus)indicatorButton.focus();
    if(current)draw(current);
  }
  crosshairButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool('pan')};
  trendButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool(tool==='trend'?'pan':'trend')};
  measureButton.onclick=()=>{el('startOverlay').hidden=true;indicators(false);setTool(tool==='measure'?'pan':'measure')};
  indicatorButton.onclick=()=>indicators(panel.hidden);
  el('closeChartIndicators').onclick=()=>indicators(false,true);
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!indicatorButton.contains(e.target))indicators(false)});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(!panel.hidden){e.preventDefault();indicators(false,true)}
    else if(tool!=='pan'){e.preventDefault();const button=tool==='crosshair'?crosshairButton:tool==='measure'?measureButton:trendButton;setTool('pan');button.focus()}
  });
  function pointFromEvent(e,clip=false){
    if(!current||!chartGeometry)return null;
    const matrix=chart.getScreenCTM();if(!matrix)return null;
    const p=chart.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    const q=p.matrixTransform(matrix.inverse()),g=chartGeometry;
    // Reject the price axis and SVG letterboxing; do not turn them into chart points.
    if(!clip&&(q.x<8||q.x>g.right||q.y<g.top||q.y>g.bottom))return null;
     if(clip){q.x=clamp(q.x,8,g.right);q.y=clamp(q.y,g.top,g.bottom);}
    const index=clamp(Math.floor(g.origin+(q.x-8)/g.step),g.start,g.axisEnd-1);
    let price=g.priceAt(q.y);if(tool==='trend'&&current.candles[index]){const candle=current.candles[index];const near=[candle[2],candle[3]].filter(Number.isFinite).sort((a,b)=>Math.abs(g.y(a)-q.y)-Math.abs(g.y(b)-q.y))[0];if(Number.isFinite(near)&&Math.abs(g.y(near)-q.y)<=5)price=near;}const all=current.candles,interval=chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000;return {time:all[index]?.[0]??(all[all.length-1][0]+(index-all.length+1)*interval),price,freeIndex:g.origin+(q.x-8)/g.step};
  }
  function add(tag,attrs,parent,text){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    if(text!==undefined)n.textContent=text;parent.append(n);return n;
  }
  function coordinates(p){
    const all=current.candles,last=all[all.length-1][0],interval=chartTf==='1d'?86400000:chartTf==='1h'?3600000:14400000;const index=p.time>last?all.length-1+(p.time-last)/interval:all.findIndex(c=>c[0]===p.time);
    return index<0?null:{x:8+chartGeometry.step*(index-chartGeometry.origin+.5),y:chartGeometry.y(p.price),index};
  }
  function measureText(points){
    const [a,b]=points,p=coordinates(a),q=coordinates(b);
    const delta=b.price-a.price,percent=100*delta/a.price,bars=Math.abs(q.index-p.index),ms=Math.abs(b.time-a.time);
    const duration=ms>=86400000?(ms/86400000).toFixed(ms%86400000?1:0)+' days':ms>=3600000?(ms/3600000).toFixed(ms%3600000?1:0)+' hours':Math.round(ms/60000)+' minutes';
    return (delta>=0?'+':'')+usd(delta)+' ('+(percent>=0?'+':'')+percent.toFixed(2)+'%) · '+bars+' bars · '+duration;
  }
  function render(){
    window.microHistory?.renderDrawings?.();el('chartToolsOverlay')?.remove();el('clearTrendlines').hidden=!lines().length&&!measurement;const undoButton=el('undoTrendline');if(undoButton)undoButton.hidden=!lines().length;
    if(!current||!chartGeometry)return;
    const g=chartGeometry,root=add('g',{id:'chartToolsOverlay','aria-hidden':'true'},chart);
    const defs=add('defs',{},root),clip=add('clipPath',{id:'chartToolsClip'},defs);
    add('rect',{x:8,y:g.top,width:g.right-8,height:g.bottom-g.top},clip);
    const marks=add('g',{'clip-path':'url(#chartToolsClip)'},root);
    function segment(a,b,preview=false){
      const p=coordinates(a),q=coordinates(b);if(!p||!q)return;
      add('line',{class:preview?'trend-preview':'user-trendline',x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#bc8cff','stroke-width':2,'stroke-dasharray':preview?'4 4':'none','vector-effect':'non-scaling-stroke'},marks);
      for(const point of [p,q])add('circle',{cx:point.x,cy:point.y,r:3,fill:'#111c2d',stroke:'#00e5ff','stroke-width':1.5,'vector-effect':'non-scaling-stroke'},marks);
    }
    for(const line of lines())segment(line[0],line[1]);
    if(measurement){
      const [a,b]=measurement,p=coordinates(a),q=coordinates(b);
      if(p&&q){
        add('rect',{class:'chart-measure',x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),width:Math.max(1,Math.abs(q.x-p.x)),height:Math.max(1,Math.abs(q.y-p.y)),fill:b.price>=a.price?'#00e5ff':'#ff36c7','fill-opacity':.12,stroke:b.price>=a.price?'#00e5ff':'#ff36c7','stroke-width':1,'stroke-dasharray':'4 3'},marks);
        if(tool==='pan')status.textContent=measureText(measurement);
      }
    }
    if(anchor){
      if(cursor)segment(anchor,cursor,true);
      else{const p=coordinates(anchor);if(p)add('circle',{cx:p.x,cy:p.y,r:3,fill:'#00e5ff'},marks)}
    }
    if(!cursor||tool==='pan')return;
    const p=coordinates(cursor);if(!p||p.index<g.start||p.index>=g.axisEnd)return;if(Number.isFinite(cursor.freeIndex))p.x=clamp(8+g.step*(cursor.freeIndex-g.origin),8,g.right);
    add('line',{class:'chart-crosshair',x1:p.x,x2:p.x,y1:g.top,y2:g.bottom,stroke:'#a6c4d4','stroke-dasharray':'3 4','vector-effect':'non-scaling-stroke'},marks);
    add('line',{class:'chart-crosshair',x1:8,x2:g.right,y1:p.y,y2:p.y,stroke:'#a6c4d4','stroke-dasharray':'3 4','vector-effect':'non-scaling-stroke'},marks);
    const labelY=clamp(p.y,g.top+8,g.bottom-8);
    add('rect',{x:g.right+2,y:labelY-10,width:85,height:20,rx:3,fill:'#183845'},root);
    add('text',{x:g.right+6,y:labelY+4,fill:'#00e5ff','font-size':11},root,usd(cursor.price));
    if(tool==='crosshair'&&current.candles[p.index]){
      const c=current.candles[p.index],date=new Date(c[0]).toLocaleString([],chartTf==='1d'?{year:'numeric',month:'short',day:'numeric'}:{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
      status.textContent=date+' · O '+usd(c[1])+' · H '+usd(c[2])+' · L '+usd(c[3])+' · C '+usd(c[4]);
    }
  }
  function placePoint(p){
    if(!anchor){anchor=p;cursor=p;hint();render();return}
    if(tool==='trend'&&anchor.time===p.time){status.textContent='Choose a different candle for the second point.';return}
    if(tool==='measure'){measurement=[anchor,p];setTool('pan');status.textContent=measureText(measurement)}
    else{linesByMarket.set(key(),[...lines(),[anchor,p]]);setTool('pan');status.textContent='Trend line added. Select Trend Line to draw another.'}
  }
  surface.addEventListener('pointerdown',e=>{
    if(tool==='pan'||e.button!==0||!e.isPrimary||pointer!==null)return;
    const p=pointFromEvent(e);if(!p)return;
    e.preventDefault();surface.focus({preventScroll:true});cursor=p;
    if(tool==='trend'&&!anchor){pointer=e.pointerId;stroke={x:e.clientX,y:e.clientY,moved:false};anchor=p;try{surface.setPointerCapture(pointer)}catch{}render()}
    else if(tool==='trend'||tool==='measure')placePoint(p);
    else{pointer=e.pointerId;surface.setPointerCapture(pointer);render()}
  });
  surface.addEventListener('pointermove',e=>{
    if(tool==='pan'||!e.isPrimary||(pointer!==null&&pointer!==e.pointerId))return;
    if(stroke&&pointer===e.pointerId&&Math.hypot(e.clientX-stroke.x,e.clientY-stroke.y)>=4)stroke.moved=true;
    const p=pointFromEvent(e,!!stroke);if(p){cursor=p;render()}
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,e=>{
    if(pointer!==e.pointerId)return;
    const id=pointer,drag=stroke;pointer=null;stroke=null;if(surface.hasPointerCapture(id))surface.releasePointerCapture(id);
    if(drag){if(event!=='pointerup'){anchor=null;cursor=null;hint();render();return}const p=pointFromEvent(e,true);if(drag.moved&&p&&anchor&&p.time!==anchor.time){placePoint(p)}else{hint();render()}}
  });
  surface.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&pointer===null){cursor=null;render()}});
  const undo=document.createElement('button');undo.type='button';undo.textContent='Undo line';undo.id='undoTrendline';el('clearTrendlines').before(undo);undo.hidden=true;undo.onclick=()=>{linesByMarket.set(key(),lines().slice(0,-1));render();status.textContent='Last trend line removed.';};
   el('clearTrendlines').onclick=()=>{linesByMarket.delete(key());anchor=null;cursor=null;measurement=null;render();hint();status.textContent='Drawings cleared for '+active[0]+' / '+chartTf+'.'};
  function handleKey(e){
    if(tool==='pan'||!current||!chartGeometry)return false;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return false;
    e.preventDefault();const g=chartGeometry;
    let index=cursor?current.candles.findIndex(c=>c[0]===cursor.time):Math.floor((g.start+g.end-1)/2);
    if(e.key==='ArrowLeft')index--;if(e.key==='ArrowRight')index++;
    index=clamp(index,g.start,g.end-1);
    let price=cursor?.price??current.candles[index][4];
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')price=current.candles[index][4];
    const delta=(g.priceAt(g.top)-g.priceAt(g.bottom))/50;
    if(e.key==='ArrowUp')price+=delta;if(e.key==='ArrowDown')price-=delta;
    cursor={time:current.candles[index][0],price:clamp(price,g.priceAt(g.bottom),g.priceAt(g.top))};
    if((tool==='trend'||tool==='measure')&&(e.key==='Enter'||e.key===' '))placePoint(cursor);else render();
    return true;
  }
  window.chartTools={mode:()=>tool,render,handleKey,setIndicators:indicators,drawingState:()=>({lines:lines(),measurement,anchor,cursor,tool}),overviewPoint(p,commit){if(tool!=='trend'&&tool!=='measure')return false;if(!p)return true;cursor=p;if(commit)placePoint(p);else render();return true},resetForMarket(){
    endGesture();anchor=null;cursor=null;measurement=null;if(tool!=='pan')manualView=true;
    if(pointer!==null&&surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer);
    pointer=null;stroke=null;el('chartToolsOverlay')?.remove();el('clearTrendlines').hidden=!lines().length;hint();
  }};
  setTool('pan');
})();
