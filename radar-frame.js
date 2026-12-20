/*
 * Discovery Radar V154 (discovery-radar.html, Slushy's design) runs in the radar card as a same
 * origin frame, so its styles stay exactly as designed. This file connects it to the page:
 * - the token picked in the radar opens in Chart Labs, and the chart's token is marked in the radar;
 * - after each radar scan, each token's Solana DEX activity (CoinGecko onchain) goes to its details;
 * - the frame fits the available viewport on mobile and desktop.
 * Messages are accepted only from the frame, on this origin.
 */
(() => {
  'use strict';
  const frame = el('radarFrame');
  let ready = false, frameSymbol=null, sentScan=null;
  // The embedded radar is viewport-bound on every device; the standalone page is unchanged.
  const send = (message) => { if (ready) frame.contentWindow?.postMessage(message, location.origin) };

  function onchainRows() {
    if (!radarData) return null;
    const rows = {};
    for (const t of [radarData.baseline, ...radarData.tokens]) if (t?.symbol && t.onchain) rows[t.symbol] = t.onchain;
    return rows;
  }
  function syncVisibility(){send({type:"mf:visibility",visible:document.body.dataset.view==="radarCard"&&!document.hidden})}
  function sync() {
    if(!ready)return;
    syncVisibility();
    if(sentScan===radarData&&sentScan!==null){syncSelection();return}
    sentScan=radarData;
    send({ type: 'mf:compact', enabled: true });
    const rows = onchainRows();
    if (rows) send({ type: 'mf:onchain', rows });
    if (radarData) { const states = {}; for (const t of [radarData.baseline, ...radarData.tokens]) if(t?.symbol) states[t.symbol] = t.compression ?? null; send({type:'mf:compression',states,asOfDay:radarData.asOfDay??null}); }
    syncSelection();
  }
  function onTap(e) {
    if (e.currentTarget !== frame.contentWindow) return;
    const a = assets.find(x => x[0] === e.detail);
    if (!a) return;
    // Claim the synchronous gesture before playback to avoid a duplicate postMessage on failure.
    e.preventDefault();
    frameSymbol = a[0];
    selectAsset(a);
  }
  function bind(){try{frame.contentWindow.addEventListener('mf:user-selection',onTap,true)}catch{}}
  function syncSelection(){if(ready&&frameSymbol!==active[0]){frameSymbol=active[0];send({type:'mf:selected',symbol:frameSymbol})}}

  // The page calls this after every radar scan; the old circular plot is replaced by the frame.
  drawDiscoveryPlot = sync;

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const m = event.data || {};
    if (m.type === 'mf:ready') { ready = true; bind(); sync() }
    // Never let content-height messages expand the embedded viewport.
    else if (m.type === 'mf:select') {
      const a = assets.find((x) => x[0] === m.symbol);
      if (a) {
        // A radar tap selects the asset in both views without unexpectedly leaving the radar.
        frameSymbol=a[0];selectAsset(a);
      }
    }
  });

  // Recover if the frame announced readiness before this script installed its listener.
  const handshake = () => frame.contentWindow?.postMessage({type:'mf:hello'}, location.origin);
  frame.addEventListener('load',()=>{ready=false;frameSymbol=null;sentScan=null;bind();handshake()});bind();
  handshake();
  new MutationObserver(syncVisibility).observe(document.body,{attributes:true,attributeFilter:["data-view"]});
  document.addEventListener("visibilitychange",syncVisibility);
  frame.style.removeProperty('height');
  new MutationObserver(syncSelection)
    .observe(el('symbol'), { childList: true, characterData: true, subtree: true });
})();
