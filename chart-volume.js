/*
 * Chart Labs volume pane: trading volume under the price chart, for the same candles and the same
 * x positions, so it follows pan, zoom, joystick and timeframe changes.
 *
 * Data: /api/candles `volumes` (CoinGecko market_chart total_volumes, USD, see lib/volume.mjs).
 * - 1D: volume of each UTC day, drawn as bars (bright green up day, dark green down day).
 * - 4H and 1H: CoinGecko has no volume per candle, so the pane shows the rolling 24 hour volume at
 *   each candle close as a line, and its label says so.
 * Missing values stay empty. The pane is on by default and can be turned off under Indicators.
 */
(() => {
  'use strict';
  const PREF = 'hackathonVolumeV1';
  const root = el('chartVolume');
  const toggle = el('toggleVolume');
  const NS = 'http://www.w3.org/2000/svg';
  let shown = readChartPref(PREF, 'true') === 'true';
  toggle.checked = shown;
  toggle.onchange = () => {
    shown = toggle.checked;
    saveChartPref(PREF, String(shown));
    window.dispatchEvent(new Event('chartvolumetoggle'));
  };

  const add = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    root.append(n);
    return n;
  };

  // Experimental styles use daily volume only; intraday remains the correctly labeled rolling line.
  const styles = ['bars','aftershock','buckets','terrain','gauge','chambers'];
  const names = ['Traditional bars','Volume Aftershock','Filling Buckets','Volume Terrain','Quiet–Busy Gauge','Price-Level Chambers'];
  const stylePref='chartVolumeStyleV1';
  let style=readChartPref(stylePref,'bars'); if(!styles.includes(style)) style='bars';
  const choice=document.createElement('label');choice.className='indicatorChoice';choice.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center';
  const select=document.createElement('select');select.id='volumeStyle';select.setAttribute('aria-label','Volume style');select.style.cssText='max-width:100%;min-width:0;color:#d3f9ff;background:#081621;border:1px solid #345362;border-radius:6px;padding:4px;font-size:12px';
  styles.forEach((v,i)=>{const o=document.createElement('option');o.value=v;o.textContent=names[i];select.append(o)});
  select.value=style;choice.append(document.createTextNode('Volume style '),select);toggle.closest('label').after(choice);
  const smoothPref='chartAftershockSmoothV1';
  let smoothing=Math.max(1,Math.min(40,Math.round(Number(readChartPref(smoothPref,'10'))||10)));
  const smoothChoice=document.createElement('label');smoothChoice.className='indicatorChoice';smoothChoice.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px';
  const smoothLabel=document.createElement('span'),smoothInput=document.createElement('input');
  smoothInput.type='range';smoothInput.min='1';smoothInput.max='40';smoothInput.value=String(smoothing);smoothInput.id='aftershockSmoothing';smoothInput.setAttribute('aria-label','Aftershock smoothing candles');smoothInput.style.cssText='width:100px;max-width:100%;accent-color:#ffd47c';
  const syncSmooth=()=>{smoothLabel.textContent='Aftershock smoothing · '+smoothing+' candles';smoothChoice.style.display=style==='aftershock'&&!select.disabled?'flex':'none'};
  smoothChoice.append(smoothLabel,smoothInput);choice.after(smoothChoice);
  smoothInput.oninput=()=>{smoothing=Number(smoothInput.value);saveChartPref(smoothPref,String(smoothing));syncSmooth();draw()};
  select.onchange=()=>{style=select.value;saveChartPref(stylePref,style);syncSmooth();draw()};syncSmooth();
  const valid=v=>Number.isFinite(v)&&v>=0;
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  // Raw Energy Labs aftershock: positive relative-volume excess over the preceding
  // 30 sessions, decayed by .8 over 13 sessions. No extra SMA on the raw bars.
  const relative=list=>list.map((v,i)=>{const a=list.slice(Math.max(0,i-30),i);return i>=30&&valid(v)&&a.length===30&&a.every(valid)&&mean(a)>0?v/mean(a):null});
  function aftershock(list){
    const rel=relative(list),raw=rel.map((v,i)=>{const a=rel.slice(Math.max(30,i-12),i+1);return i>=30&&a.length&&a.every(valid)?a.reduce((s,x,k)=>s+Math.max(0,x-1)*Math.pow(.8,a.length-1-k),0):null});
    // Exact Energy Labs Compass visual normalization and EMA; missing data breaks the line.
    let state=0;const alpha=2/(smoothing+1),smooth=raw.map(v=>{if(!valid(v)){state=0;return null}state+=alpha*(Math.max(0,Math.min(1,(v-.05)/1.95))-state);return state});
    return {raw,smooth};
  }
  function drawAlternative(d,g,W,H,sx,right,step,list){
    const seen=list.slice(g.start,g.end), top=17,base=H-3,h=Math.max(1,base-top);
    const x=i=>8*sx+step*(i+.5), y=(v,max)=>base-h*Math.min(1,v/(max||1));
    const name=names[styles.indexOf(style)];
    let label=name+' · daily · CoinGecko', latest='';
    const line=(a,max,fill)=>{let run=[];const flush=()=>{if(!run.length)return;const path='M'+run.map(p=>p.join(' ')).join(' L');if(fill&&run.length>1)add('path',{d:path+' L'+run[run.length-1][0]+' '+base+' L'+run[0][0]+' '+base+' Z',fill});add('path',{d:path,fill:'none',stroke:'#79edff','stroke-width':1.4});if(run.length===1)add('circle',{cx:run[0][0],cy:run[0][1],r:1.8,fill:'#79edff'});run=[]};a.forEach((v,i)=>{if(valid(v))run.push([x(i),y(v,max)]);else flush()});flush()};
    const maxOf=a=>Math.max(0,...a.filter(valid));
    const last=a=>a.length&&valid(a[a.length-1])?a[a.length-1]:null;
    if(style==='aftershock'){
      const series=aftershock(list),a=series.raw.slice(g.start,g.end),sm=series.smooth.slice(g.start,g.end),max=Math.max(.5,maxOf(a));
      add('line',{x1:8*sx,x2:right,y1:y(.5,max),y2:y(.5,max),stroke:'#536474','stroke-dasharray':'3 3','data-aftershock-threshold':'.5'});
      const defs=add('defs',{});
      for(const [id,colors] of [['plasmaActive',['#073710','#20ba0b','#a1ff58']],['plasmaQuiet',['#061509','#174b20','#439e32']]]){
        const grad=document.createElementNS(NS,'linearGradient');grad.id=id;grad.setAttribute('x1','0%');grad.setAttribute('x2','0%');grad.setAttribute('y1','100%');grad.setAttribute('y2','0%');
        colors.forEach((c,i)=>{const stop=document.createElementNS(NS,'stop');stop.setAttribute('offset',['0%','65%','100%'][i]);stop.setAttribute('stop-color',c);grad.append(stop)});defs.append(grad);
      }
      a.forEach((v,i)=>{if(!valid(v))return;const yy=y(v,max),hh=Math.max(0,base-yy),ww=Math.max(.5,step*.52),cx=x(i),active=v>.5;
        if(active&&hh>0)add('rect',{x:cx-ww*.8,y:yy,width:ww*1.6,height:hh,rx:Math.min(3,ww*.8),fill:'#39ff14',opacity:.16});
        add('rect',{x:cx-ww/2,y:yy,width:ww,height:hh,rx:Math.min(3,ww/2,hh/2),fill:active?'url(#plasmaActive)':'url(#plasmaQuiet)','data-aftershock-raw':v.toFixed(6)});
        if(hh>1)add('ellipse',{cx,cy:yy+Math.min(1,hh/2),rx:ww/2,ry:Math.min(1.6,hh/2),fill:active?'#d5ffb1':'#439e32',opacity:active?1:.65});
      });
      let path='',prev=false;sm.forEach((v,i)=>{if(!valid(v)){prev=false;return}path+=(prev?' L':' M')+x(i)+' '+y(v,1);prev=true});
      if(path)add('path',{d:path.trim(),fill:'none',stroke:'#d2ffb0','stroke-width':1.5,'data-aftershock-smooth':smoothing});
      label='Aftershock · raw / EMA '+smoothing+' · CoinGecko';
      const v=last(a),z=last(sm);latest=v===null?'Warm-up / unavailable':v.toFixed(2)+' raw · '+(v>.5?'Active':'Quiet')+' · intensity '+(1+Math.round(14*z))+'/15';
      add('text',{x:right+4,y:top+2,fill:'#a0afbf','font-size':10},max.toFixed(1));
      if(v!==null)add('text',{x:right,y:11,fill:'#ffd47c','font-size':10,'text-anchor':'end'},v.toFixed(2)+' · '+(1+Math.round(14*z))+'/15');
      // The gold line uses a separate normalized 0–1 scale, as in Energy Labs.
      add('title',{},'Neon Plasma Towers: bright green above 0.5; dashed line: 0.5; pale green: normalized EMA intensity (0–1). Data by CoinGecko API.');
    }else if(style==='terrain'){
      const defs=add('defs',{}),grad=document.createElementNS(NS,'linearGradient');grad.id='volumeTerrainGradient';grad.setAttribute('x1','0');grad.setAttribute('x2','0');grad.setAttribute('y1','0');grad.setAttribute('y2','1');for(const [off,col,op] of [['0%','#55eaff','.85'],['100%','#9748f8','.25']]){const n=document.createElementNS(NS,'stop');n.setAttribute('offset',off);n.setAttribute('stop-color',col);n.setAttribute('stop-opacity',op);grad.append(n)}defs.append(grad);
      line(seen,maxOf(seen),'url(#volumeTerrainGradient)');latest=last(seen)===null?'Unavailable':compact(last(seen));
    }else if(style==='buckets'){
      label='Filling Buckets · 5 UTC candles · CoinGecko';
      const groups=[];for(let i=Math.floor(g.start/5)*5;i<g.end;i+=5){const a=list.slice(i,i+5),complete=a.length===5&&a.every(valid);if(complete)groups.push({i,v:a.reduce((s,v)=>s+v,0)});}
      const max=maxOf(groups.map(q=>q.v));groups.forEach(q=>{const start=Math.max(g.start,q.i),end=Math.min(g.end,q.i+5),xx=8*sx+step*(start-g.start),ww=Math.max(.5,step*(end-start)-2),yy=y(q.v,max);add('rect',{x:xx,y:top,width:ww,height:h,rx:2,stroke:'#28545c',fill:'none'});add('rect',{x:xx+1,y:yy,width:Math.max(.3,ww-2),height:base-yy,rx:1,fill:'#39c4db','fill-opacity':.72})});latest='5-day sums; incomplete buckets omitted';
    }else if(style==='gauge'){
      const a=relative(list).slice(g.start,g.end);label='Quiet–Busy · vs previous 30 days · CoinGecko';a.forEach((v,i)=>{if(!valid(v))return;const color=v<.65?'#3a628e':v<1?'#37a9b4':v<1.5?'#30e4ca':v<2?'#b282ff':'#ff47a8';add('rect',{x:x(i)-step*.42,y:top+1,width:Math.max(.5,step*.84),height:h-2,fill:color,rx:.8,'fill-opacity':.85})});const v=last(a);latest=v===null?'Warm-up / unavailable':(v<.65?'Quiet':v<1?'Calm':v<1.5?'Normal':v<2?'Busy':'Very busy')+' · '+v.toFixed(2)+'×';
    }else if(style==='chambers'){
      label='Price-Level Chambers · daily close allocation (estimate)';
      const prices=d.candles.slice(g.start,g.end).map(c=>c[4]), good=prices.filter(v=>Number.isFinite(v)&&v>0);
      if(good.length){const lo=Math.min(...good),hi=Math.max(...good),bins=Array(8).fill(0);prices.forEach((p,i)=>{if(Number.isFinite(p)&&p>0&&valid(seen[i]))bins[Math.min(7,Math.floor(8*(p-lo)/(hi-lo||1)))]+=seen[i]});const max=maxOf(bins);bins.forEach((v,i)=>{const xx=8*sx+(right-8*sx)*(i/8),ww=(right-8*sx)/8-3,yy=y(v,max);add('rect',{x:xx,y:top,width:Math.max(1,ww),height:h,rx:2,fill:'none',stroke:'#354359'});if(v>0)add('rect',{x:xx+1,y:yy,width:Math.max(1,ww-2),height:base-yy,fill:'#b78bfa','fill-opacity':.75})});latest='Low → high closing-price zones; not trade-at-price volume';}
    }
    add('text',{x:8*sx,y:11,fill:'#a5c4cf','font-size':10},label);
    root.setAttribute('aria-label',label+' · '+latest);
  }

  function draw() {
    root.replaceChildren();
    if (!shown || root.hasAttribute('hidden')) return;
    const d = current, g = chartGeometry;
    const W = root.clientWidth, H = root.clientHeight;
    if (!d || !g || W <= 0 || H <= 0) return;
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // The pane has the chart's width, so the chart's own x positions are reused after scaling.
    const sx = W / g.W, right = g.right * sx, step = g.step * sx;
    const daily = d.volumeKind === 'daily';
    select.disabled=!daily;select.title=daily?'Choose a daily volume visualization':'Intraday uses rolling 24h volume; experimental styles are daily only';syncSmooth();
    const label = daily ? 'Volume · daily · CoinGecko' : 'Volume · rolling 24h · CoinGecko';
    const list = Array.isArray(d.volumes) && d.volumes.length === d.candles.length ? d.volumes : null;
    add('line', { x1: 8 * sx, x2: right, y1: H - 0.5, y2: H - 0.5, stroke: '#344252' });
    if (!list) {
      add('text', { x: 8 * sx, y: 12, fill: '#7d8ba0', 'font-size': 10 }, 'Volume unavailable for this chart');
      root.setAttribute('aria-label', 'Trading volume unavailable');
      return;
    }
    if(daily && style!=='bars'){drawAlternative(d,g,W,H,sx,right,step,list);return;}
    const seen = list.slice(g.start, g.end);
    const max = Math.max(0, ...seen.filter(Number.isFinite));
    const top = 14, base = H - 1, h = Math.max(1, base - top);
    if (max > 0) {
      if (daily) {
        const defs=add('defs',{});
        for(const [id,colors] of [['liquidUp',['#082709','#69ff20']],['liquidDown',['#041405','#327d20']]]){
          const grad=document.createElementNS(NS,'linearGradient');grad.id=id;grad.setAttribute('x1','0%');grad.setAttribute('x2','0%');grad.setAttribute('y1','100%');grad.setAttribute('y2','0%');
          colors.forEach((c,i)=>{const stop=document.createElementNS(NS,'stop');stop.setAttribute('offset',i?'100%':'0%');stop.setAttribute('stop-color',c);grad.append(stop)});defs.append(grad);
        }
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) return;
          const c = d.candles[g.start + i];
          const up = c[4] >= c[1];
          const bar = Math.max(1, h * v / max);
          const x=8*sx+step*(i+.18),w=Math.max(.6,step*.64),y=base-bar;
          add('rect',{x,y,width:w,height:bar,rx:Math.min(3,w/2,bar/2),fill:up?'url(#liquidUp)':'url(#liquidDown)','data-liquid-volume':v,'data-direction':up?'up':'down'});
          if(bar>1)add('ellipse',{cx:x+w/2,cy:y+Math.min(1,bar/2),rx:w*.45,ry:Math.min(1.7,bar/2),fill:up?'#aaff65':'#438b32'});
        });
      } else {
        let path = '', area = '', prev = false, first = null, last = null;
        seen.forEach((v, i) => {
          if (!Number.isFinite(v)) { prev = false; return; }
          const x = 8 * sx + step * (i + 0.5), y = base - h * v / max;
          path += (prev ? ' L' : ' M') + x + ' ' + y;
          area += (area ? ' L' : 'M') + x + ' ' + y;
          if (first === null) first = x;
          last = x;
          prev = true;
        });
        if (area) add('path', { d: area + ` L${last} ${base} L${first} ${base} Z`, fill: '#39ff14', 'fill-opacity': 0.12 });
        add('path', { d: path.trim(), fill: 'none', stroke: '#69ff20', 'stroke-width': 1.4 });
      }
      add('text', { x: right + 5, y: top + 4, fill: '#a0afbf', 'font-size': 10 }, compact(max));
    }
    add('text', { x: 8 * sx, y: 10, fill: '#7d8ba0', 'font-size': 10 }, label);
    const latest = [...seen].reverse().find(Number.isFinite);
    root.setAttribute('aria-label', label + (Number.isFinite(latest) ? ', latest ' + compact(latest) : ''));
  }

  window.chartVolume = { shown: () => shown, draw };
})();
