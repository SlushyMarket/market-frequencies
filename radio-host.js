/*
 * Slushy Radio host: the mascot in the portal speaks, blinks and lights up with the briefing.
 *
 * createVoice() turns the readings of the player into a mouth, eyes, brows and a light level. It knows nothing
 * about the page, so it also runs in Node for the tests. The mouth follows how loud the voice is. It does not
 * recognise sounds or words.
 *
 * The page part puts the pieces of the picture together and shows them. It has no clock of its own: radio-studio.js
 * calls signal() for every reading of the player, about 30 times a second while the Radio view is on screen. So
 * nothing here runs, and nothing keeps moving, when the player stops reading. It never touches the audio.
 */
(function (root) {
'use strict';

const FLOOR = .012;             // a reading below this is silence (about -38 dB), as in the waveform
const HOLD = 85;                // ms a mouth stays at least
const REST = 1200;              // ms of silence before the host closes the sentence with a smile
const MOUTHS = ['closed', 'small', 'medium', 'wide'];
const OPEN = [.2, .44, .7], CLOSE = [.12, .34, .58];  // a wider mouth starts at OPEN and ends at CLOSE
const VARIETY = { small: ['teeth', 'round'], medium: ['round', 'smile'], wide: ['smile'] };

function createVoice({ random = Math.random } = {}) {
  let level = 0, loudest = 0, band = 0, mouth = 'idle', changed = -Infinity, last = null, quiet = null;
  let varied = false, blink = null, light = 0;
  const still = { mouth: 'idle', eyes: 'open', brows: 0, light: 0 };

  function rest() {
    level = band = light = 0; mouth = 'idle'; changed = -Infinity; last = quiet = blink = null; varied = false;
    return still;
  }
  // Open, half, shut, half, open: about 150 ms, every 3 to 7 seconds.
  function eyes(now) {
    if (blink === null || now - blink > 1000) blink = now + 3000 + random() * 4000;
    const t = now - blink;
    if (t < 0) return 'open';
    if (t < 50) return 'half';
    if (t < 100) return 'shut';
    if (t < 150) return 'half';
    blink = null;
    return 'open';
  }
  // peak: 0 to 1, or null when the player has no signal. volume: 0 to 1, because the player reads after its volume.
  function step(peak, volume, now) {
    if (peak === null || !(volume > 0)) return rest();
    const time = last === null ? 33 : Math.min(200, Math.max(0, now - last));
    last = now;
    const heard = peak > FLOOR ? Math.min(1, peak / volume) : 0;
    // Relative to the loudest part of the last seconds, so a soft voice moves the mouth as well.
    loudest = Math.max(heard, .3, loudest * Math.exp(-time / 9000));
    const now01 = Math.min(1, heard / loudest) ** .55;
    // One reading is shorter than a voice period. Rise fast, fall within a syllable.
    level = now01 > level ? level + (now01 - level) * (1 - Math.exp(-time / 28)) : Math.max(now01, level * Math.exp(-time / 120));
    light += (level - light) * (1 - Math.exp(-time / (level > light ? 45 : 160)));

    if (heard) quiet = null; else quiet ??= now;
    if (now - changed >= HOLD) {
      const before = band;
      while (band < 3 && level > OPEN[band]) band++;
      while (band > 0 && level < CLOSE[band - 1]) band--;
      let next = MOUTHS[band];
      if (band === 0 && (mouth === 'idle' || (quiet !== null && now - quiet > REST))) next = 'idle';
      // A short variation now and then, only when the mouth changes anyway and never twice in a row.
      else if (band && band !== before && !varied && random() < .3) {
        const other = VARIETY[next];
        next = other[Math.floor(random() * other.length)];
        varied = true;
      } else if (band === before && varied && now - changed < HOLD * 1.6) next = mouth;
      else varied = false;
      if (next !== mouth) { mouth = next; changed = now; }
    }
    return { mouth, eyes: eyes(now), brows: band === 3 ? 4.5 : band === 2 ? 2 : 0, light: light < .02 ? 0 : light };
  }
  return { step, rest };
}

/** Heights of the meter around the portal: the loudest sample of each group of the reading, 0 to 1. */
function bars(points, count) {
  const out = new Array(count).fill(0), n = points.length >> 1;
  for (let i = 0; i < n; i++) {
    const at = Math.min(count - 1, Math.floor(i * count / n));
    out[at] = Math.max(out[at], Math.abs(points[2 * i + 1] - 12) / 11);
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) { module.exports = { createVoice, bars, FLOOR, HOLD }; return; }

/* ---------- Page ---------- */
const el = id => document.getElementById(id);
const hifi = el('hifi'), portal = hifi?.querySelector('.radioPortal'), host = portal?.querySelector('.radioHost');
const dial = el('hifiDial'), button = el('radioMotion');
if (!host || !dial || !button) return;

// The picture is cut into pieces on one square of 1254 units. Each piece: x, y, width, height, file. Back to front.
const SIZE = 1254, PIECES = [
  ['hoodie', 127, 687, 932, 409, 'b8999c3a4de9'],
  ['headphones-head', 230, 17, 686, 750, '29a907612636'],
  ['eyes-open', 503, 450, 347, 204, '1303f8c9041a', 'eyes'],
  ['eyes-half', 516, 522, 337, 115, '377e7225fcf5', 'eyes'],
  ['eyes-shut', 524, 522, 329, 115, 'f17cb41be498', 'eyes'],
  ['brows', 570, 395, 294, 115, 'a0690251b758'],
  ['idle', 602, 626, 159, 96, 'd622569a45fc', 'mouth'],
  ['closed', 618, 651, 120, 34, 'd2d40d41639d', 'mouth'],
  ['small', 625, 649, 107, 42, 'c340408d398e', 'mouth'],
  ['medium', 615, 639, 131, 73, '82ef71033f5a', 'mouth'],
  ['wide', 606, 627, 146, 108, '3113b8369e84', 'mouth'],
  ['round', 650, 641, 65, 73, '025435993918', 'mouth'],
  ['smile', 601, 633, 158, 86, 'f1e101801e1a', 'mouth'],
  ['teeth', 612, 642, 133, 51, '4f2f31451a7b', 'mouth'],
  ['ear-glow', 363, 451, 70, 193, 'af2a0feee258'],
  ['hand-ear', 235, 484, 184, 243, '6f3dfee62a66'],
  ['mixer', 99, 1075, 1055, 163, '28fd30d5139c'],
  ['hand-desk', 713, 988, 309, 124, '797298a9a552'],
  ['mic', 782, 424, 416, 556, '154f231b944b'],
];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const voice = createVoice(), halo = portal.querySelector('.radioHalo'), canvas = portal.querySelector('canvas');
let rig = null, state = 'none', stopped = false, shown = {}, live = false;

/* The pieces are loaded when the Radio view opens and appear together, only when every one of them is decoded.
   Until then, and if one of them fails, the still picture stays alone. After that it lies below the pieces, on the same
   square, and closes the seams between them. */
function load() {
  if (state !== 'none' || calm.matches || navigator.connection?.saveData) return;
  state = 'loading';
  const plane = document.createElement('div'), parts = {};
  plane.className = 'radioRig';
  for (const [name, x, y, w, h, hash, group] of PIECES) {
    const img = new Image(w, h);
    img.alt = ''; img.decoding = 'sync'; img.fetchPriority = 'low'; img.draggable = false;
    img.style.cssText = `left:${x}px;top:${y}px`;
    if (group && name !== 'eyes-open' && name !== 'idle') img.style.visibility = 'hidden';
    if (name === 'ear-glow') img.style.opacity = 0;
    img.src = `/assets/radio/host-${name}-${hash}.webp`;
    parts[name] = img;
    plane.append(img);
  }
  Promise.all(Object.values(parts).map(img => img.decode())).then(() => {
    rig = parts; shown = { mouth: 'idle', eyes: 'eyes-open', brows: 0, light: 0 }; state = 'ready';
    plane.prepend(host.querySelector('img'));
    host.append(plane);
    fit();
  }, () => { state = 'failed'; });
}
// The whole square is scaled at once, so the pieces and the still picture keep their exact place.
function fit() {
  const { width } = host.getBoundingClientRect();
  if (rig && width) host.lastElementChild.style.transform = `scale(${width / SIZE})`;
  if (!portal.clientWidth) return; // the view is closed, and nothing is loaded for it
  if (!unit.src) unit.src = '/assets/radio/radio-meter-unit-c13bcd2423f7.webp';
  resize();
  draw();
}

function pose({ mouth, eyes, brows, light }) {
  // Steps of 1/50, so a steady level does not repaint.
  light = Math.round(light * 50) / 50;
  if (shown.light !== light) {
    halo.style.opacity = (.62 + .38 * light).toFixed(2);
    if (rig) rig['ear-glow'].style.opacity = light;
    shown.light = light;
  }
  if (!rig) return;
  // One mouth and one pair of eyes: the old one goes in the same frame in which the new one comes.
  for (const [group, name] of [['mouth', mouth], ['eyes', 'eyes-' + eyes]]) {
    if (shown[group] === name) continue;
    rig[shown[group]].style.visibility = 'hidden';
    rig[name].style.visibility = '';
    shown[group] = name;
  }
  if (shown.brows !== brows) { rig.brows.style.transform = brows ? `translateY(-${brows}px)` : ''; shown.brows = brows; }
}

/* ---------- Meter: two arcs of 32 marks around the portal, as in the artwork ---------- */
const MARKS = 32, heights = new Array(MARKS).fill(0), unit = new Image();
let marks = null, scale = 0, flat = false;
// The artwork has one cyan mark. The outer half of each arc is violet, so the same mark is coloured once.
function tint(colour) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 8; c.height = 44;
  g.drawImage(unit, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, 8, 44);
  return c;
}
unit.onload = () => { marks = [tint('#39edff'), tint('#c86aff')]; flat = false; draw(); };
function resize() {
  const next = Math.round(portal.clientWidth * Math.min(2, devicePixelRatio || 1));
  if (canvas.width !== next) { canvas.width = canvas.height = next; flat = false; }
  scale = next / 800;
}
function draw() {
  const silent = heights.every(h => h === 0);
  if (!marks || !scale || (silent && flat)) return;
  const g = canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.globalAlpha = silent ? .5 : .95;
  for (let i = 0; i < MARKS; i++) {
    const length = 14 + 38 * heights[i];
    for (const from of [-73, 107]) {
      const a = (from + 2 * i) * Math.PI / 180, cos = Math.cos(a) * scale, sin = Math.sin(a) * scale;
      g.setTransform(cos, sin, -sin, cos, 400 * scale, 400 * scale);
      g.drawImage(marks[i < MARKS / 2 ? 0 : 1], -4, -319 - length, 8, length);
    }
  }
  flat = silent;
}
function meter(points, volume) {
  const next = points && bars(points, MARKS);
  for (let i = 0; i < MARKS; i++) {
    const to = next ? Math.min(1, next[i] / volume * 1.6) ** .6 : 0, h = heights[i] + (to - heights[i]) * (to > heights[i] ? .6 : .28);
    heights[i] = h < .02 ? 0 : h;
  }
  draw();
}

/* ---------- Light on the orbit ----------
   The orbit is an ellipse of 395 x 105 units, turned by -20 degrees, around the middle of the portal. Two copies of
   the light follow it: one in front of the host for the lower half, one behind it for the upper half.
   One animation each, because every animated element costs a style calculation in every frame. */
const TURN = 16000, lights = [...portal.querySelectorAll('.radioSatellite')].map(node => {
  const front = !node.classList.contains('back'), frames = [];
  for (let i = 0; i <= 48; i++) {
    const a = i / 24 * Math.PI, x = 395 * Math.cos(a), y = 105 * Math.sin(a), low = i <= 24;
    // Percent of the light's own box, which is 48 units wide.
    const to = v => (v / .48).toFixed(1) + '%';
    frames.push({ transform: `translate(${to(x * .9397 + y * .342)}, ${to(y * .9397 - x * .342)})`, opacity: low === front ? (front ? 1 : .55) : 0 });
  }
  const run = node.animate(frames, { duration: TURN, iterations: Infinity });
  run.pause();
  run.currentTime = TURN * 150 / 360;
  return run;
});

/* ---------- When to move ---------- */
function setLive(next) {
  if (live === next) return;
  live = next;
  hifi.classList.toggle('isLive', live);
  for (const light of lights) live ? light.play() : light.pause();
}
function still() {
  setLive(false);
  pose(voice.rest());
  if (heights.some(Boolean)) { heights.fill(0); draw(); }
}
const visible = () => !document.hidden && document.body.dataset.view === 'dock';

root.slushyRadioHost = {
  // points: the reading as text parts of the player's own path, or null when the player has no signal.
  signal(points, peak) {
    if (!visible()) return still();
    if (state === 'none') load();
    if (stopped || calm.matches || hifi.dataset.state !== 'playing') return still();
    setLive(true);
    const volume = Number(dial.getAttribute('aria-valuenow')) / 100;
    pose(voice.step(points ? peak : null, volume, performance.now()));
    meter(points && volume > 0 && peak > FLOOR ? points : null, volume);
  },
  // Pause motion also stops the waveform. The briefing goes on.
  get stopped() { return stopped; },
};

function label() {
  button.setAttribute('aria-label', stopped ? 'Resume motion' : 'Pause motion');
  button.title = stopped ? 'Resume motion' : 'Pause motion';
  button.querySelector('span').textContent = stopped ? 'Resume motion' : 'Pause motion';
  hifi.classList.toggle('isStill', stopped);
}
button.onclick = () => { stopped = !stopped; label(); if (stopped) still(); };
label();
calm.addEventListener?.('change', () => { if (calm.matches) still(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) still(); });
new MutationObserver(() => {
  if (!visible()) still();
  else if (state === 'failed') state = 'none'; // one new try each time the view opens
}).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
new ResizeObserver(fit).observe(portal);
})(typeof window !== 'undefined' ? window : globalThis);
