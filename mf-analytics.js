/* Market Frequencies analytics — no UI or market-data modifications. */
(() => {
  'use strict';
  const host = location.hostname;
  const production = ['frequencies.slushymarkets.com', 'market-frequencies.vercel.app',
    'market-frequencies-slushy-markets-1e08f667.vercel.app',
    'market-frequencies-git-main-slushy-markets-1e08f667.vercel.app'].includes(host);
  const qaVisit = new URLSearchParams(location.search).get('utm_source') === 'mission_control';
  // Noncanonical deployment URLs are opt-in QA only. Verify target=preview before testing.
  const preview = qaVisit && host.startsWith('market-frequencies-') && host.endsWith('.vercel.app');
  if (!production && !preview) return;
  // QA test visits to public aliases must not inflate product metrics.
  if (production && qaVisit) return;
  const prefix = production ? 'mf_' : 'qa_mf_';
  const allowed = new Set(['radar_open','chart_open','radio_open','chart_asset',
    'timeframe_change','joystick_pan','joystick_zoom','indicator_toggle',
    'sonar_replay_request','radio_play_request','radio_station_select']);
  let sent = 0;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', event => {
    try {
      if (typeof event.url !== 'string') return null;
      const url = new URL(event.url, location.origin);
      if (url.origin !== location.origin) return null;
      url.search = ''; url.hash = '';
      return {...event, url: url.toString()};
    } catch { return null; }
  });
  // Only fixed event names; no text, identifiers, prices, or pointer coordinates sent.
  function track(name) {
    if (!allowed.has(name) || sent >= 120) return;
    sent++;
    try { window.va('event', {name: prefix + name}); } catch {}
  }
  const viewEvents = {radarCard:'radar_open', chartSection:'chart_open', dock:'radio_open'};
  let previousView;
  const detectView = () => {
    const view = document.body.dataset.view;
    if (view === previousView) return;
    previousView = view;
    if (Object.hasOwn(viewEvents, view)) track(viewEvents[view]);
  };
  new MutationObserver(detectView).observe(document.body, {attributes:true, attributeFilter:['data-view']});
  detectView();
  document.addEventListener('change', e => {
    if (!e.isTrusted) return;
    if (e.target.id === 'assetSelect') track('chart_asset');
    else if (['sonarToggle','toggleVolume'].includes(e.target.id)) track('indicator_toggle');
  }, true);
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const button = e.target.closest?.('button');
    if (!button || button.disabled) return;
    if (button.matches('.timeframePills button[data-timeframe]') && button.getAttribute('aria-pressed') !== 'true')
      track('timeframe_change');
    else if (button.id === 'sonarPlay' && /^listen replay$/i.test(button.textContent.trim()))
      track('sonar_replay_request');
    else if (button.id === 'hifiPlay' && button.getAttribute('aria-label') === 'Play')
      track('radio_play_request');
    else if (button.closest('#hifiStations') && button.getAttribute('aria-pressed') !== 'true')
      track('radio_station_select');
  }, true);
  // Count completed joystick gestures, never each intermediate motion.
  const gestures = new Map();
  const threshold = 18;
  document.addEventListener('pointerdown', e => {
    if (!e.isTrusted || e.button !== 0 || document.body.dataset.view !== 'chartSection' ||
        document.body.dataset.navigation !== 'joystick' ||
        !e.target.closest?.('#chartTouch') || e.target.closest?.('button,input,select,a') ||
        window.chartTools?.mode() !== 'pan' || document.getElementById('chartMessage')?.hidden === false) return;
    // Exclude ambiguous multi-pointer gestures until independently validated.
    if (gestures.size) { gestures.clear(); return; }
    if (e.isPrimary === false) return;
    gestures.set(e.pointerId, {x:e.clientX, y:e.clientY, dx:0, dy:0});
  }, true);
  function update(e) {
    const g = gestures.get(e.pointerId);
    if (!e.isTrusted || !g) return;
    g.dx = Math.max(g.dx, Math.abs(e.clientX-g.x));
    g.dy = Math.max(g.dy, Math.abs(e.clientY-g.y));
  }
  document.addEventListener('pointermove', update, true);
  document.addEventListener('pointerup', e => {
    if (!e.isTrusted) return;
    update(e);
    const g = gestures.get(e.pointerId);
    gestures.delete(e.pointerId);
    if (!g || document.body.dataset.view !== 'chartSection' || document.body.dataset.navigation !== 'joystick') return;
    if (g.dx >= threshold) track('joystick_pan');
    if (g.dy >= threshold) track('joystick_zoom');
  }, true);
  document.addEventListener('pointercancel', e => gestures.delete(e.pointerId), true);
  window.addEventListener('blur', () => gestures.clear());
  const script = document.createElement('script');
  script.src = '/_vercel/insights/script.js';
  script.defer = true;
  document.head.append(script);
})();
