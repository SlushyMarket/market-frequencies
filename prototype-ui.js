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

  el('radarCard').addEventListener('click',e=>{if(e.target.closest('.radarRow'))el('chartSection').scrollIntoView({behavior:'smooth'})});
  // Keep the radar frame mounted; navigate without resetting its state.
  const nav=document.querySelector('.prototypeNav');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let highlight;
  function navigate(id, pulse=false){
    const target=el(id);if(!target)return;
    for(const a of nav.querySelectorAll('a')) {
      if(a.hash==='#'+id)a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
    target.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});
    if(pulse&&!reduced.matches){
      highlight?.cancel();
      highlight=target.querySelector('.chartTopbar')?.animate(
        [{boxShadow:'inset 0 0 18px #9945ff66'},{boxShadow:'inset 0 0 0 transparent'}],
        {duration:650,easing:'ease-out'});
    }
  }
  for(const a of nav.querySelectorAll('a'))a.addEventListener('click',e=>{
    const id=a.hash.slice(1);if(!el(id))return;e.preventDefault();navigate(id);
  });
  window.prototypeUI={syncAsset,syncRadio,chartMessage,navigate};
  window.chartTools.setIndicators(window.matchMedia('(min-width:1100px)').matches,false,false);
  syncAsset();drawDiscoveryPlot();chartMessage(chartLoadState.state,chartLoadState.detail);
  // One initial scan populates the discovery card; audio starts only on a Play action.
  if(!el('scan').disabled)el('scan').click();
})();
