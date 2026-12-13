import type {ThemeName} from '../../types.js';
import {TAU, band, clamp, fract, grid, hash, kick, sceneColors, seconds, smooth, tri, type Builder} from './cell-canvas.js';
import {lumen, rgb} from './fine-canvas.js';

// Light drawn as line: every stroke is set in braille dots, eight to a cell, and only its glow is left to the cell behind it.
const wave = (s: number, t: number): number => (
  Math.sin(s * 6.3 + t * 5.1) * 0.55 + Math.sin(s * 14.7 - t * 8.3) * 0.28 + Math.sin(s * 29 + t * 13.7) * 0.17
) * (0.45 + 0.55 * kick(t));
const stage = (width: number, height: number, theme: ThemeName, aura?: number) => {
  const g = grid(width, height, theme), L = lumen(g, theme === 'mono', aura);
  const fans: number[] = [];
  /** A hue either side of the accent, for a turn in [-1, 1]. */
  const hue = (turn: number): number => fans[Math.round(clamp(turn * 0.5 + 0.5) * 32)] ??= rgb(g.paint.fan(Math.round(clamp(turn * 0.5 + 0.5) * 32) / 16 - 1));
  const R = Math.max(1, L.dh * 0.47);
  return {g, L, hue, cx: L.dw / 2 - 0.5, cy: L.dh / 2 - 0.5, R, wide: clamp(L.dw / L.dh / 1.6, 1, 1.8)};
};

// Classic 1999 Winamp "Geiss" feedback swirl: each echo of the audio ring is frozen as it was born, then zooms and twists away from the core.
const geissVortex: Builder = (pulse, width, height, theme) => {
  const {g, L, hue, cx, cy, R, wide} = stage(width, height, theme);
  const t = seconds(pulse), echoes = 10, rate = 1.3, segs = Math.max(48, Math.round(R * 7));
  for (let streak = 0; streak < 150; streak++) {
    const phase = fract(hash(streak, 1) + t * (0.12 + 0.1 * hash(streak, 2))), tint = hue(tri(hash(streak, 3) + t * 0.03) * 2 - 1);
    for (let tail = 0; tail < 4; tail++) {
      const p = phase - tail * 0.012, r = R * 1.7 * p ** 1.7, a = hash(streak, 4) * TAU + p * 2.6 + t * 0.12;
      if (p > 0) L.dot(cx + Math.cos(a) * r * wide, cy + Math.sin(a) * r, tint, 0.5 * Math.sin(Math.PI * clamp(p)) * (1 - tail * 0.22));
    }
  }
  for (let k = echoes - 1; k >= 0; k--) {
    const age = k + fract(t * rate), born = t - age / rate, id = Math.floor(t * rate) - k;
    const scale = R * 0.17 * 1.3 ** age, twist = age * 0.21 * Math.sin(born * 0.35) + born * 0.3;
    const strength = smooth(age * 1.5) * (1 - age / echoes) ** 0.6, tint = hue(tri(id * 0.083) * 2 - 1);
    let px = 0, py = 0;
    for (let i = 0; i <= segs; i++) {
      const a = i / segs * TAU, rad = scale * (0.8 + 0.3 * band(5 + 2 * Math.sin(a * 2) + Math.cos(a * 3), born) + 0.16 * Math.sin(a * 4 + born * 4));
      const x = cx + Math.cos(a + twist) * rad * wide, y = cy + Math.sin(a + twist) * rad;
      if (i > 0) L.line(px, py, x, y, tint, strength);
      px = x; py = y;
    }
  }
  for (let ray = 0; ray < 24; ray++) L.shine(cx + Math.cos(ray) * (ray % 5) * 0.8, cy + Math.sin(ray) * (ray % 5) * 0.8, hue(0), 0.1 + 0.08 * kick(t));
  L.flush();
  return g.finish();
};

// Classic Winamp AVS parametric superscope morphing between four presets, the last few sweeps still fading on the phosphor.
const avsSuperscope: Builder = (pulse, width, height, theme) => {
  const {g, L, hue, cx, cy, R, wide} = stage(width, height, theme);
  const t = seconds(pulse);
  const presetAt = (idx: number, f: number, tk: number): [number, number] => {
    const a = f * TAU, mod = 0.25 * wave(f * 2 - 1, tk);
    switch (idx % 4) {
      case 0: { const r = (0.55 + 0.35 * Math.cos(a * 5 + tk * 1.5) + mod * 0.6) * (0.85 + 0.2 * kick(tk)); return [Math.cos(a + tk * 0.4) * r, Math.sin(a + tk * 0.4) * r]; }
      case 1: { const r = (0.3 + 0.62 * f) * (0.78 + 0.26 * Math.sin(a * 7 - tk * 4) + mod * 0.4); return [Math.cos(a * 3 + tk * 0.9) * r, Math.sin(a * 3 + tk * 0.9) * r]; }
      case 2: { const r = (Math.exp(Math.cos(a)) - 2 * Math.cos(4 * a)) * 0.24 + mod * 0.35; return [Math.sin(a + tk * 0.5) * r, Math.cos(a + tk * 0.5) * r]; }
      default: return [Math.sin(a * 3 + tk * 1.2) * (0.78 + mod * 0.4), Math.sin(a * 4 - tk * 0.9) * (0.78 - mod * 0.4)];
    }
  };
  const stageAt = t / 5, from = Math.floor(stageAt), morph = smooth((fract(stageAt) - 0.6) / 0.4), pts = Math.max(120, Math.round(R * 14));
  for (let k = 4; k >= 0; k--) {
    const tk = t - k * 0.07, strength = k === 0 ? 1 : 0.55 * 0.7 ** k;
    let px = 0, py = 0;
    for (let i = 0; i <= pts; i++) {
      const f = i / pts, [u0, v0] = presetAt(from, f, tk), [u1, v1] = presetAt(from + 1, f, tk);
      const x = cx + (u0 + (u1 - u0) * morph) * R * wide, y = cy + (v0 + (v1 - v0) * morph) * R;
      if (i > 0) L.line(px, py, x, y, hue(tri(f * 2 + tk * 0.08 + k * 0.05) * 2 - 1), strength);
      px = x; py = y;
    }
  }
  L.flush();
  return g.finish();
};

// Each new slice of spectrum lands in front and pushes the older ones to the horizon; nearer ridges hide what is behind them.
const ridgeline: Builder = (pulse, width, height, theme) => {
  const {g, L, hue} = stage(width, height, theme, 0.04);
  const t = seconds(pulse), lines = Math.max(3, Math.min(30, Math.floor(L.dh * 0.42))), drift = fract(t * 0.9);
  const horizon = new Float32Array(L.dw).fill(L.dh);
  // Nearest first: a ridge is only drawn where it rises above everything already in front of it.
  for (let k = 0; k < lines; k++) {
    const depth = (k + drift) / lines, scale = 1 / (1 + depth * 1.5), base = L.dh * (0.97 - 0.72 * depth ** 0.75);
    const born = t - (k + drift) / 0.9 * 0.24, strength = (1 - depth) ** 0.8 * smooth((lines - k - drift) / 2) * (k === 0 ? smooth(drift * 3 + 0.2) : 1);
    const tint = hue(0.9 - depth * 1.6);
    let previous: number | undefined;
    for (let x = 0; x < L.dw; x++) {
      const xn = (x / Math.max(1, L.dw - 1) * 2 - 1) / scale * 0.8;
      if (Math.abs(xn) > 1.35) { previous = undefined; continue; }
      const ridge = clamp(0.5 + 0.3 * Math.sin(xn * 8 + born * 2.3) + 0.26 * Math.sin(xn * 19 - born * 3.1) + 0.2 * Math.sin(xn * 3.3 - born * 1.2) + 0.1 * Math.sin(xn * 43 + born * 5)) ** 2 * Math.exp(-xn * xn * 2.6);
      const y = base - (0.04 + ridge) * L.dh * 0.5 * scale;
      const from = previous === undefined ? y : previous;
      for (let yy = Math.min(from, y); yy <= Math.max(from, y); yy++) if (yy < horizon[x]!) L.dot(x, yy, tint, strength);
      horizon[x] = Math.min(horizon[x]!, y);
      previous = y;
    }
  }
  L.flush();
  return g.finish();
};

// A two-channel scope whose phosphor is slow to let go of the last few sweeps.
const afterglow: Builder = (pulse, width, height, theme) => {
  const {g, L, hue} = stage(width, height, theme, 0.09);
  const t = seconds(pulse), channels = L.dh >= 16 ? 2 : 1;
  for (let y = 0; y < L.dh; y += 2) for (let x = 0; x < L.dw; x += 2) {
    const major = x % 20 === 10 || y % 14 === 6;
    if (major || (y % 14 === 6 && x % 4 === 0)) L.dot(x, y, hue(0), 0.1);
  }
  for (let k = 5; k >= 0; k--) {
    const tk = t - k * 0.05;
    for (let channel = 0; channel < channels; channel++) {
      const center = channels === 1 ? L.dh / 2 : L.dh * (channel ? 0.73 : 0.27), amplitude = L.dh * (channels === 1 ? 0.4 : 0.21);
      const tint = hue(clamp((channel ? 0.55 : -0.55) * (channels - 1) + k * 0.05, -1, 1));
      let previous: number | undefined;
      for (let x = 0; x < L.dw; x++) {
        const phase = (x / Math.max(1, L.dw - 1) * 2 - 1) * (channel ? 1.3 : 1) + channel * 0.7;
        const y = center - 0.5 + wave(phase, tk + channel * 0.31) * amplitude;
        const from = previous === undefined ? y : previous;
        for (let yy = Math.min(from, y); yy <= Math.max(from, y); yy++) L.dot(x, yy, tint, k ? 0.5 * 0.62 ** k : 1);
        previous = y;
      }
    }
  }
  L.flush();
  return g.finish();
};

// Fans of beams sweeping up through haze from three rigs under the stage, each beam a hard line with its own soft spill.
const laserShow: Builder = (pulse, width, height, theme) => {
  const {g, L, hue} = stage(width, height, theme, 0.1);
  const t = seconds(pulse), reach = Math.hypot(L.dw, L.dh);
  for (let rig = 0; rig < 3; rig++) {
    const ox = L.dw * (0.2 + rig * 0.3), oy = L.dh - 1, fan = 5 + rig % 2 * 2;
    const spread = 0.07 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.9 + rig * 1.3)), aim = Math.sin(t * (0.5 + 0.13 * rig) + rig * 2.1) * 0.75;
    const power = 0.55 + 0.45 * smooth(0.5 + 0.5 * Math.sin(t * 2.1 + rig * 2));
    for (let j = 0; j < fan; j++) {
      const angle = aim + (j - (fan - 1) / 2) * spread, dx = Math.sin(angle), dy = -Math.cos(angle), tint = hue(tri(rig / 3 + j * 0.07 + t * 0.02) * 2 - 1);
      for (let step = 0; step < reach; step++) {
        const x = ox + dx * step, y = oy + dy * step;
        if (x < -1 || x > L.dw || y < -1) break;
        // Haze drifting through the beam makes it shimmer along its length.
        L.dot(x, y, tint, power * (0.6 + 0.4 * Math.sin(step * 0.22 - t * 6 + j)) * clamp(1.25 - step / reach));
      }
    }
    for (let dx = -2; dx <= 2; dx++) L.dot(ox + dx, oy, hue(0), 1);
    L.shine(ox, oy, hue(0), 0.5);
  }
  for (let mote = 0; mote < L.dw * L.dh / 90; mote++) {
    const x = fract(hash(mote, 1) + t * 0.01 * (hash(mote, 2) - 0.5)) * L.dw, y = fract(hash(mote, 3) - t * 0.012) * L.dh;
    L.dot(x, y, hue(hash(mote, 4) * 2 - 1), 0.18 + 0.12 * tri(t * 0.3 + hash(mote, 5)));
  }
  L.flush();
  return g.finish();
};

/** The car behind the dials: where it is in its drive at a time in seconds from setting off. */
const drive = (t: number): {speed: number; rpm: number; gear: number; passing: number} => {
  const speedAt = (when: number): number => {
    // Away from rest once, then a road that never ends: the speed drifts, and every so often there is something to overtake.
    const lap = fract((when - 20) / 34), pass = when > 20 ? 17 * Math.exp(-(((lap - 0.3) / 0.1) ** 2)) : 0;
    return Math.max(0, (1 - Math.exp(-when / 4.4)) * (66 + 6 * Math.sin(when * 0.19) + 3.5 * Math.sin(when * 0.071 + 1) + pass));
  };
  const speed = speedAt(t), gaining = (speedAt(t + 0.15) - speed) / 0.15, tops = [24, 42, 60, 80, 128];
  let gear = tops.findIndex(top => speed <= top * 0.8);
  if (gear < 0) gear = 4;
  // Foot down in top: the box drops a gear and the revs jump before the speed does.
  if (t > 16 && gaining > 1.5 && gear > 2) gear--;
  return {speed, rpm: clamp(0.1 + 0.9 * speed / tops[gear]! + 0.012 * Math.sin(t * 23)), gear: gear + 1, passing: t > 20 ? clamp(gaining / 2) : 0};
};

// Rev counter and speedometer of a car that pulls away when the music starts and then simply keeps driving.
const carTachometer: Builder = (pulse, width, height, theme) => {
  const {g, L, hue} = stage(width, height, theme, 0.1);
  const t = seconds(pulse), c = sceneColors(theme), {speed, rpm, gear, passing} = drive(t);
  const accent = hue(0), lit = hue(0.35), red = theme === 'mono' ? 0xffffff : 0xff3b30, dual = g.w >= 38, dials = dual ? [0.25, 0.75] : [0.5];
  const radius = Math.max(4, Math.min(L.dh * 0.47, L.dw * (dual ? 0.2 : 0.42))), cy = L.dh * 0.55, start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  dials.forEach((at, dial) => {
    const cx = L.dw * at, value = dial === 0 ? rpm : clamp(speed / 160), limit = dial === 0 ? 0.8 : 2;
    const steps = Math.max(60, Math.round(radius * 5));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, a = start + f * sweep, hot = f > limit;
      L.dot(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, hot ? red : accent, hot ? 0.9 : 0.35);
      // The band inside the scale fills behind the needle, like a bar of light following it round.
      if (f <= value) for (const inset of [2, 3]) L.dot(cx + Math.cos(a) * (radius - inset), cy + Math.sin(a) * (radius - inset), hot ? red : hue(-0.5 + f), 0.55 + 0.45 * f);
    }
    for (let tick = 0; tick <= 32; tick++) {
      const f = tick / 32, a = start + f * sweep, major = tick % 4 === 0, long = major ? radius * 0.2 : radius * 0.09;
      L.line(cx + Math.cos(a) * (radius - 4.5), cy + Math.sin(a) * (radius - 4.5), cx + Math.cos(a) * (radius - 4.5 - long), cy + Math.sin(a) * (radius - 4.5 - long), f > limit ? red : accent, major ? 0.9 : 0.4);
    }
    const a = start + value * sweep, tipX = cx + Math.cos(a) * (radius - 5), tipY = cy + Math.sin(a) * (radius - 5);
    for (const offset of [-0.5, 0, 0.5]) L.line(cx - Math.cos(a) * radius * 0.16 - Math.sin(a) * offset, cy - Math.sin(a) * radius * 0.16 + Math.cos(a) * offset, tipX, tipY, value > limit ? red : lit, 1);
    L.shine(tipX, tipY, value > limit ? red : lit, 0.35);
    for (let i = 0; i < 16; i++) L.dot(cx + Math.cos(i / 16 * TAU) * 1.6, cy + Math.sin(i / 16 * TAU) * 1.6, lit, 1);
    L.shine(cx, cy, accent, 0.3);
  });
  L.flush();
  const ink = (level: number): string => theme === 'mono' ? c(g.paint.ink(level)) : g.paint.ink(level), cell = (x: number, y: number): [number, number] => [Math.round(x / 2), Math.round(y / 4)];
  if (g.h >= 5 && g.w >= 16) {
    dials.forEach((at, dial) => {
      const cx = L.dw * at;
      // Numerals sit inside the major ticks: thousands of revs on the left, tens of miles an hour on the right.
      if (g.h >= 10) for (let mark = 0; mark <= 8; mark += dial === 0 ? 1 : 2) {
        const a = start + mark / 8 * sweep, label = dial === 0 ? String(mark) : String(mark * 20), [x, y] = cell(cx + Math.cos(a) * radius * 0.62, cy + Math.sin(a) * radius * 0.62);
        g.write(x - Math.floor(label.length / 2), y, label, dial === 0 && mark > 6 ? c('#ff3b30') : ink(0.55));
      }
      const [x, y] = cell(cx, cy + radius * 0.52);
      g.write(x - 1, Math.min(g.h - 1, y), dial === 0 ? 'RPM' : 'MPH', ink(0.45));
    });
    if (dual) {
      const mid = Math.floor(g.w / 2), signal = passing > 0.3 && fract(t * 2.2) < 0.55;
      g.write(mid - 2, Math.max(0, Math.floor(g.h * 0.2)), `[ ${speed < 0.6 ? 'N' : gear} ]`, ink(1));
      const readout = String(Math.round(speed)).padStart(3, ' ');
      g.write(mid - 2, Math.floor(g.h * 0.42), readout, ink(1)); g.write(mid + 2, Math.floor(g.h * 0.42), 'mph', ink(0.4));
      g.write(mid - 3, Math.min(g.h - 2, Math.floor(g.h * 0.62)), String(84210 + Math.floor(t * 0.31)).padStart(6, '0'), ink(0.6));
      if (g.h >= 8) { g.write(mid - 6, Math.floor(g.h * 0.2), '<', signal ? c('#3dff7a') : ink(0.15)); g.write(mid + 6, Math.floor(g.h * 0.2), '>', ink(0.15)); }
      g.write(mid - 4, g.h - 1, speed > 55 && passing < 0.3 ? ' CRUISE  ' : passing >= 0.3 ? 'OVERTAKE ' : '  DRIVE  ', ink(passing >= 0.3 ? 0.9 : 0.4));
    }
  }
  return g.finish();
};

// A rotating cage with a spring-mounted balance. All angles vary continuously.
const tourbillon: Builder = (pulse, width, height, theme) => {
  const {g, L, hue, cx, cy} = stage(width, height, theme, 0.09);
  const t = seconds(pulse), turn = t * TAU / 18, swing = Math.sin(t * 4) * 0.86;
  const radius = Math.min(L.dh, L.dw) * 0.46, brass = 0xe5b65e, steel = hue(0.12);
  const ring = (r: number, color: number, power: number) => {
    const steps = Math.ceil(TAU * r * 1.4);
    for (let i = 0; i < steps; i++) {
      const a = i * TAU / steps;
      L.dot(cx + r * Math.cos(a), cy + r * Math.sin(a), color, power);
    }
  };
  ring(radius, brass, 0.65);
  ring(radius * 0.76, steel, 0.95);
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    L.line(cx + x * 0.91, cy + y * 0.91, cx + x, cy + y, brass, 0.85);
  }
  for (let i = 0; i < 3; i++) {
    const a = turn + i * TAU / 3, x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    L.line(cx + x * 0.12, cy + y * 0.12, cx + x * 0.88, cy + y * 0.88, brass, 0.85);
    L.shine(cx + x * 0.87, cy + y * 0.87, brass, 0.6);
  }
  const steps = Math.ceil(radius * 9);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps, a = turn + 2.5 * TAU * f + swing * (1 - f);
    const r = radius * (0.09 + 0.55 * f);
    L.dot(cx + r * Math.cos(a), cy + r * Math.sin(a), steel, 0.8);
  }
  L.shine(cx, cy, 0xf44564, 0.8);
  L.flush();
  g.set(Math.floor(cx / 2), Math.floor(cy / 4), '●', sceneColors(theme)('#f44564'));
  if (g.w >= 44 && g.h >= 6) {
    g.write(2, 0, 'TOURBILLON', sceneColors(theme)('#e0b354'));
    g.write(g.w - 11, 0, '28800 VPH', g.paint.ink(0.6));
    g.write(g.w - 11, g.h - 1, '21 JEWELS', g.paint.ink(0.55));
  }
  return g.finish();
};

export const lumenReceiverBuilders = {
  'geiss-vortex': geissVortex,
  'avs-superscope': avsSuperscope,
  ridgeline,
  afterglow,
  'laser-show': laserShow,
  'car-tachometer': carTachometer,
  tourbillon
};
