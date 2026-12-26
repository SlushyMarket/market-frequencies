/* Slushy Radio Studio: shows the player's own status and time inside the redesigned panel.
   It only reads what qa91-parent.js already writes to the page. It never starts, stops or changes audio. */
(() => {
  const el = id => document.getElementById(id);
  const root = el('hifi'), source = el('playing'), elapsed = el('elapsed'), play = el('hifiPlay'), retry = el('radioRetry');
  const status = el('radioStatus'), now = el('radioTimeNow'), end = el('radioTimeEnd'), here = el('radioRetryHere');
  if (!root || !source || !elapsed || !play || !retry || !status || !now || !end || !here) return;
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function read() {
    const raw = source.textContent.trim(), active = play.getAttribute('aria-label') === 'Pause';
    let state = 'idle', text = raw || 'Ready';
    if (!retry.hidden) { state = 'error'; text = raw.replace(/ · Tap to retry$/, ''); }
    else if (/^(Tuning|Buffering|Reconnecting)/.test(raw)) state = active ? 'loading' : 'idle';
    else if (raw === 'Slushy Radio · recorded briefing') { state = active ? 'playing' : 'paused'; text = active ? 'Playing' : 'Paused'; }
    else if (raw === 'Paused') state = 'paused';
    else if (active) state = 'playing';
    if (root.dataset.state !== state) root.dataset.state = state;
    set(status, text);

    const time = elapsed.textContent.match(/^(\d+:\d\d) \/ (\d+:\d\d)/);
    set(now, time ? time[1] : '0:00');
    set(end, time ? time[2] : '-:--');
    if (here.hidden !== retry.hidden) here.hidden = retry.hidden;
    if (!retry.hidden) set(here, retry.textContent);
  }

  here.onclick = () => { retry.click(); play.focus({ preventScroll: true }); };
  const observer = new MutationObserver(read), text = { childList: true, characterData: true, subtree: true };
  observer.observe(source, text);
  observer.observe(elapsed, text);
  observer.observe(play, { attributes: true, attributeFilter: ['aria-label'] });
  observer.observe(retry, { ...text, attributes: true, attributeFilter: ['hidden'] });
  root.classList.add('hasStatus');
  read();
})();
