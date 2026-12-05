import type {ThemeName} from '../../types.js';
import {TAU, band, clamp, fract, grid, hash, kick, seconds, smooth, tri, type Builder} from './cell-canvas.js';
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

// Counter-rotating petals of light, each layer with one more lobe than the last and its own nest of finer outlines inside it.
const plenoptic: Builder = (pulse, width, height, theme) => {
  const {g, L, hue, cx, cy, R, wide} = stage(width, height, theme);
  const t = seconds(pulse), swell = 1 + 0.07 * Math.sin(t * Math.PI) + 0.05 * kick(t), steps = Math.max(160, Math.round(R * 22));
  for (let layer = 3; layer >= 0; layer--) {
    const lobes = 3 + layer, rotation = t * (0.3 + 0.17 * layer) * (layer % 2 ? -1 : 1), tint = hue(tri(layer / 4 + t * 0.03) * 2 - 1);
    for (let nest = 0; nest < 3; nest++) {
      const size = (0.36 + 0.21 * layer) * R * swell * (1 - nest * 0.17), strength = (nest ? 0.55 - nest * 0.12 : 1) * (1 - layer * 0.08);
      let px = 0, py = 0;
      for (let i = 0; i <= steps; i++) {
        const a = i / steps * TAU, r = size * (0.24 + 0.76 * (0.5 + 0.5 * Math.cos(lobes * (a + rotation)) * (1 - nest * 0.1)));
        const x = cx + Math.cos(a) * r * wide, y = cy + Math.sin(a) * r;
        if (i > 0) L.line(px, py, x, y, nest ? tint : hue(tri(layer / 4 + a / TAU + t * 0.03) * 2 - 1), strength);
        px = x; py = y;
      }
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

// Breathe with it: rings that open for four counts, hold, and close for six, with the count written underneath.
const breathe: Builder = (pulse, width, height, theme) => {
  const {g, L, hue} = stage(width, height, theme, 0.08);
  const t = seconds(pulse), local = t % 12, labelled = g.h >= 6;
  const [word, open] = local < 4 ? ['breathe in', smooth(local / 4)] as const : local < 6 ? ['hold', 1] as const : ['breathe out', 1 - smooth((local - 6) / 6)] as const;
  const cx = L.dw / 2 - 0.5, cy = (L.dh - (labelled ? 8 : 0)) / 2 - 0.5, most = Math.max(2, Math.min(cy - 1, L.dw * 0.3));
  const rings = 7;
  for (let ring = rings - 1; ring >= 0; ring--) {
    // The outer ring leads; the inner ones follow a little behind, so the whole figure seems to fill and empty.
    const lag = smooth(clamp(open * (1 + ring * 0.12) - ring * 0.06)), r = most * (0.16 + 0.84 * lag) * (1 - ring / rings * 0.86);
    const tint = hue(ring / (rings - 1) * 1.4 - 0.7), strength = ring === 0 ? 1 : 0.75 - ring * 0.07, steps = Math.max(24, Math.round(r * 7));
    for (let i = 0; i < steps; i++) {
      const a = i / steps * TAU + ring * 0.4 + t * 0.05 * (ring % 2 ? 1 : -1);
      // Odd rings are dotted, so the figure reads as fine engraving rather than solid bands.
      if (ring % 2 === 0 || i % 3 !== 0) L.dot(cx + Math.cos(a) * r * 1.12, cy + Math.sin(a) * r, tint, strength);
    }
  }
  for (let ray = 0; ray < 36; ray++) {
    const a = ray / 36 * TAU, inner = most * (0.16 + 0.84 * open) * 1.08, long = most * (0.03 + 0.05 * open) * (ray % 3 === 0 ? 2 : 1);
    L.line(cx + Math.cos(a) * inner * 1.12, cy + Math.sin(a) * inner, cx + Math.cos(a) * (inner + long) * 1.12, cy + Math.sin(a) * (inner + long), hue(0), 0.35 + 0.25 * open);
  }
  L.shine(cx, cy, hue(0), 0.25 + 0.5 * open);
  L.flush();
  if (labelled) {
    for (let x = 0; x < g.w; x++) for (let y = g.h - 2; y < g.h; y++) g.set(x, y, ' ', g.paint.accent);
    g.write(Math.floor((g.w - word.length) / 2), g.h - 2, word, g.paint.ink(0.75));
    const count = local < 4 ? 4 : local < 6 ? 2 : 6, done = Math.floor(local < 4 ? local : local < 6 ? local - 4 : local - 6);
    for (let dot = 0; dot < count; dot++) g.set(Math.floor(g.w / 2) - count + dot * 2 + 1, g.h - 1, dot <= done ? '●' : '○', dot <= done ? g.paint.accent : g.paint.ink(0.3));
  }
  return g.finish();
};

// Two mirrors face to face: a frame of lamps repeated into the distance, each reflection smaller, dimmer and a little further round the chase.
const infinityMirror: Builder = (pulse, width, height, theme) => {
  const {g, L, hue, cx, cy} = stage(width, height, theme, 0.09);
  const t = seconds(pulse), depth = 13, glide = fract(t * 0.3);
  const across = Math.max(4, Math.round(g.w / 5)), down = Math.max(2, Math.round(g.h / 1.7));
  // Every reflection carries the same lamps, so they line up into rows running to the vanishing point.
  for (let layer = depth - 1; layer >= 0; layer--) {
    // Frames slide toward the viewer and are replaced at the far end, so the tunnel never stops arriving.
    const step = layer + 1 - glide, far = step / depth, shrink = 0.83 ** step;
    const hx = Math.max(0.5, (L.dw / 2 - 1) * shrink), hy = Math.max(0.5, (L.dh / 2 - 1) * shrink);
    const x = cx + Math.sin(t * 0.42) * far * L.dw * 0.08, y = cy + Math.cos(t * 0.31) * far * L.dh * 0.08;
    const strength = clamp(1.08 - far) ** 1.4 * (layer === 0 ? smooth((1 - glide) * 4) : 1), big = shrink > 0.6;
    const corners: [number, number][] = [[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]];
    for (let side = 0; side < 4; side++) {
      const [x0, y0] = corners[side]!, [x1, y1] = corners[(side + 1) % 4]!, lamps = side % 2 ? down : across;
      L.line(x0, y0, x1, y1, hue(0), strength * 0.1);
      for (let n = 0; n < lamps; n++) {
        const lx = x0 + (x1 - x0) * (n + 0.5) / lamps, ly = y0 + (y1 - y0) * (n + 0.5) / lamps;
        const round = (side % 2 ? across + n : n) + (side > 1 ? across + down : 0), chase = (round + layer * 2 + Math.floor(t * 7)) % 7 === 0;
        const tint = hue(tri(round / (across + down) * 0.5 + t * 0.05 + far * 0.6) * 2 - 1), glow = strength * (chase ? 0.25 : 1);
        L.dot(lx, ly, tint, glow);
        if (big) { L.dot(lx + 1, ly, tint, glow); L.dot(lx, ly + 1, tint, glow); L.dot(lx + 1, ly + 1, tint, glow); }
      }
    }
  }
  L.flush();
  return g.finish();
};

export const lumenReceiverBuilders = {
  'geiss-vortex': geissVortex,
  'avs-superscope': avsSuperscope,
  plenoptic,
  ridgeline,
  afterglow,
  'laser-show': laserShow,
  breathe,
  'infinity-mirror': infinityMirror
};
