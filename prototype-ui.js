/* Reference-inspired controls wired to the existing Market Frequencies data/audio. */
(()=>{
  'use strict';
  const chartMessageNode=el('chartMessage'),player=el('dock');
  function syncTimeframe(){
    for(const button of document.querySelectorAll('[data-timeframe]'))
      button.setAttribute('aria-pressed',String(button.dataset.timeframe===chartTf));
  }
  for(const button of document.querySelectorAll('[data-timeframe]'))button.onclick=()=>{
    if(button.dataset.timeframe===chartTf)return;
    el('timeframe').value=button.dataset.timeframe;
    el('timeframe').onchange();syncTimeframe();
  };
  function chartMessage(state,detail=''){
    chartMessageNode.hidden=state==='ready';
    if(state==='ready')return;
    chartMessageNode.replaceChildren();
    const heading=document.createElement('strong'),message=document.createElement('p');
    heading.textContent=state==='loading'?'Loading '+active[0]+' / '+chartTf.toUpperCase():'Candle data unavailable';
    message.textContent=state==='loading'?'Getting candle history…':detail||'Try another timeframe or retry the request.';
    chartMessageNode.append(heading,message);
    if(state==='error'){
      const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=()=>loadChart(active);chartMessageNode.append(retry);
      if(chartTf!=='4h'){
        const other=document.createElement('button');other.type='button';other.textContent='Try 4H';
        other.onclick=()=>document.querySelector('[data-timeframe="4h"]').click();chartMessageNode.append(other);
      }
    }
    syncTimeframe();
  }
  function syncAsset(){
    const logo=el('chartAssetLogo'),url=markets.get(active[1])?.image;
    if(typeof url==='string'&&url.startsWith('https://')&&logo.dataset.failedSrc!==url){
      if(logo.getAttribute('src')!==url){logo.src=url;logo.onerror=()=>{logo.dataset.failedSrc=url;logo.hidden=true}}logo.hidden=false;
    }else logo.hidden=true;
    const recorded=el('source').value==='recorded'&&recordings[active[0]];
    el('radioSubtitle').textContent=active[0]+' Market Briefing · '+(recorded?'Recorded':'Snapshot');
    syncTimeframe();syncRadio();
  }
  function syncRadio(){
    const playing=!!mode&&!paused;
    player.classList.toggle('is-playing',playing&&!muted);
    el('dockPlay').querySelector('.playIcon').toggleAttribute('hidden',playing);
    el('dockPlay').querySelector('.pauseIcon').toggleAttribute('hidden',!playing);
    const label=playing?'Pause Slushy Radio':paused?'Resume Slushy Radio':'Play Slushy Radio';
    el('dockPlay').setAttribute('aria-label',label);el('dockPlay').title=label;
    el('dockMute').title=muted?'Unmute radio':'Mute radio';
  }
  el('dockPlay').onclick=()=>{if(mode)el('pause').click();else listenRadio();syncRadio()};
  async function moveBriefing(direction){
    const order=queue(),next=order[(order.indexOf(active)+direction+order.length)%order.length];
    const resume=!!mode&&!paused;
    await tune(next);
    if(active===next&&resume)listenRadio();
    syncAsset();
  }
  el('dockPrev').onclick=()=>moveBriefing(-1);
  el('dockNext').onclick=()=>moveBriefing(1);
  for(const event of ['play','pause','ended','error'])audio.addEventListener(event,syncRadio);
  new MutationObserver(syncAsset).observe(el('radioTitle'),{childList:true,characterData:true,subtree:true});

  // The circular view displays the same real scores as the list. Token logos are
  // supplied by /api/markets; the ring positions are not invented market values.
  drawDiscoveryPlot=function(){
    const host=el('radarPlot');host.replaceChildren();
    const NS='http://www.w3.org/2000/svg';
    function add(tag,attrs,parent,text){const n=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;parent.append(n);return n}
    const root=add('svg',{viewBox:'0 0 380 380',role:'img','aria-label':'Deviation from typical relative performance. Outer score ring is 3 standard deviations.'},host);
    const defs=add('defs',{},root),rim=add('linearGradient',{id:'radarRim',x1:'0%',y1:'0%',x2:'100%',y2:'100%'},defs);
    add('stop',{offset:'0%','stop-color':'#00e5ff'},rim);add('stop',{offset:'55%','stop-color':'#786dff'},rim);add('stop',{offset:'100%','stop-color':'#ff36c7'},rim);
    const field=add('radialGradient',{id:'radarField'},defs);add('stop',{offset:'0%','stop-color':'#0b3550'},field);add('stop',{offset:'100%','stop-color':'#03081a'},field);
    const cx=190,cy=174;
    add('circle',{cx,cy,r:158,fill:'url(#radarField)',stroke:'#114960','stroke-width':9},root);
    add('circle',{cx,cy,r:158,fill:'none',stroke:'url(#radarRim)','stroke-width':2},root);
    add('circle',{cx,cy,r:150,fill:'none',stroke:'#225170','stroke-width':1},root);
    for(let n=0;n<12;n++){const a=n*Math.PI/6;add('line',{x1:cx,y1:cy,x2:cx+Math.cos(a)*150,y2:cy+Math.sin(a)*150,stroke:'#18556a','stroke-width':.7,'stroke-dasharray':'2 5'},root)}
    for(let n=1;n<=3;n++){
      add('circle',{cx,cy,r:n*35,fill:'none',stroke:n===3?'#37769a':'#1e546f','stroke-width':1,'stroke-dasharray':n===3?'none':'3 4'},root);
      add('text',{x:cx+6,y:cy-n*35-4,fill:'#8eb5cb','font-size':9},root,n+'σ');
    }
    const groups=[discoveryRows.filter(row=>row.z<0),discoveryRows.filter(row=>row.z>=0)];
    groups.forEach((rows,side)=>rows.forEach((row,index)=>{
      const angle=(side===0?Math.PI/2:-Math.PI/2)+(index+1)*Math.PI/(rows.length+1);
      const radius=Math.min(3,Math.abs(row.z))*35,color=side===0?'#ff36c7':'#00e5ff';
      const x=cx+Math.cos(angle)*radius,y=cy+Math.sin(angle)*radius,lx=cx+Math.cos(angle)*132,ly=cy+Math.sin(angle)*132;
      add('line',{x1:x,y1:y,x2:lx,y2:ly,stroke:color,'stroke-opacity':.38,'stroke-width':1},root);
      add('circle',{cx:x,cy:y,r:3.5,fill:color},root);
      const group=add('g',{role:'button',tabindex:0,'aria-label':row.a[2]+' '+signed(row.z)+' standard deviations',class:'radarLogo'},root);
      add('circle',{cx:lx,cy:ly,r:18,fill:'#0b1530',stroke:color,'stroke-width':1.5},group);
      const logo=markets.get(row.a[1])?.image;
      if(typeof logo==='string'&&logo.startsWith('https://')){
        const image=add('image',{href:logo,x:lx-12,y:ly-12,width:24,height:24},group);
        image.addEventListener('error',()=>{image.remove();add('text',{x:lx,y:ly+3,'text-anchor':'middle',fill:color,'font-size':8},group,row.a[0])});
      }else add('text',{x:lx,y:ly+3,'text-anchor':'middle',fill:color,'font-size':8},group,row.a[0]);
      add('text',{x:lx,y:ly+29,'text-anchor':'middle',fill:'#dce5ff','font-size':9},group,row.a[0]);
      group.onclick=()=>{selectAsset(row.a);el('chartSection').scrollIntoView({behavior:'smooth'})};
      group.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();group.onclick()}};
      add('title',{},group,row.a[0]+' · '+signed(row.z)+'σ');
    }));
    add('circle',{cx,cy,r:28,fill:'#071127',stroke:'url(#radarRim)','stroke-width':2},root);
    const solLogo=markets.get('solana')?.image;
    if(typeof solLogo==='string'&&solLogo.startsWith('https://'))add('image',{href:solLogo,x:cx-18,y:cy-18,width:36,height:36},root);
    else add('path',{d:'m174 160 6-6h26l-6 6Zm0 10 6 6h26l-6-6Zm0 22 6-6h26l-6 6Z',fill:'url(#radarRim)'},root);
    add('text',{x:190,y:358,'text-anchor':'middle',fill:'#a2b7d2','font-size':11},root,discoveryRows.length?'Below usual ←   SOL   → Above usual':el('scan').disabled?'Scanning market frequencies…':'Scan to discover market frequencies');
  };
  el('radarCard').addEventListener('click',e=>{if(e.target.closest('.radarRow'))el('chartSection').scrollIntoView({behavior:'smooth'})});
  window.prototypeUI={syncAsset,syncRadio,chartMessage};
  window.chartTools.setIndicators(window.matchMedia('(min-width:1100px)').matches,false,false);
  syncAsset();drawDiscoveryPlot();chartMessage(chartLoadState.state,chartLoadState.detail);
  // One initial scan populates the discovery card; audio starts only on a Play action.
  if(!el('scan').disabled)el('scan').click();
})();
