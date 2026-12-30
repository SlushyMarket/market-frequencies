/* Slushy Radio Studio: shows the player's own status, time, signal and stations inside the redesigned panel.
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
    if (root.dataset.state !== state) {
      root.dataset.state = state;
      // The next reading may be 30 ms away. The host closes its mouth now.
      if (state !== 'playing') globalThis.slushyRadioHost?.signal(null, 0);
    }
    set(status, text);

    const time = elapsed.textContent.match(/^(\d+:\d\d) \/ (\d+:\d\d)/);
    set(now, time ? time[1] : '0:00');
    set(end, time ? time[2] : '-:--');
    if (document.activeElement !== seek) say(now.textContent);
    else if (!held && Date.now() - moved > SETTLE && seek.value !== progress.value) seek.value = progress.value;
    if (here.hidden !== retry.hidden) here.hidden = retry.hidden;
    if (!retry.hidden) set(here, retry.textContent);
  }

  // The dial's ring and the filled part of both sliders follow the values the player already keeps.
  const keep = (name, value, node = root) => { if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value); };
  function follow() { keep('--volume', String(Number(dial.getAttribute('aria-valuenow')) || 0)); }

  // Kind of briefing: the player's own line without the token, which is already in the name.
  const kind = el('radioKind'), subtitle = el('radioSubtitle');
  function describe() { if (kind && subtitle) set(kind, subtitle.textContent.replace(/^\S+ (?:· )?/, '')); }

  // Stations: the player makes one button for each token it has. Here each one gets a bubble with the token's logo,
  // the same picture the Radar uses. Until it is there, or without it, the bubble shows the first letter.
  const faces = [...stations.children].map(button => {
    const symbol = button.textContent, token = assets.find(asset => asset[0] === symbol);
    const make = (tag, name, text = '') => { const node = document.createElement(tag); node.className = name; node.textContent = text; return node; };
    const bubble = make('span', 'bubble'), img = make('img', '');
    bubble.setAttribute('aria-hidden', 'true');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    img.onload = () => bubble.classList.add('hasLogo');
    img.onerror = () => bubble.classList.remove('hasLogo');
    bubble.append(make('b', '', symbol[0]), img, make('i', 'ring'));
    button.replaceChildren(bubble, make('span', 'tag', symbol));
    return [token?.[1], img];
  });
  function logos() {
    for (const [id, img] of faces) {
      // The Radar has its own picture for this token, because the other one is black on black.
      const url = id === 'jito-governance-token' ? '/jto-logo.svg' : id && logoFor(id);
      if (url && img.getAttribute('src') !== url) img.src = url;
    }
  }

  // Waveform. The player writes its own signal reading into #hifiWavePath about 30 times a second.
  // This draws the same reading larger. It needs no analyser, no loop and no access to the audio.
  const raw = el('hifiWavePath'), wave = root.querySelector('.radioWave');
  const FLAT = 'M0 12H240', FLOOR = .012, REACH = 10.6, calm = matchMedia('(prefers-reduced-motion: reduce)');
  let hold = 0, shown = '', before = FLAT, earlier = FLAT;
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
  // Small meter on the axis: 48 marks, each as high as the loudest sample of its part of the reading.
  function marks(points, scale) {
    const n = points.length >> 1;
    let path = '';
    for (let k = 0; k < 48; k++) {
      let top = 0;
      for (let i = Math.floor(k * n / 48); i < (k + 1) * n / 48; i++) top = Math.max(top, Math.abs(points[2 * i + 1] - 12));
      const h = Math.max(.35, top * scale);
      path += 'M' + (k * 5 + 2.5) + ' ' + (12 - h).toFixed(2) + 'V' + (12 + h).toFixed(2);
    }
    return path;
  }
  // radio-host.js shows the mascot. It gets every reading from here, so there is one clock for everything.
  const host = globalThis.slushyRadioHost;
  function draw() {
    // Only on the slider itself: on the panel it would make the browser restyle every element in it, many times a second.
    keep('--seek', Number(seek.value).toFixed(3), seek.parentElement ?? root);
    // "M0.0 12.1 L0.9 12.3 ..." with 12 as the middle and 11 as full scale, or a flat line without sound.
    const points = raw.getAttribute('d').split(' ');
    let peak = 0;
    if (points.length > 8) for (let i = 1; i < points.length; i += 2) peak = Math.max(peak, Math.abs(points[i] - 12) / 11);
    // Height only, the audio is not touched. Quiet speech is lifted by a curve, louder is always taller, and
    // full scale ends at REACH. One reading (5 ms) is shorter than a voice period, so the level is held briefly.
    // A reading without sound (FLOOR is about -38 dB) is always drawn as a flat line.
    hold = Math.max(peak, hold * .7);
    const height = hold > FLOOR ? ((hold - FLOOR) / (1 - FLOOR)) ** .25 : 0;
    const scale = height * REACH / (Math.sqrt(peak * hold) * 11), silent = !(peak > FLOOR) || host?.stopped;
    const path = silent ? FLAT : trace(points, scale), quiet = silent || calm.matches;
    const [far, near, body, glow, line, core, bars, ...thin] = wave.children;
    // The far trail is drawn before the readings move on, so it is the last layer to become flat.
    if (path !== shown || before !== FLAT || earlier !== FLAT || far.getAttribute('d') !== FLAT) {
      // Behind the line: two earlier readings.
      far.setAttribute('d', calm.matches ? FLAT : earlier);
      near.setAttribute('d', calm.matches ? FLAT : before);
      earlier = before; before = shown || FLAT; shown = path;
      body.setAttribute('d', path === FLAT ? FLAT : path + 'V12H0Z');
      for (const layer of [glow, line, core]) layer.setAttribute('d', path);
      // The thin lines are the same curve at other heights (see the stylesheet).
      for (const layer of thin) layer.setAttribute('d', quiet ? FLAT : path);
      bars?.setAttribute('d', quiet ? FLAT : marks(points, scale * .5));
    }
    host?.signal(points.length > 8 ? points : null, peak);
  }

  here.onclick = () => { retry.click(); play.focus({ preventScroll: true }); };
  const observer = new MutationObserver(read), text = { childList: true, characterData: true, subtree: true };
  observer.observe(source, text);
  observer.observe(elapsed, text);
  observer.observe(play, { attributes: true, attributeFilter: ['aria-label'] });
  observer.observe(retry, { ...text, attributes: true, attributeFilter: ['hidden'] });
  const values = new MutationObserver(follow);
  values.observe(dial, { attributes: true, attributeFilter: ['aria-valuenow'] });
  if (subtitle) new MutationObserver(describe).observe(subtitle, text);
  // The player sets this picture as soon as the market data with the logos is there.
  if (faces.length) new MutationObserver(logos).observe(el('hifiLogo'), { attributes: true, attributeFilter: ['src'] });
  if (raw && wave) {
    new MutationObserver(draw).observe(raw, { attributes: true, attributeFilter: ['d'] });
    root.classList.add('hasWave');
  }
  root.classList.add('hasStatus');
  read();
  follow();
  describe();
  logos();
})();
