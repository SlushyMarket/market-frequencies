/*
 * Discovery Radar V154 (discovery-radar.html, Slushy's design) runs in the radar card as a same
 * origin frame, so its styles stay exactly as designed. This file connects it to the page:
 * - the token picked in the radar opens in Chart Labs, and the chart's token is marked in the radar;
 * - after each radar scan, each token's Solana DEX activity (CoinGecko onchain) goes to its details;
 * - the frame grows to the height of its content.
 * Messages are accepted only from the frame, on this origin.
 */
(() => {
  'use strict';
  const frame = el('radarFrame');
  let ready = false;
  const compact = window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 650px)');
  const send = (message) => { if (ready) frame.contentWindow?.postMessage(message, location.origin) };

  function onchainRows() {
    if (!radarData) return null;
    const rows = {};
    for (const t of [radarData.baseline, ...radarData.tokens]) if (t?.symbol && t.onchain) rows[t.symbol] = t.onchain;
    return rows;
  }
  function sync() {
    send({ type: 'mf:compact', enabled: compact.matches });
    const rows = onchainRows();
    if (rows) send({ type: 'mf:onchain', rows });
    if (radarData) { const states = {}; for (const t of [radarData.baseline, ...radarData.tokens]) if(t?.symbol) states[t.symbol] = t.compression ?? null; send({type:'mf:compression',states,asOfDay:radarData.asOfDay??null}); }
    send({ type: 'mf:selected', symbol: active[0] });
  }

  // The page calls this after every radar scan; the old circular plot is replaced by the frame.
  drawDiscoveryPlot = sync;

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const m = event.data || {};
    if (m.type === 'mf:ready') { ready = true; sync() }
    else if (m.type === 'mf:height' && Number.isFinite(m.h) && !compact.matches) frame.style.height = Math.max(320, Math.min(m.h, 4000)) + 'px';
    else if (m.type === 'mf:select') {
      const a = assets.find((x) => x[0] === m.symbol);
      if (a) {
        // A radar tap selects the asset in both views without unexpectedly leaving the radar.
        if (a !== active) selectAsset(a);
        send({ type: 'mf:selected', symbol: a[0] });
      }
    }
  });

  compact.addEventListener?.('change', () => { if (compact.matches) frame.style.removeProperty('height'); sync(); });
  new MutationObserver(() => send({ type: 'mf:selected', symbol: active[0] }))
    .observe(el('symbol'), { childList: true, characterData: true, subtree: true });
})();
