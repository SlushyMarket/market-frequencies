/* Slushy Radio Studio: shows the player's own status, time and signal inside the redesigned panel.
   It reads what qa91-parent.js already writes to the page and never touches the audio itself.
   Keys on the position slider go through the slider's own input event, the same way as a drag. */
(() => {
  const el = id => document.getElementById(id);
  const root = el('hifi'), source = el('playing'), elapsed = el('elapsed'), play = el('hifiPlay'), retry = el('radioRetry');
  const dial = el('hifiDial'), stations = el('hifiStations');
  const status = el('radioStatus'), now = el('radioTimeNow'), end = el('radioTimeEnd'), here = el('radioRetryHere');
  const seek = el('hifiSeek'), progress = el('progress');
  if (!root || !source || !elapsed || !play || !retry || !dial || !stations || !status || !now || !end || !here || !seek || !progress) return;
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  // Position slider. The player does not move it while it has focus. After a click or a key it would stand still, and
  // the next key would start from that old place. So read() moves it on, unless it is held or was moved just now.
  // SETTLE: the player reports a new position up to half a second after a jump.
  const SETTLE = 600, KEYS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -Infinity, End: Infinity };
  const length = () => { const [m, s] = end.textContent.split(':'); return m * 60 + Number(s); }; // not a number before a briefing is loaded
  const clock = seconds => Math.floor((seconds + .01) / 60) + ':' + String(Math.floor((seconds + .01) % 60)).padStart(2, '0');
  let held = false, moved = 0;
  // Spoken as a time. While the slider has focus only a key or a drag changes it, so a screen reader does not count along.
  function say(time) {
    const text = length() > 0 ? time + ' of ' + end.textContent : time;
    if (seek.getAttribute('aria-valuetext') !== text) seek.setAttribute('aria-valuetext', text);
  }
  seek.onfocus = () => say(now.textContent);
  seek.onpointerdown = () => { held = true; };
  seek.onpointerup = seek.ontouchend = seek.ontouchcancel = seek.onchange = seek.onblur = () => {
    if (!held) return;
    held = false; moved = Date.now();
    if (length() > 0) say(clock(seek.value * length()));
  };
  seek.onkeydown = event => {
    const seconds = KEYS[event.key], total = length();
    if (!seconds || !(total > 0) || seek.disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const from = Number((Date.now() - moved > SETTLE ? progress : seek).value);
    const to = Math.min(1, Math.max(0, from + seconds / total));
    moved = Date.now();
    seek.value = String(to);
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    say(clock(to * total));
  };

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
    if (document.activeElement !== seek) say(now.textContent);
    else if (!held && Date.now() - moved > SETTLE && seek.value !== progress.value) seek.value = progress.value;
    if (here.hidden !== retry.hidden) here.hidden = retry.hidden;
    if (!retry.hidden) set(here, retry.textContent);
  }

  // The knob's ring and the tuning scale follow the values the player already keeps.
  const keep = (name, value) => { if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value); };
  function follow() {
    keep('--volume', String(Number(dial.getAttribute('aria-valuenow')) || 0));
    const all = [...stations.children], on = all.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    keep('--tune', String(on < 0 || all.length < 2 ? 0 : on / (all.length - 1)));
  }

  // Waveform. The player writes its own signal reading into #hifiWavePath about 30 times a second.
  // This draws the same reading larger. It needs no analyser, no loop and no access to the audio.
  const raw = el('hifiWavePath'), wave = root.querySelector('.radioWave'), lamps = root.querySelectorAll('.radioSpeaker b');
  const FLAT = 'M0 12H240', FLOOR = .012, REACH = 10.6, calm = matchMedia('(prefers-reduced-motion: reduce)');
  let hold = 0, lamp = 0, shown = '', before = FLAT, earlier = FLAT;
  function trace(points, scale) {
    // Every second sample, averaged with its neighbours, joined by curves through the midpoints.
    const at = i => (points[2 * i + 1] - 12) * scale, n = points.length >> 1, step = 240 / (n - 1);
    let path = '', x = 0, y = 12;
    for (let i = 0; i < n; i += 2) {
      const nx = i * step, ny = 12 + (at(Math.max(0, i - 1)) + 4 * at(i) + at(Math.min(n - 1, i + 1))) / 6;
      path += i ? 'Q' + x.toFixed(1) + ' ' + y.toFixed(2) + ' ' + ((x + nx) / 2).toFixed(1) + ' ' + ((y + ny) / 2).toFixed(2) : 'M0 ' + ny.toFixed(2);
      x = nx; y = ny;
    }
    return path + 'L240 ' + y.toFixed(2);
  }
  function draw() {
    // "M0.0 12.1 L0.9 12.3 ..." with 12 as the middle and 11 as full scale, or a flat line without sound.
    const points = raw.getAttribute('d').split(' ');
    let peak = 0;
    if (points.length > 8) for (let i = 1; i < points.length; i += 2) peak = Math.max(peak, Math.abs(points[i] - 12) / 11);
    // Height only, the audio is not touched. Quiet speech is lifted by a curve, louder is always taller, and
    // full scale ends at REACH. One reading (5 ms) is shorter than a voice period, so the level is held briefly.
    // A reading without sound (FLOOR is about -38 dB) is always drawn as a flat line.
    hold = Math.max(peak, hold * .7);
    const height = hold > FLOOR ? ((hold - FLOOR) / (1 - FLOOR)) ** .25 : 0;
    const path = peak > FLOOR ? trace(points, height * REACH / (Math.sqrt(peak * hold) * 11)) : FLAT;
    const [far, near, body, glow, line, core] = wave.children;
    // The far trail is drawn before the readings move on, so it is the last layer to become flat.
    if (path !== shown || before !== FLAT || earlier !== FLAT || far.getAttribute('d') !== FLAT) {
      // Behind the line: two earlier readings.
      far.setAttribute('d', calm.matches ? FLAT : earlier);
      near.setAttribute('d', calm.matches ? FLAT : before);
      earlier = before; before = shown || FLAT; shown = path;
      body.setAttribute('d', path === FLAT ? FLAT : path + 'V12H0Z');
      for (const layer of [glow, line, core]) layer.setAttribute('d', path);
    }
    // The speakers light up a little with the same level. With reduced motion the stylesheet keeps them still.
    const next = calm.matches ? 0 : lamp + (height - lamp) * (height > lamp ? .4 : .1), light = next < .02 ? 0 : next;
    if (light !== lamp) { lamp = light; for (const node of lamps) node.style.opacity = lamp.toFixed(2); }
  }

  here.onclick = () => { retry.click(); play.focus({ preventScroll: true }); };
  const observer = new MutationObserver(read), text = { childList: true, characterData: true, subtree: true };
  observer.observe(source, text);
  observer.observe(elapsed, text);
  observer.observe(play, { attributes: true, attributeFilter: ['aria-label'] });
  observer.observe(retry, { ...text, attributes: true, attributeFilter: ['hidden'] });
  const values = new MutationObserver(follow);
  values.observe(dial, { attributes: true, attributeFilter: ['aria-valuenow'] });
  values.observe(stations, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  if (raw && wave) {
    new MutationObserver(draw).observe(raw, { attributes: true, attributeFilter: ['d'] });
    root.classList.add('hasWave');
  }
  root.classList.add('hasStatus');
  read();
  follow();
})();
