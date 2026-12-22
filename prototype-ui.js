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
    message.textContent=state==='loading'?'Getting candle history…':'Could not load candle data. Please retry or try another timeframe.';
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
    const playing=!!mode&&!paused;
    player.classList.toggle('is-playing',playing&&!muted);
    el('dockPlay').querySelector('.playIcon').toggleAttribute('hidden',playing);
    el('dockPlay').querySelector('.pauseIcon').toggleAttribute('hidden',!playing);
    const label=playing?'Pause Slushy Radio':paused?'Resume Slushy Radio':'Play Slushy Radio';
    el('dockPlay').setAttribute('aria-label',label);el('dockPlay').title=label;
    el('dockMute').title=muted?'Unmute radio':'Mute radio';
    const navMute=document.querySelector('.navMute');if(navMute){navMute.textContent=muted?'Unmute':'Mute';navMute.setAttribute('aria-pressed',String(muted));navMute.setAttribute('aria-label',muted?'Unmute radio':'Mute radio');}
  }
  el('dockPlay').onclick=()=>{if(mode)el('pause').click();else listenRadio();syncRadio()};
  function moveBriefing(direction){
    const order=queue(),next=order[(order.indexOf(active)+direction+order.length)%order.length];
    tune(next,!!mode&&!paused);
    syncAsset();
  }
  el('dockPrev').onclick=()=>moveBriefing(-1);
  el('dockNext').onclick=()=>moveBriefing(1);
  new MutationObserver(syncAsset).observe(el('radioTitle'),{childList:true,characterData:true,subtree:true});

  const nav=document.querySelector('.prototypeNav');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const radar=el('radarCard'), chart=el('chartSection'), radio=el('radioDesk');
  const positions=new Map();
  let page='radarCard', transition, navTicket=0;
  // A first tap on a hidden module waits only for its exact stylesheet, never for market data.
  function requestNavigate(id){
    const ticket=++navTicket;
    if(id==='radarCard'||window.mfPanelStylesReady?.()!==false){navigate(id);return}
    const link=nav.querySelector('a[href="#'+id+'"]');
    if(link)link.setAttribute('aria-busy','true');
    window.mfLoadPanelStyles().then(ok=>{
      if(link)link.removeAttribute('aria-busy');
      if(ticket!==navTicket)return;
      // If the network failed, leave the current complete Radar visible; the next tap retries.
      if(ok){if(link){link.removeAttribute('aria-label');link.removeAttribute('title')}navigate(id);}
      else {if(link){link.title='Could not load panel styling. Tap again to retry.';link.setAttribute('aria-label',link.textContent+' — tap to retry');const original=link.textContent;link.textContent='Retry '+original.replace(/^Retry /,'');setTimeout(()=>{if(link.textContent.startsWith('Retry '))link.textContent=original.replace(/^Retry /,'')},1800)}}
    });
  }
  document.body.dataset.view=page;player.hidden=true;
  function navigate(id){
    if(!['radarCard','chartSection','dock'].includes(id))return;
    if(id===page)return;
    positions.set(page,(page==='dock'?radio:el(page)).scrollTop);
    transition?.cancel();
    if(page==='chartSection'&&id!=='chartSection'&&window.sonarChart?.playing)window.sonarChart.stop();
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
    if(id==='chartSection'){if(chartDeferred)void loadChart(active);else chartWait?.();requestAnimationFrame(()=>{if(current)draw(current)})}if(id==='dock')void loadManifest();
    // Display the new module immediately; no artificial 280 ms fade.
  }
  for(const a of nav.querySelectorAll('a'))a.addEventListener('click',e=>{
    const id=a.hash.slice(1);if(!el(id))return;e.preventDefault();requestNavigate(id);
  });
  el('radarCard').addEventListener('click',e=>{if(e.target.closest('.radarRow'))requestNavigate('chartSection')});
  el('openRadar').onclick=()=>{requestNavigate('radarCard');if(!el('scan').disabled)el('scan').click()};
  chart.hidden=true;radio.hidden=true;player.hidden=true;
  const mute=nav.querySelector('.navMute');mute.onclick=()=>{el('dockMute').click();syncRadio()};
  nav.querySelector('a[href="#radarCard"]').setAttribute('aria-current','location');
  window.prototypeUI={syncAsset,syncRadio,chartMessage,navigate:requestNavigate};
  window.chartTools.setIndicators(window.matchMedia('(min-width:1100px)').matches,false,false);
  if(!seq&&!mode)tune(active);
  syncAsset();drawDiscoveryPlot();chartMessage(chartLoadState.state,chartLoadState.detail);
  // One initial scan populates the discovery card; audio starts only on a Play action.
  let scanned=false;
  el('scan').addEventListener('click',()=>{scanned=true},{capture:true});
  let scheduled=false;
  function afterRadar(){if(scheduled)return;scheduled=true;
    // Keep audio manifest on the same post-Radar path while optional work no longer competes with startup.
    void loadManifest();
    const idle=()=>{if(Date.now()<(window.mfRadarPriorityUntil||0)){setTimeout(queueIdle,180);return}if(document.hidden){setTimeout(queueIdle,500);return}void window.mfLoadPanelStyles();if(!scanned&&!el('scan').disabled){const ready=window.mfStartup.marks['history-response'];const started=window.mfStartup.marks['history-request-init'];if(started&&!ready&&performance.now()-started<12000){setTimeout(queueIdle,400);return}el('scan').click()}};
    const queueIdle=()=>{if('requestIdleCallback' in window)requestIdleCallback(idle,{timeout:1200});else idle()};
    requestAnimationFrame(()=>setTimeout(queueIdle,100));
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==el('radarFrame').contentWindow)return;
    if(e.data?.type==='mf:usable-paint')afterRadar();
    if(e.data?.type==='mf:data-dom')window.mfStartup.mark(e.data.saved?'radar-saved-data-dom':'radar-live-data-dom');
  });
  if(window.mfStartup.marks['radar-usable-paint'])afterRadar();
  // Data failure must not disable the independent Scan, Radio, or later modules.
  setTimeout(afterRadar,4000);
})();
