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
    const logo=el('chartAssetLogo'),url=active[0]==='JTO'?'/jto-logo.svg':markets.get(active[1])?.image;
    if(typeof url==='string'&&(url.startsWith('https://')||url==='/jto-logo.svg')){
      if(logo.getAttribute('src')!==url){logo.src=url;logo.onerror=()=>{logo.hidden=true};logo.onload=()=>{if(logo.getAttribute('src')===url)logo.hidden=false}}
      logo.hidden=false;
    }else{logo.hidden=true;logo.removeAttribute('src')}
    const recorded=el('source').value==='recorded'&&recordings[active[0]];
    el('radioSubtitle').textContent=active[0]+' Market Briefing · '+(recorded?'Recorded':'Snapshot');
    syncTimeframe();syncRadio();
  }
  function syncRadio(){
    const playing=(!!mode&&!paused)||radioSwitchTimer!==null;
    player.classList.toggle('is-playing',playing&&!muted);
    el('dockPlay').querySelector('.playIcon').toggleAttribute('hidden',playing);
    el('dockPlay').querySelector('.pauseIcon').toggleAttribute('hidden',!playing);
    const label=playing?'Pause Slushy Radio':paused?'Resume Slushy Radio':'Play Slushy Radio';
    el('dockPlay').setAttribute('aria-label',label);el('dockPlay').title=label;
    el('dockMute').title=muted?'Unmute radio':'Mute radio';
    const navMute=document.querySelector('.navMute');if(navMute){navMute.textContent=muted?'Unmute':'Mute';navMute.setAttribute('aria-pressed',String(muted));navMute.setAttribute('aria-label',muted?'Unmute radio':'Mute radio');}
  }
  el('dockPlay').onclick=()=>{if(radioSwitchTimer!==null)stopRadio();else if(mode)el('pause').click();else listenRadio();syncRadio()};
  async function moveBriefing(direction){
    const order=queue(),next=order[(order.indexOf(active)+direction+order.length)%order.length];
    const resume=(!!mode&&!paused)||radioSwitchTimer!==null;
    if(resume&&el('autoTune').checked)selectAsset(next);else {await tune(next);if(active===next&&resume)listenRadio()}
    syncAsset();
  }
  el('dockPrev').onclick=()=>moveBriefing(-1);
  el('dockNext').onclick=()=>moveBriefing(1);
  for(const event of ['play','pause','ended','error'])audio.addEventListener(event,syncRadio);
  new MutationObserver(syncAsset).observe(el('radioTitle'),{childList:true,characterData:true,subtree:true});

  const nav=document.querySelector('.prototypeNav');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const radar=el('radarCard'), chart=el('chartSection'), radio=el('radioDesk');
  const positions=new Map();
  let page='radarCard', transition;
  document.body.dataset.view=page;player.hidden=true;
  function navigate(id){
    if(!['radarCard','chartSection','dock'].includes(id))return;
    if(id===page)return;
    positions.set(page,(page==='dock'?radio:el(page)).scrollTop);
    transition?.cancel();
    page=id;document.body.dataset.view=id;
    player.hidden=id!=='dock';
    radar.hidden=id!=='radarCard';
    chart.hidden=id!=='chartSection';
    radio.hidden=id!=='dock';
    for(const a of nav.querySelectorAll('a')){
      if(a.hash==='#'+id)a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
    const target=id==='dock'?radio:el(id);
    target.scrollTop=positions.get(id)||0;
    if(id==='chartSection'){chartWait?.();}if(id==='chartSection')requestAnimationFrame(()=>{if(current)draw(current)});
    if(!reduced.matches)transition=target.animate([{opacity:0.25},{opacity:1}],{duration:280,easing:'ease-out'});
  }
  for(const a of nav.querySelectorAll('a'))a.addEventListener('click',e=>{
    const id=a.hash.slice(1);if(!el(id))return;e.preventDefault();navigate(id);
  });
  el('radarCard').addEventListener('click',e=>{if(e.target.closest('.radarRow'))navigate('chartSection')});
  el('openRadar').onclick=()=>{navigate('radarCard');if(!el('scan').disabled)el('scan').click()};
  chart.hidden=true;radio.hidden=true;player.hidden=true;
  const mute=document.createElement('button');mute.type='button';mute.className='navMute';mute.textContent='Mute';mute.setAttribute('aria-label','Mute radio');mute.onclick=()=>{el('dockMute').click();syncRadio()};nav.append(mute);
  nav.querySelector('a[href="#radarCard"]').setAttribute('aria-current','location');
  window.prototypeUI={syncAsset,syncRadio,chartMessage,navigate};
  window.chartTools.setIndicators(window.matchMedia('(min-width:1100px)').matches,false,false);
  syncAsset();drawDiscoveryPlot();chartMessage(chartLoadState.state,chartLoadState.detail);
  // One initial scan populates the discovery card; audio starts only on a Play action.
  if(!el('scan').disabled)el('scan').click();
})();
