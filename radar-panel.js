/*
 * Page side of the radar inspector: plays the briefing of the token that is selected in the radar
 * and tells the radar whether that briefing is playing. It uses the player of qa91-parent.js in the
 * same way as the "Today's standout" button, so there is still one player and one set of rules.
 */
(() => {
  'use strict';
  const frame = document.getElementById('radarFrame'), dock = document.getElementById('dockPlay'), symbol = document.getElementById('symbol');
  if (!frame || !dock) return;
  let sent = '';

  function play(name) {
    const asset = assets.find((a) => a[0] === name);
    if (!asset) return false;
    if (asset === active && mode) el('pause').click();
    else if (asset === active) listenRadio();
    else tune(asset, true);
    return true;
  }
  function report(force) {
    if (typeof active === 'undefined') return;
    const state = !mode ? 'idle' : paused ? 'paused' : 'playing', key = active[0] + state;
    if (key === sent && force !== true) return;
    sent = key;
    frame.contentWindow?.postMessage({ type: 'mf:briefing', symbol: active[0], state }, location.origin);
  }
  // Called inside the tap in the radar, because phones only start audio inside a tap.
  function onTap(e) { if (e.currentTarget === frame.contentWindow && play(e.detail)) e.preventDefault(); }
  function bind() { try { frame.contentWindow.addEventListener('mf:play-briefing', onTap); } catch { /* not the radar */ } }

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'mf:play-briefing') play(e.data.symbol);
    else if (e.data?.type === 'mf:ready') { bind(); report(true); }
  });
  frame.addEventListener('load', () => { bind(); report(true); });
  bind();
  // qa91-parent.js renames this button whenever the player starts, pauses or stops.
  const watch = new MutationObserver(report);
  watch.observe(dock, { attributes: true, attributeFilter: ['aria-label'] });
  if (symbol) watch.observe(symbol, { childList: true, characterData: true, subtree: true });
})();
