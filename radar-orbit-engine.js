/*
 * Orbit motion for the Discovery Radar. Pure calculations: no DOM, no timers, no market data.
 * radar-orbit.js draws the result; test/radar-orbit-engine.test.mjs checks it.
 *
 * Why tokens never collide: the outer lane has two more slots than the inner lane, both counts are
 * even, and the orbit periods have the same ratio as the slot counts. With that resonance an inner
 * token can only pass an outer token at two opposite points, and those two points are the far ends
 * of the ellipses, where the lanes are furthest apart. solve() then measures the real distances for
 * the given area and picks the largest bubbles that keep them, including the room that the personal
 * drift of each token and a held token need.
 *
 * Position and speed are decoration. They do not represent any market value.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.mfOrbitEngine = api;
})(globalThis, () => {
  'use strict';
  const TAU = Math.PI * 2, RAD = Math.PI / 180;
  const OUTER_PERIOD = 138, RING_PERIOD = 112;   // seconds for one lap
  // Radius of a selected bubble with its ring, in bubble diameters. Two lanes leave room to grow it.
  const RING = { panorama: 0.66, ring: 0.6 };
  const CORE = 0.56;          // radius of the energy ring around SOL, in SOL diameters
  const HOVER = 1.04;         // a hovered bubble grows by this factor
  const SWAY = 0.012;         // personal radius drift, as a share of the radius
  // Personal angle drift. A single ring adds a slow wave, so neighbours move apart and together
  // while the distance between them stays predictable.
  const DRIFT = { panorama: 4 * RAD, ring: 1.2 * RAD }, WAVE = 5.5 * RAD, WAVE_PERIOD = 47;
  const MIN_LAG = 2.5 * RAD, MAX_LAG = 16 * RAD;   // how far a held token may fall behind
  const EDGE = 5;             // free pixels along the border
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Stable numbers per token, so an orbit looks the same after a reload or a data refresh.
  function seeded(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822519);
      h = Math.imul(h ^ (h >>> 13), 3266489917);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }

  function slotPlan(count) {
    let inner = 2;
    while (inner * 2 + 2 < count) inner += 2;
    return { inner, outer: inner + 2 };
  }

  function point(lane, angle, reach, out) {
    // "even" spreads the tokens of a single ring by distance along the line instead of by angle.
    const a = lane.even ? angle + lane.even * Math.sin(2 * angle) : angle;
    const x = lane.rx * Math.cos(a) * reach, y = lane.ry * Math.sin(a) * reach;
    out.x = x * lane.cos - y * lane.sin;
    out.y = x * lane.sin + y * lane.cos;
    return out;
  }
  function makeLane(rx, ry, tilt, slots, period, phase, even = 0) {
    return { rx, ry, tilt, cos: Math.cos(tilt), sin: Math.sin(tilt), slots, period, phase, even };
  }
  const extentX = (l) => Math.hypot(l.rx * l.cos, l.ry * l.sin);
  const extentY = (l) => Math.hypot(l.rx * l.sin, l.ry * l.cos);

  const A = { x: 0, y: 0 }, B = { x: 0, y: 0 };
  // Two bubbles need room for one selection ring and one hovered bubble between them.
  const pairNeed = (kind, d) => d * (RING[kind] + HOVER / 2) + 3;
  const sunNeed = (kind, d, sun) => sun * CORE + d * RING[kind] + 3;

  // Smallest free distance between two bubbles of the same lane, less what they need.
  function sameLane(kind, lane, d, slack) {
    if (lane.slots < 2) return Infinity;
    const gap = TAU / lane.slots - slack;
    let best = Infinity;
    if (gap <= 0) return -Infinity;
    for (let i = 0; i < 24; i++) {         // an ellipse looks the same after half a turn
      const t = Math.PI * i / 24;
      point(lane, t, 1, A); point(lane, t + gap, 1, B);
      best = Math.min(best, Math.hypot(A.x - B.x, A.y - B.y) - SWAY * (Math.hypot(A.x, A.y) + Math.hypot(B.x, B.y)));
    }
    return best - pairNeed(kind, d);
  }
  // Smallest free distance between the lanes for every meeting the resonance allows.
  function crossLane(kind, outer, inner, d, lag, drift) {
    const k = outer.slots / inner.slots, spacing = TAU / inner.slots, base = inner.phase - k * outer.phase;
    const late = k * (lag + drift) + drift, early = lag + drift + k * drift;
    const need = pairNeed(kind, d);
    let best = Infinity;
    for (let i = 0; i < 45; i++) {         // both lanes look the same after half a turn
      const t = Math.PI * i / 45;
      point(outer, t, 1, A);
      const ra = SWAY * Math.hypot(A.x, A.y);
      for (let q = 0; q < inner.slots; q++) for (let s = 0; s < 5; s++) {
        const c = base + spacing * q - early + (early + late) * s / 4;
        point(inner, k * t + c, 1, B);
        const free = Math.hypot(A.x - B.x, A.y - B.y) - ra - SWAY * Math.hypot(B.x, B.y);
        if (free < best) { best = free; if (best < need) return best - need; }
      }
    }
    return best - need;
  }
  function sunGap(kind, lane, d, sun) {
    let best = Infinity;
    for (let i = 0; i < 24; i++) {
      point(lane, Math.PI * i / 24, 1 - SWAY, A);
      best = Math.min(best, Math.hypot(A.x, A.y));
    }
    return best - sunNeed(kind, d, sun);
  }

  // Largest change of the distance between two neighbours of one lane, as an angle.
  const slackOf = (kind, lag, slots) => lag + 2 * DRIFT[kind] + (kind === 'ring' ? 2 * WAVE * Math.sin(Math.PI / slots) : 0);
  function safe(kind, lanes, d, lag) {
    const [outer, inner] = lanes;
    return sameLane(kind, outer, d, slackOf(kind, lag, outer.slots)) >= 0 &&
      (!inner || sameLane(kind, inner, d, slackOf(kind, lag, inner.slots)) >= 0 && crossLane(kind, outer, inner, d, lag, DRIFT[kind]) >= 0);
  }

  // Lanes for one bubble size, or null when that size does not fit.
  function lanesFor(kind, w, h, count, d, sun) {
    const wide = w >= h, border = d * RING[kind] + EDGE;
    const halfW = (w / 2 - border) / (1 + SWAY), halfH = (h / 2 - border) / (1 + SWAY);
    if (halfW <= 0 || halfH <= 0) return null;
    const fit = (rx, ry, tilt) => {      // keep the tilted ellipse inside the area
      for (let i = 0; i < 6; i++) {
        const l = { rx, ry, cos: Math.cos(tilt), sin: Math.sin(tilt) };
        rx *= Math.min(1, halfW / extentX(l)); ry *= Math.min(1, halfH / extentY(l));
      }
      return [rx, ry];
    };
    if (kind === 'ring') {
      const [rx, ry] = fit(halfW, halfH, 0);
      const lane = makeLane(rx, ry, 0, count, RING_PERIOD, -Math.PI / 2, (rx - ry) / (rx + ry) / 2);
      return sunGap(kind, lane, d, sun) >= 0 && safe(kind, [lane], d, MIN_LAG) ? [lane] : null;
    }
    const plan = slotPlan(count), k = plan.outer / plan.inner, sign = wide ? -1 : 1;
    const flat = clamp((wide ? w / h : h / w) - 1, 0, 1);  // 0 for a square area, 1 for a panorama
    const tilt = sign * (3.8 * flat + 1) * RAD;
    // On a very tall or wide area a full ellipse would look empty, so the short side is limited.
    const long = wide ? halfW : halfH, short = Math.min(wide ? halfH : halfW, long * .62);
    const outer = makeLane(...(wide ? fit(long, short, tilt) : fit(short, long, tilt)), tilt, plan.outer, OUTER_PERIOD, 0);
    if (sunGap(kind, outer, d, sun) < 0) return null;
    const outerLong = wide ? outer.rx : outer.ry, outerShort = wide ? outer.ry : outer.rx;
    const innerShort = Math.min(outerShort * 1.02, Math.max(sunNeed(kind, d, sun) / (1 - SWAY) * 1.03, outerShort * .6));
    // The lanes meet on the long axis. The small shift makes up for the opposite tilts.
    const meet = (wide ? 0 : Math.PI / 2) * (1 - k);
    for (const share of [.67, .62, .72]) for (const shift of [-14, -20, -8, 0]) {
      const lane = wide ? fit(outerLong * share, innerShort, -tilt) : fit(innerShort, outerLong * share, -tilt);
      const inner = makeLane(...lane, -tilt, plan.inner, OUTER_PERIOD * plan.inner / plan.outer, meet - sign * shift * RAD * flat);
      if (sunGap(kind, inner, d, sun) >= 0 && safe(kind, [outer, inner], d, MIN_LAG)) return [outer, inner];
    }
    return null;
  }

  function largest(kind, w, h, count, ratio, cap, floor) {
    let lo = floor, hi = cap, found = null;
    for (let i = 0; i < 7; i++) {
      const d = i === 0 ? hi : (lo + hi) / 2;
      const lanes = lanesFor(kind, w, h, count, d, d * ratio);
      if (lanes) { found = { kind, bubble: d, sun: d * ratio, lanes }; lo = d; if (!i) break; } else hi = d;
    }
    return found;
  }

  // The largest layout for this area. SOL gets smaller first when the area is small.
  function solve(width, height, count) {
    const w = Math.max(1, width), h = Math.max(1, height), n = Math.max(1, count);
    const long = Math.max(w, h), short = Math.min(w, h), cap = Math.min(158, long * .06 + 40, short * .3);
    // Two lanes need a long side to pass on. A squarer area gets one lane.
    const kinds = long / short > 1.45 ? ['panorama', 'ring'] : ['ring', 'panorama'];
    let best = null;
    for (const ratio of [2.25, 2, 1.75]) {
      let next = largest(kinds[0], w, h, n, ratio, cap, 0);
      if (!next || next.bubble < 56 && kinds[0] === 'panorama') {
        const other = largest(kinds[1], w, h, n, ratio, cap, next ? next.bubble * 1.12 : 0);
        if (other) next = other;
      }
      if (next && (!best || next.bubble > best.bubble * 1.05)) best = next;
      if (best && best.bubble >= 66) break;
    }
    if (!best) {
      // An area that is too small for any safe orbit, for example while the page is being laid out.
      const d = short * .1, r = short * .36;
      return { kind: 'ring', width: w, height: h, bubble: d, sun: d * 1.7, lag: 0, drift: 0, wave: 0, tight: true,
        lanes: [makeLane(r, r, 0, n, RING_PERIOD, -Math.PI / 2)] };
    }
    // Use the room that is left to let a held token wait longer before the others slow down.
    let lag = MIN_LAG;
    for (let i = 1; i <= 6; i++) {
      const next = MIN_LAG + (MAX_LAG - MIN_LAG) * i / 6;
      if (!safe(best.kind, best.lanes, best.bubble, next)) break;
      lag = next;
    }
    return { ...best, width: w, height: h, lag, drift: DRIFT[best.kind], wave: best.kind === 'ring' ? WAVE : 0, tight: false };
  }

  // Which slot each token gets. Tokens that already have a valid slot keep it.
  function assign(names, plan, previous) {
    const lanes = plan.lanes, slots = [];
    if (lanes.length === 1) for (let s = 0; s < lanes[0].slots; s++) slots.push([0, s]);
    else {
      // Alternate the lanes so the first tokens are already spread over the whole orbit.
      const [outer, inner] = lanes;
      for (let i = 0; i < outer.slots; i++) {
        slots.push([0, (i * 2) % outer.slots + (i * 2 >= outer.slots ? 1 : 0)]);
        if (i < inner.slots) slots.push([1, (i * 2) % inner.slots + (i * 2 >= inner.slots ? 1 : 0)]);
      }
    }
    const key = ([l, s]) => l + ':' + s, free = new Map(slots.map((s) => [key(s), s])), result = new Map();
    for (const name of names) {
      const old = previous?.get(name);
      if (old && free.has(key(old))) { result.set(name, old); free.delete(key(old)); }
    }
    for (const name of names) if (!result.has(name)) {
      const [id, slot] = free.entries().next().value;
      result.set(name, slot); free.delete(id);
    }
    return result;
  }

  function create({ names, width, height, start = 0 }) {
    let layout = solve(width, height, names.length), clock = start, pace = 1, slots = null;
    const tokens = new Map();
    let list = [];

    function person(name) {
      const r = seeded(name);
      return { name, lane: 0, slot: 0, angle: 0, velocity: 0, late: 0, rate: 1, held: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, depth: 0,
        driftPeriod: 38 + 30 * r(), driftPhase: TAU * r(), driftSize: .65 + .35 * r(),
        swayPeriod: 23 + 21 * r(), swayPhase: TAU * r(), breathPhase: TAU * r() };
    }
    function place(t, dt) {
      const lane = layout.lanes[t.lane];
      const before = t.angle;
      t.angle = lane.phase + TAU * (clock / lane.period + t.slot / lane.slots) + t.late +
        layout.drift * t.driftSize * Math.sin(TAU * clock / t.driftPeriod + t.driftPhase) +
        layout.wave * Math.sin(TAU * (clock / WAVE_PERIOD + t.slot / lane.slots));
      const reach = 1 + SWAY * Math.sin(TAU * clock / t.swayPeriod + t.swayPhase);
      point(lane, t.angle, reach, A);
      t.px = t.x; t.py = t.y;
      t.x = layout.width / 2 + A.x; t.y = layout.height / 2 + A.y;
      t.depth = clamp(.5 + A.y / (2 * Math.max(1, extentY(lane))), 0, 1);
      if (dt > 0) { t.velocity = (t.angle - before) / dt; t.vx = (t.x - t.px) / dt; t.vy = (t.y - t.py) / dt; }
    }
    // Direction of travel without waiting for a frame, so trails are right in a paused scene.
    function aim(t) {
      const lane = layout.lanes[t.lane], w = TAU / lane.period;
      point(lane, t.angle - .01, 1, A); point(lane, t.angle + .01, 1, B);
      t.velocity = w; t.vx = (B.x - A.x) / .02 * w; t.vy = (B.y - A.y) / .02 * w;
    }
    function arrange() {
      slots = assign(names, layout, slots);
      list = names.map((name) => {
        const t = tokens.get(name) || person(name);
        [t.lane, t.slot] = slots.get(name);
        t.late = clamp(t.late, -layout.lag, 0);
        tokens.set(name, t);
        return t;
      });
      for (const name of [...tokens.keys()]) if (!names.includes(name)) tokens.delete(name);
      for (const t of list) { place(t, 0); t.px = t.x; t.py = t.y; aim(t); }
    }
    arrange();

    return {
      get layout() { return layout; },
      get clock() { return clock; },
      get pace() { return pace; },
      get tokens() { return list; },
      token: (name) => tokens.get(name),
      // A place on a lane, for ornaments that follow the lines.
      at(index, angle, out) {
        point(layout.lanes[index], angle, 1, out);
        out.x += layout.width / 2; out.y += layout.height / 2;
        return out;
      },
      resize(w, h) {
        if (Math.abs(w - layout.width) < .5 && Math.abs(h - layout.height) < .5) return false;
        const kind = layout.kind + layout.lanes.map((l) => l.slots);
        layout = solve(w, h, names.length);
        if (kind !== layout.kind + layout.lanes.map((l) => l.slots)) slots = null;
        arrange();
        return true;
      },
      setNames(next) {
        if (next.length === names.length && next.every((n, i) => n === names[i])) return false;
        names = [...next];
        const kind = layout.kind + layout.lanes.map((l) => l.slots);
        layout = solve(layout.width, layout.height, names.length);
        if (kind !== layout.kind + layout.lanes.map((l) => l.slots)) slots = null;
        arrange();
        return true;
      },
      hold(name, on) { const t = tokens.get(name); if (t) t.held = !!on; },
      // Advance by real seconds. The result does not depend on the frame rate.
      step(seconds) {
        let left = clamp(seconds, 0, .25);
        while (left > 1e-6) {
          const dt = Math.min(left, 1 / 60); left -= dt;
          // The whole orbit eases to a stop before a held token would come too close to another one.
          let room = 1;
          for (const t of list) if (t.held && layout.lag > 0) room = Math.min(room, clamp((layout.lag + t.late) / (layout.lag * .4), 0, 1));
          if (layout.lag <= 0 && list.some((t) => t.held)) room = 0;
          const target = room * room * (3 - 2 * room);
          pace += (target - pace) * (1 - Math.exp(-dt / .12));
          if (target < pace) pace = Math.min(pace, Math.max(target, room));
          clock += dt * pace;
          for (const t of list) {
            const w = TAU / layout.lanes[t.lane].period;
            t.rate += ((t.held ? 0 : 1) - t.rate) * (1 - Math.exp(-dt / .09));
            const driftRate = layout.drift * t.driftSize * TAU / t.driftPeriod * Math.cos(TAU * clock / t.driftPeriod + t.driftPhase) +
              layout.wave * TAU / WAVE_PERIOD * Math.cos(TAU * (clock / WAVE_PERIOD + t.slot / layout.lanes[t.lane].slots));
            // A held token keeps its place while the schedule moves on; later it gains on it slowly.
            t.late -= (w + driftRate) * pace * dt * (1 - t.rate);
            if (!t.held && t.late < 0) t.late = Math.min(0, t.late + Math.min(w * .7, -t.late * .6 + w * .04) * dt * t.rate);
            t.late = clamp(t.late, -layout.lag, 0);
            place(t, dt);
          }
        }
      },
      // Smallest free space right now, for tests and measurements.
      clearance() {
        let pair = Infinity, sun = Infinity, edge = Infinity;
        const d = layout.bubble;
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          sun = Math.min(sun, Math.hypot(a.x - layout.width / 2, a.y - layout.height / 2) - d / 2 - layout.sun / 2);
          edge = Math.min(edge, a.x - d / 2, a.y - d / 2, layout.width - a.x - d / 2, layout.height - a.y - d / 2);
          for (let j = i + 1; j < list.length; j++) pair = Math.min(pair, Math.hypot(a.x - list[j].x, a.y - list[j].y) - d);
        }
        return { pair, sun, edge };
      },
    };
  }

  return { create, solve, slotPlan, seeded, RING, CORE, HOVER };
});
