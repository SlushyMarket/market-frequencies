/*
 * SOL Compression Sonar V14 engine for the Market Frequencies token chart.
 *
 * Source: Slushy's SOL Compression Sonar V14 (SlushyMarkets tag sonar-v14-rc1, web/app.js).
 * The indicator math, note frequencies, pulse tempo, echo timing, colours, sonar meter and
 * audio lifecycle (state listener, 750 ms bounded resume, 1500 ms retry throttle, 1500 ms
 * clock watchdog, Restore sound, context replacement on unmute) are copied from V14 without
 * changes. Only the paper trading game, rounds, survey and storage are left out, and the
 * DOM wiring is passed in by the page instead of being looked up by fixed ids.
 *
 * Works in the browser (window.SonarV14) and in Node for tests (module.exports).
 */
(function (root) {
'use strict';

const candleInterval = 520;
const strikeOffset = .020;
const audioLead = .018;
const echoCap = .370;

function trackingGap(close, range) {
  return Math.abs(close - range.price) / Math.max(1e-9, range.top - range.bottom);
}
function calculate(candles) {
  let ema = candles[0][4], atr = 0, prior = candles[0][1], streak = 0, compressed = false, releaseRange = null, reference = null;
  const closes = [], result = [];
  let pulseState = null, pulseBars = 0, pulseBias = 0, lastPulseSide = 0, outsideBars = 0;
  for (const [date, open, high, low, close] of candles) {
    const tr = Math.max(high - low, Math.abs(high - prior), Math.abs(low - prior));
    prior = close;
    closes.push(close);
    const window = closes.slice(-14), mean = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length);
    ema += (close - ema) * 2 / 15;
    atr += (tr - atr) / Math.min(closes.length, 14);
    const top = ema + 1.5 * atr, bottom = ema - 1.5 * atr;
    streak = closes.length >= 14 && mean + 2 * sd <= top && mean - 2 * sd >= bottom ? streak + 1 : 0;
    const wasCompressed = compressed;
    compressed = wasCompressed ? streak > 0 : streak >= 2;
    const release = wasCompressed && !compressed;
    // Count only completed candles with sufficient history to evaluate compression.
    // Before the first release this is a visual-only count, not a synthetic audio pulse.
    outsideBars = closes.length >= 14 && !compressed ? outsideBars + 1 : 0;
    if (release) {
      const previous = result[result.length - 1];
      releaseRange = { top: previous.top, bottom: previous.bottom, price: close };
      reference = close;
    } else if (!compressed && releaseRange) {
      reference += (close - reference) * 2 / 15;
    }
    const shift = releaseRange ? reference - releaseRange.price : 0;
    const frozen = releaseRange ? {
      top: releaseRange.top + shift, bottom: releaseRange.bottom + shift, price: reference
    } : null;
    const distance = frozen ? Math.max(0, close - frozen.top, frozen.bottom - close) / (frozen.top - frozen.bottom) : 0;
    const state = compressed ? 'compression' : frozen ? 'released' : null;
    const bias = state === 'released'
      ? Math.sign(close - reference) * Math.min(1, trackingGap(close, frozen) / .8) : 0;
    pulseBias = state === 'released' ? .76 * pulseBias + .24 * bias : 0;
    const side = state === 'released' ? Math.sign(close - reference) : 0;
    const pulseCross = side !== 0 && lastPulseSide !== 0 && side !== lastPulseSide;
    if (state !== 'released' || side !== 0) lastPulseSide = side;
    pulseBars = state ? (state === pulseState ? pulseBars + 1 : 1) : 0;
    pulseState = state;
    result.push({ date, open, close, high, low, top, bottom, compressed, release, frozen, distance, pulseState, pulseBars, pulseBias, pulseCross, outsideBars });
  }
  return result;
}

const strikes = new Map();
const strikeVoices = {
  glock: { pitch: 2, partials: [[1, 1, 37], [3.99, .31, 76], [9.02, .12, 133]] },
  wood: { pitch: 1.35, partials: [[1, 1, 72], [2.63, .42, 115], [4.16, .19, 170]] },
  metal: { pitch: 2.2, partials: [[1, 1, 46], [2.76, .65, 68], [5.43, .36, 105]] }
};
function strike(freq, voice = 'glock') {
  const key = voice + ':' + freq;
  if (strikes.has(key)) return strikes.get(key);
  const { pitch, partials } = strikeVoices[voice];
  const rate = 48000, samples = new Float32Array(4800);
  let squares = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const wave = partials.reduce((sum, [ratio, level, decay]) => sum +
      level * Math.sin(2 * Math.PI * freq * pitch * ratio * t) * Math.exp(-decay * t), 0);
    samples[i] = wave * Math.min(t / .001, 1) * Math.min((.1 - t) / .008, 1);
    squares += samples[i] ** 2;
  }
  const level = .085 / Math.sqrt(squares / samples.length);
  for (let i = 0; i < samples.length; i++) samples[i] *= level;
  const entry = { samples, rate, buffer: null };
  strikes.set(key, entry);
  return entry;
}

function pulseTempo(bar) {
  if (!bar.pulseState) return { interval: Infinity, level: 0 };
  const compressed = bar.pulseState === 'compression';
  const start = compressed ? .980 : .880, floor = compressed ? .055 : .024;
  const lastCandle = compressed ? 14 : 35;
  const age = Math.min(bar.pulseBars, lastCandle) - 1;
  const ramp = compressed ? 3 : 10;
  const curve = candles => 1 - Math.exp(-((candles / ramp) ** 1.25));
  const progress = curve(age) / curve(lastCandle - 1);
  const slowdown = compressed ? 0 : .040 * (1 - Math.abs(bar.pulseBias)) * progress * (1 - progress);
  const baseInterval = start - (start - floor) * progress + slowdown;
  const interval = bar.pulseCross ? baseInterval / .75 : baseInterval;
  return { interval, level: .06 + .94 * progress };
}
function planPulses(bar, previousState, phase, beatIndex = 0) {
  if (!bar.pulseState) return { events: [], phase: 1, state: null, beatIndex: 0 };
  const { interval } = pulseTempo(bar);
  const candleTime = candleInterval / 1000;
  const compressed = bar.pulseState === 'compression';
  const side = compressed ? 0 : Math.sign(bar.close - bar.frozen.price);
  const below = side < 0;
  const gap = index => interval * (below ? (index % 2 === 0 ? 1.23 : .77) : 1);
  const continuing = previousState === bar.pulseState;
  if (!continuing) beatIndex = 0;
  let at = continuing ? (1 - phase) * gap(beatIndex) : .048;
  const freq = compressed ? 275 : side > 0 ? 320 : below ? 235 : 280;
  const voice = compressed ? 'wood' : 'metal';
  const duration = Math.min(.055, interval * (below ? .77 : 1) * .48);
  const events = [];
  while (at < candleTime) {
    const gain = below ? (beatIndex % 2 === 0 ? .64 : .50) : .57;
    events.push({ at, freq, gain, duration, voice });
    beatIndex++;
    at += gap(beatIndex);
  }
  return { events, phase: 1 - (at - candleTime) / gap(beatIndex), state: bar.pulseState, beatIndex };
}
function delay(bar) {
  if (bar.distance === 0) {
    const { top, bottom } = bar.frozen;
    const halfWidth = (top - bottom) / 2;
    const fromCenter = halfWidth > 0 ? Math.min(1, Math.abs(bar.close - (top + bottom) / 2) / halfWidth) : 1;
    return .030 + .045 * fromCenter;
  }
  return .075 + (echoCap - .075) * Math.min(1, (1 - Math.exp(-bar.distance / 1.7)) / (1 - Math.exp(-6 / 1.7)));
}
function paletteColor(stops, position) {
  const index = Math.min(stops.length - 2, Math.floor(Math.max(0, position)));
  const fraction = Math.max(0, Math.min(1, position - index));
  return '#' + stops[index].map((channel, i) =>
    Math.round(channel + (stops[index + 1][i] - channel) * fraction).toString(16).padStart(2, '0')
  ).join('');
}
function trackingPosition(bar) {
  const gap = trackingGap(bar.close, bar.frozen);
  return Math.min(1, Math.log1p(gap) / Math.log1p(1.2));
}
const trackingPalette = [[255, 102, 188], [213, 92, 255], [137, 107, 255], [48, 239, 255]];
function trackingPaletteColor(level) {
  return paletteColor(trackingPalette, (trackingPalette.length - 1) * level);
}
function compressionColor(bars) {
  return trackingPaletteColor(Math.min(1, (bars - 1) / 9));
}
function trackingColor(bar) {
  return trackingPaletteColor(trackingPosition(bar));
}
function persistenceColor(level) {
  return trackingPaletteColor(level);
}
function echoColor(seconds) {
  if (seconds < .075) return paletteColor([[67, 219, 255], [107, 170, 255]], (seconds - .030) / .045);
  return paletteColor([[107, 170, 255], [174, 99, 255], [255, 57, 171]], 2 * (seconds - .075) / (echoCap - .075));
}
function sonarEvents(bar) {
  if (bar.compressed) {
    const fraction = Math.max(0, Math.min(1, (bar.close - bar.bottom) / (bar.top - bar.bottom)));
    const separation = Math.max(.024, Math.abs(2 * fraction - 1) * .19);
    const signedGap = (fraction <= .5 ? 1 : -1) * separation;
    const midpoint = strikeOffset + .095;
    return [
      { label: 'Lower wall', at: midpoint - signedGap / 2, freq: 395, gain: .88, color: '#55efff', wall: 'bottom' },
      { label: 'Upper wall', at: midpoint + signedGap / 2, freq: 710, gain: .78, color: '#ff79c7', wall: 'top' }
    ];
  }
  if (!bar.frozen) return [];
  const events = [{ label: 'Knock', at: strikeOffset, freq: 525, gain: 1, color: trackingColor(bar), meterPosition: trackingPosition(bar) }];
  const baseline = bar.distance === 0;
  const echoDelay = delay(bar);
  events.push({ label: 'Echo', at: strikeOffset + echoDelay, freq: 525, gain: baseline ? .32 : .43,
    color: echoColor(echoDelay), baseline });
  return events;
}
function transitionCue(bar, previous) {
  if (bar.release) return { label: 'Release chime', pitches: [880, 1174.66] };
  if (bar.compressed && previous && !previous.compressed) {
    return { label: 'Compression chime', pitches: [659.25, 493.88] };
  }
  return null;
}

/*
 * One sonar player per page. The page supplies:
 *   canvas, title, timings  sonar meter elements (V14 #waveform, #sonar-title, #timings)
 *   mute, persistence       checkboxes (V14 #mute, #persistence)
 *   isPlaying()             true while the chart replay is running
 *   onSoundControl(restore) called when "Restore sound" should be shown or hidden
 *   onWall(wall)            optional, 'top' | 'bottom' | null while a wall note sounds
 */
function createPlayer(options) {
  const waveform = options.canvas, waveCtx = waveform.getContext('2d');
  const mute = options.mute, persistence = options.persistence;
  const isPlaying = options.isPlaying;
  const onSoundControl = options.onSoundControl || (() => {});
  const onWall = options.onWall || (() => {});
  const reducedMotion = () => !!root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let audio;
  // V12: audio is recoverable independently of the replay state.
  let audioAttempt = null, audioRetryAt = 0, audioNeedsReplacement = false;
  let audioClock = null, audioClockWall = 0;
  const liveNotes = new Set();
  const activePulses = new Set();
  let pulsePhase = 1, pulseIndex = 0, lastPulseState = null, meterPulses = [];
  let meterEvents = [], meterBar = null, meterClock = null, waveFrame = 0, wallTimers = [];

  function disposeNote(source, volume) {
    liveNotes.delete(source); activePulses.delete(source);
    try { source.disconnect(); } catch {}
    try { volume.disconnect(); } catch {}
  }
  function silenceNotes() {
    for (const source of [...liveNotes]) {
      try { source.stop(); } catch {}
      if (source.cleanup) source.cleanup();
    }
  }
  function releaseNote(source) {
    // Stop queued echoes before they can leak into the next radio briefing.
    // Give a note that's already sounding a short tail to avoid a click.
    try {
      if (source.release && source.context.state === 'running') {
        source.release();
        return;
      }
      source.stop();
    } catch {}
    source.cleanup?.();
  }
  function soundWanted() { return isPlaying() && !mute.checked; }
  function soundReady() { return audio?.state === 'running' && !audioNeedsReplacement; }
  function updateSoundControl() {
    if (!isPlaying()) { onSoundControl(false); return; }
    onSoundControl(soundWanted() && !soundReady());
  }
  function resetAudioClock() { audioClock = null; audioClockWall = 0; }
  function makeAudio() {
    const Audio = root.AudioContext || root.webkitAudioContext;
    const ctx = new Audio();
    audio = ctx; audioNeedsReplacement = false; resetAudioClock();
    ctx.onstatechange = () => {
      if (audio !== ctx) return;
      if (ctx.state !== 'running') {
        silenceNotes(); resetAudioClock();
        if (ctx.state === 'closed') audioNeedsReplacement = true;
      }
      updateSoundControl();
      if (soundWanted() && !document.hidden && ctx.state !== 'running') void enableSound();
    };
    return ctx;
  }
  function replaceAudio() {
    const old = audio; silenceNotes();
    if (old) { old.onstatechange = null; try { Promise.resolve(old.close()).catch(() => {}); } catch {} }
    audio = undefined; audioNeedsReplacement = false; resetAudioClock();
    // Rebuild cached AudioBuffers for the new context; retain synthesized samples.
    for (const entry of strikes.values()) entry.buffer = null;
    return makeAudio();
  }
  function checkAudioClock() {
    if (!soundWanted() || document.hidden) return;
    if (!soundReady()) { void enableSound(); return; }
    const now = performance.now(), t = audio.currentTime;
    if (audioClock === null || t > audioClock) { audioClock = t; audioClockWall = now; return; }
    if (now - audioClockWall > 1500) { audioNeedsReplacement = true; silenceNotes(); updateSoundControl(); }
  }
  function note(at, freq, gain, duration = .1, voice = 'glock') {
    if (!soundReady()) return null;
    try { return scheduleNote(at, freq, gain, duration, voice); }
    catch (error) { audioNeedsReplacement = true; updateSoundControl(); console.warn('Sonar audio node failed', error); return null; }
  }
  function scheduleNote(at, freq, gain, duration = .1, voice = 'glock') {
    const entry = strike(freq, voice);
    if (!entry.buffer) {
      entry.buffer = audio.createBuffer(1, entry.samples.length, entry.rate);
      entry.buffer.copyToChannel(entry.samples, 0);
    }
    const source = audio.createBufferSource(), volume = audio.createGain();
    source.buffer = entry.buffer; volume.gain.value = gain;
    if (duration < .1) {
      volume.gain.setValueAtTime(gain, at);
      volume.gain.setValueAtTime(gain, at + duration - Math.min(.012, duration / 2));
      volume.gain.linearRampToValueAtTime(0, at + duration);
    }
    source.cleanup = () => disposeNote(source, volume);
    source.release = () => {
      const t = source.context.currentTime;
      if (at > t) { source.stop(); source.cleanup(); return; }
      const p = volume.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
      else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); }
      p.linearRampToValueAtTime(0, t + .012);
      source.stop(t + .013);
    };
    source.onended = source.cleanup;
    try { source.connect(volume).connect(audio.destination); liveNotes.add(source); source.start(at, 0, duration); }
    catch (error) { source.cleanup(); audioNeedsReplacement = true; updateSoundControl(); console.warn('Sonar audio scheduling failed', error); }
    return source;
  }
  function clearPulses() {
    for (const source of activePulses) releaseNote(source);
    activePulses.clear(); pulsePhase = 1; pulseIndex = 0; lastPulseState = null; meterPulses = [];
  }
  function playPulses(bar, start, audible) {
    if (!persistence.checked) return;
    const pulse = planPulses(bar, lastPulseState, pulsePhase, pulseIndex);
    pulsePhase = pulse.phase; pulseIndex = pulse.beatIndex;
    lastPulseState = pulse.state; meterPulses = pulse.events;
    if (!audible) return;
    for (const event of pulse.events) {
      const voice = note(start + event.at, event.freq, event.gain, event.duration, event.voice);
      if (voice && liveNotes.has(voice)) activePulses.add(voice);
    }
  }

  function animateWave() {
    drawWave();
    waveFrame = meterClock && meterClock() < .52 ? requestAnimationFrame(animateWave) : 0;
  }
  function drawWallSonar(width, height, elapsed) {
    const left = width * .10, right = width * .90, y = height * .49, half = height * .25;
    const span = meterBar.top - meterBar.bottom;
    const ratio = span > 0 ? Math.max(0, Math.min(1, (meterBar.close - meterBar.bottom) / span)) : .5;
    const price = left + ratio * (right - left);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    gradient.addColorStop(0, '#102e65'); gradient.addColorStop(.5, '#2b2057'); gradient.addColorStop(1, '#461c50');
    waveCtx.fillStyle = gradient;
    waveCtx.fillRect(left, y - half, right - left, half * 2);
    waveCtx.strokeStyle = '#7166a2'; waveCtx.lineWidth = 1;
    waveCtx.strokeRect(left, y - half, right - left, half * 2);
    for (let i = 1; i <= 3; i++) {
      const x = left + (right - left) * i / 4;
      waveCtx.strokeStyle = '#ffffff24'; waveCtx.beginPath();
      waveCtx.moveTo(x, y - half); waveCtx.lineTo(x, y + half); waveCtx.stroke();
    }
    for (const [i, event] of meterEvents.entries()) {
      const wall = i === 0 ? left : right, progress = elapsed - event.at;
      const active = progress >= 0 && progress < .13;
      waveCtx.save();
      waveCtx.strokeStyle = event.color; waveCtx.shadowColor = event.color;
      waveCtx.shadowBlur = active ? 17 : 5; waveCtx.lineWidth = active ? 4 : 2;
      waveCtx.beginPath(); waveCtx.moveTo(wall, y - half - 3); waveCtx.lineTo(wall, y + half + 3); waveCtx.stroke();
      if (active) {
        const x = wall + (price - wall) * progress / .13;
        const { samples, rate } = strike(event.freq);
        const age = Math.floor(progress * rate), crest = 17;
        waveCtx.globalAlpha = 1 - progress / .15;
        waveCtx.shadowBlur = 12;
        waveCtx.beginPath();
        for (let j = 0; j <= 54; j++) {
          const px = x + (i === 0 ? -1 : 1) * j / 54 * width * .23;
          const sample = samples[age - j * 9] ?? 0;
          const py = y - sample * height * .46;
          if (j === 0) waveCtx.moveTo(px, py); else waveCtx.lineTo(px, py);
        }
        waveCtx.stroke();
        for (const radius of [crest * .48, crest]) {
          waveCtx.beginPath(); waveCtx.ellipse(x, y, radius, radius * 1.35, 0, 0, Math.PI * 2); waveCtx.stroke();
        }
      }
      waveCtx.restore();
    }
    waveCtx.strokeStyle = '#bcb4ee66'; waveCtx.lineWidth = 1;
    waveCtx.beginPath(); waveCtx.moveTo(left, y); waveCtx.lineTo(right, y); waveCtx.stroke();
    waveCtx.fillStyle = '#f2eaff'; waveCtx.beginPath();
    waveCtx.moveTo(price, y - 6); waveCtx.lineTo(price + 6, y);
    waveCtx.lineTo(price, y + 6); waveCtx.lineTo(price - 6, y); waveCtx.closePath(); waveCtx.fill();
    waveCtx.textBaseline = 'middle'; waveCtx.font = '600 11px system-ui';
    waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#55efff'; waveCtx.fillText('Lower wall', left, y + half + 15);
    waveCtx.textAlign = 'right'; waveCtx.fillStyle = '#ff79c7'; waveCtx.fillText('Upper wall', right, y + half + 15);
    waveCtx.textAlign = 'center'; waveCtx.fillStyle = '#e5daff';
    const gap = Math.round(Math.abs(meterEvents[1].at - meterEvents[0].at) * 1000);
    waveCtx.fillText(gap + ' ms between replies', width / 2, y - half - 12);
  }
  function drawPersistenceReading(width, elapsed, count, level, labelY = 69, barY = 84) {
    const left = 19, right = width - 19, color = persistenceColor(level);
    waveCtx.textBaseline = 'middle'; waveCtx.font = '600 12px system-ui';
    waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#d6dff1'; waveCtx.fillText('Persistence', left, labelY);
    waveCtx.textAlign = 'right'; waveCtx.fillStyle = color; waveCtx.fillText(count + (count === 1 ? ' candle' : ' candles'), right, labelY);
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, barY, right - left, 5);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    trackingPalette.forEach((_, i) => gradient.addColorStop(i / (trackingPalette.length - 1), persistenceColor(i / (trackingPalette.length - 1))));
    const beat = meterPulses.some(p => elapsed >= p.at && elapsed < p.at + p.duration + Math.min(.018, p.duration / 2));
    const fillWidth = (right - left) * level;
    waveCtx.fillStyle = gradient; waveCtx.fillRect(left, barY - (beat ? 2 : 0), fillWidth, beat ? 9 : 5);
    if (beat) { waveCtx.fillStyle = color; waveCtx.beginPath(); waveCtx.arc(left + fillWidth, barY + 2.5, 5, 0, Math.PI * 2); waveCtx.fill(); }
  }
  function drawWave() {
    const { width, height } = waveform.getBoundingClientRect();
    if (!width || !height) return;
    const scale = root.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * scale), pixelHeight = Math.round(height * scale);
    if (waveform.width !== pixelWidth || waveform.height !== pixelHeight) {
      waveform.width = pixelWidth; waveform.height = pixelHeight;
    }
    waveCtx.setTransform(scale, 0, 0, scale, 0, 0);
    waveCtx.clearRect(0, 0, width, height);
    const elapsed = meterClock ? meterClock() : Infinity;
    const persistenceLabelY = 69, persistenceBarY = 84;
    if (meterBar?.compressed) {
      drawWallSonar(width, height - 29, elapsed);
      drawPersistenceReading(width, elapsed, meterBar.pulseBars, pulseTempo(meterBar).level, height - 18, height - 7);
      return;
    }
    if (!meterBar) return;
    if (!meterBar.frozen || meterEvents.length < 2) {
      // Prior to any confirmed release, measure the live Keltner range with
      // the original tracking palette and gap sensitivity. Do not synthesize
      // an echo or release event. Display the observed outside-compression streak.
      const left = 19, right = width - 19, center = width / 2, y = 32;
      const liveRange = { top: meterBar.top, bottom: meterBar.bottom, price: (meterBar.top + meterBar.bottom) / 2 };
      const gap = trackingGap(meterBar.close, liveRange);
      const level = trackingPosition({ close: meterBar.close, frozen: liveRange });
      const color = trackingPaletteColor(level), marker = left + level * (right - left);
      const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
      trackingPalette.forEach((_, i) => gradient.addColorStop(i / (trackingPalette.length - 1), trackingPaletteColor(i / (trackingPalette.length - 1))));
      waveCtx.textBaseline = 'middle'; waveCtx.font = '600 12px system-ui';
      waveCtx.textAlign = 'left'; waveCtx.fillStyle = '#d6dff1'; waveCtx.fillText('Live price gap', left, 15);
      waveCtx.textAlign = 'right'; waveCtx.fillStyle = color; waveCtx.fillText((gap * 100).toFixed(1) + '% of range', right, 15);
      waveCtx.fillStyle = gradient; waveCtx.fillRect(left, y - 4, right - left, 8);
      waveCtx.fillStyle = color; waveCtx.strokeStyle = '#eef3ff'; waveCtx.lineWidth = 2;
      waveCtx.beginPath(); waveCtx.arc(marker, y, 5.5, 0, Math.PI * 2); waveCtx.fill(); waveCtx.stroke();
      waveCtx.font = '11px system-ui'; waveCtx.fillStyle = '#afbed5'; waveCtx.textAlign = 'left'; waveCtx.fillText('Near center', left, 49); waveCtx.textAlign = 'right'; waveCtx.fillText('Far from center', right, 49);
      const side = meterBar.close > liveRange.price ? 'Above center' : meterBar.close < liveRange.price ? 'Below center' : 'On center';
      waveCtx.textAlign = 'center'; waveCtx.fillText(side, center, 49, width * .36);
      const count = meterBar.outsideBars;
      // Use the released-state visual ramp only for the displayed age; no sound is triggered.
      const visualLevel = count ? pulseTempo({ pulseState: 'released', pulseBars: count, pulseBias: 0, pulseCross: false }).level : 0;
      drawPersistenceReading(width, elapsed, count, visualLevel, persistenceLabelY, persistenceBarY);
      return;
    }

    const [knock, echo] = meterEvents;
    const left = 19, right = width - 19, center = width / 2;
    const side = Math.sign(meterBar.close - meterBar.frozen.price);
    const marker = center + side * knock.meterPosition * (right - center);
    const y = 32;
    const echoMs = Math.round((echo.at - knock.at) * 1000);
    const label = (text, x, y, align, color = '#d6dff1', size = 12) => {
      waveCtx.textAlign = align; waveCtx.textBaseline = 'middle';
      waveCtx.font = '600 ' + size + 'px system-ui';
      waveCtx.fillStyle = color; waveCtx.fillText(text, x, y);
    };
    const circle = (x, y, radius, color) => {
      waveCtx.fillStyle = color; waveCtx.beginPath();
      waveCtx.arc(x, y, radius, 0, 2 * Math.PI); waveCtx.fill();
    };

    label('Price gap', left, 13, 'left');
    label(echoMs + ' ms echo', right, 13, 'right', echo.color, 13);
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, y - 1, right - left, 2);
    waveCtx.fillStyle = knock.color;
    waveCtx.fillRect(Math.min(center, marker), y - 1, Math.abs(marker - center), 2);
    waveCtx.fillStyle = '#a4b6d4'; waveCtx.fillRect(center - 1, y - 6, 2, 12);
    circle(marker, y, 4, knock.color);
    for (const [event, x] of [[knock, center], [echo, marker]]) {
      const age = elapsed - event.at;
      if (age < 0 || age >= .12) continue;
      waveCtx.strokeStyle = event.color; waveCtx.globalAlpha = 1 - age / .12;
      waveCtx.lineWidth = 2; waveCtx.beginPath();
      waveCtx.arc(x, y, 6 + age * 48, 0, Math.PI * 2); waveCtx.stroke();
      waveCtx.globalAlpha = 1;
    }
    label('Below', left, 49, 'left', '#afbed5', 11);
    label('On the line', center, 49, 'center', '#afbed5', 11);
    label('Above', right, 49, 'right', '#afbed5', 11);

    const bars = meterBar.pulseBars;
    const { level } = pulseTempo(meterBar);
    const color = persistenceColor(level);
    const beat = meterPulses.some(pulse => elapsed >= pulse.at && elapsed < pulse.at + pulse.duration + Math.min(.018, pulse.duration / 2));
    label('Persistence', left, persistenceLabelY, 'left');
    label(bars + (bars === 1 ? ' candle' : ' candles'), right, persistenceLabelY, 'right', color);
    const barY = persistenceBarY, fillWidth = (right - left) * level;
    waveCtx.fillStyle = '#293553'; waveCtx.fillRect(left, barY, right - left, 5);
    const gradient = waveCtx.createLinearGradient(left, 0, right, 0);
    for (let i = 0; i < trackingPalette.length; i++) {
      const stop = i / (trackingPalette.length - 1);
      gradient.addColorStop(stop, persistenceColor(stop));
    }
    waveCtx.fillStyle = gradient;
    waveCtx.fillRect(left, barY - (beat ? 2 : 0), fillWidth, beat ? 9 : 5);
    if (beat) circle(left + fillWidth, barY + 2.5, 5, color);
  }

  function renderSonar(bar, play = false, previous = null) {
    const events = sonarEvents(bar), timing = options.timings;
    timing.replaceChildren();
    if (play) checkAudioClock();
    const audible = play && !mute.checked && soundReady();
    const lead = audioLead, start = audible ? audio.currentTime + lead : 0;
    const visualStart = performance.now() / 1000 + lead;
    meterEvents = events; meterBar = bar;
    options.title.textContent = bar.compressed ? 'Two-wall sonar' : bar.frozen ? 'Breakout sonar' : 'Outside compression · live sonar';
    waveform.setAttribute('aria-label', bar.compressed ? 'Sonar chamber with price, two walls, and compression persistence' : bar.frozen ? 'Breakout sonar showing price relative to the line, echo delay, and persistence' : 'Live price gap from the Keltner center, as a percentage of the range; consecutive completed candles outside compression before the first release');
    const ctxAtStart = audio;
    meterClock = play ? () => audible && audio === ctxAtStart && soundReady() ? ctxAtStart.currentTime - start : performance.now() / 1000 - visualStart : null;
    cancelAnimationFrame(waveFrame); waveFrame = 0;
    meterPulses = [];
    if (play) playPulses(bar, start, audible);
    drawWave();
    // Reduced motion: the meter is drawn once per candle without the animated rings.
    if (play && events.length && !reducedMotion()) waveFrame = requestAnimationFrame(animateWave);
    function playEvent(event) {
      if (audible) note(start + event.at, event.freq, event.gain);
    }
    const cue = transitionCue(bar, previous);
    if (cue) {
      const label = document.createElement('span');
      label.style.color = bar.release ? '#ff66bc' : '#d5bfff';
      label.textContent = cue.label;
      if (play) label.classList.add('chime-flash');
      timing.append(label);
      cue.pitches.forEach((freq, i) => playEvent({ freq, at: i * .036, gain: .47 }));
    }
    for (const event of events) {
      playEvent(event);
      if (play && event.wall) {
        wallTimers.push(setTimeout(() => onWall(event.wall), (lead + event.at) * 1000));
      }
    }
    if (play && bar.compressed) wallTimers.push(setTimeout(() => onWall(null), 320));
  }

  function enableSound(gesture = false) {
    if (!soundWanted() || (!gesture && document.hidden)) return Promise.resolve(false);
    if (soundReady()) return Promise.resolve(true);
    if (audioAttempt && !gesture) return audioAttempt.promise;
    if (!gesture && performance.now() < audioRetryAt) return Promise.resolve(false);
    // A fresh trusted click can supersede a stalled resume, but background events cannot.
    if (audioAttempt && gesture && audioAttempt.gesture && !audioNeedsReplacement) return audioAttempt.promise;
    if (!gesture && (!audio || audioNeedsReplacement || audio.state === 'closed')) {
      updateSoundControl(); return Promise.resolve(false);
    }
    const attempt = { gesture }; audioAttempt = attempt; audioRetryAt = performance.now() + 1500;
    let ctx, resume;
    try {
      ctx = !audio ? makeAudio() : audioNeedsReplacement || audio.state === 'closed' ? replaceAudio() : audio;
      resume = ctx.resume(); // called synchronously inside the user gesture when required by Safari
    } catch (error) { resume = Promise.reject(error); }
    let timeout;
    attempt.promise = Promise.race([
      Promise.resolve(resume).then(() => ctx?.state === 'running', () => false),
      new Promise(resolve => { timeout = setTimeout(() => resolve(false), 750); })
    ]).then(ok => {
      clearTimeout(timeout);
      if (audioAttempt !== attempt) return false;
      audioAttempt = null;
      if (ok && audio === ctx) { audioNeedsReplacement = false; resetAudioClock(); }
      else if (gesture && audio === ctx && !soundReady()) audioNeedsReplacement = true;
      updateSoundControl(); return !!ok;
    });
    return attempt.promise;
  }
  function recoverForeground() {
    if (!document.hidden && soundWanted()) { resetAudioClock(); void enableSound(); updateSoundControl(); }
  }
  function stop() {
    for (const source of [...liveNotes]) if (!activePulses.has(source)) releaseNote(source);
    clearPulses();
    wallTimers.forEach(clearTimeout); wallTimers = []; onWall(null);
    cancelAnimationFrame(waveFrame); waveFrame = 0; meterClock = null;
    drawWave(); updateSoundControl();
  }
  function beforeCandle() {
    wallTimers.forEach(clearTimeout); wallTimers = []; onWall(null);
  }
  function reset() {
    stop(); meterEvents = []; meterBar = null; drawWave();
  }

  mute.addEventListener('change', () => {
    clearPulses();
    if (mute.checked) silenceNotes();
    else if (isPlaying()) {
      // Explicit mute/unmute also repairs a context that reports running but is silent.
      if (audio) audioNeedsReplacement = true;
      void enableSound(true);
    }
    updateSoundControl();
  });
  document.addEventListener('visibilitychange', recoverForeground);
  root.addEventListener('pageshow', recoverForeground);
  root.addEventListener('focus', recoverForeground);
  if (root.ResizeObserver) new ResizeObserver(drawWave).observe(waveform);

  return {
    render: renderSonar, enableSound, soundReady, soundWanted, updateSoundControl,
    stop, reset, beforeCandle, redraw: drawWave,
    // Test hook: which context is in use and whether a replacement is pending.
    debug: () => ({ state: audio?.state ?? 'none', needsReplacement: audioNeedsReplacement, liveNotes: liveNotes.size })
  };
}

const SonarV14 = {
  candleInterval, strikeOffset, audioLead, echoCap,
  trackingGap, calculate, strike, pulseTempo, planPulses, delay, paletteColor,
  trackingPosition, trackingPalette, trackingPaletteColor, compressionColor, trackingColor,
  persistenceColor, echoColor, sonarEvents, transitionCue, createPlayer
};
if (typeof module === 'object' && module.exports) module.exports = SonarV14;
else root.SonarV14 = SonarV14;
})(typeof window !== 'undefined' ? window : globalThis);
