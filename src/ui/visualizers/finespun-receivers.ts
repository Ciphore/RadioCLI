import {panelBackground} from '../theme.js';
import {TAU, band, clamp, fract, grid, hash, kick, mix, noiseRow, seconds, type Builder} from './cell-canvas.js';

// In the spirit of the first receivers, at a middle weight: drawn in braille dots, but with strokes two or three dots wide and
// shading done by dot density, so nothing is hair-thin and nothing is blocky.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const BITS = [[1, 8], [2, 16], [4, 32], [64, 128]] as const;
type Palette = 'fan' | 'accent' | 'hive';
type Canvas = {dw: number; dh: number; put: (x: number, y: number, hue: number, level: number) => void; stamp: (x: number, y: number, r: number, hue: number, level: number) => void};
/** A dot canvas. Levels of 1 and above are solid; lower levels are dithered; each cell takes the average hue of its dots. */
const fine = (f: (c: Canvas, t: number) => void, palette: Palette = 'fan'): Builder => (pulse, width, height, theme) => {
  const g = grid(width, height, theme), dw = g.w * 2, dh = g.h * 4, cells = g.w * g.h;
  const bits = new Uint8Array(cells), hues = new Float32Array(cells), levels = new Float32Array(cells), counts = new Uint16Array(cells);
  const put = (px: number, py: number, hue: number, level: number): void => {
    const x = Math.round(px), y = Math.round(py);
    if (!(level > 0) || x < 0 || y < 0 || x >= dw || y >= dh || (level < 1 && level * 16 <= BAYER[(y & 3) * 4 + (x & 3)]! + 0.5)) return;
    const cell = (y >> 2) * g.w + (x >> 1);
    bits[cell]! |= BITS[y & 3]![x & 1]!; hues[cell]! += hue; levels[cell]! += Math.min(1.25, level); counts[cell]!++;
  };
  const stamp = (x: number, y: number, r: number, hue: number, level: number): void => { for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r + 0.3) put(x + dx, y + dy, hue, level); };
  f({dw, dh, put, stamp}, seconds(pulse));
  const tones = new Map<number, string>();
  for (let cell = 0; cell < cells; cell++) {
    if (!bits[cell]) continue;
    const hue = Math.round(clamp(hues[cell]! / counts[cell]! * 0.5 + 0.5) * 24), level = Math.round(clamp(0.42 + 0.58 * levels[cell]! / counts[cell]! / 1.05) * 12), key = hue * 16 + level;
    let tone = tones.get(key);
    if (!tone) {
      const at = level / 12;
      if (palette === 'hive') {
        const base = g.paint.fan((hue / 12 - 1) * 0.23);
        tone = mix(theme === 'mono' ? '#080808' : panelBackground, base, at * (0.62 + 0.38 * hue / 24));
      } else if (palette === 'accent') {
        // Preserve the pattern's variation as brightness without changing the selected hue.
        tone = g.paint.ink(0.73 - (1 - at) * 0.55 + (hue / 24 - 0.5) * 0.16);
      } else {
        const base = g.paint.fan(hue / 12 - 1);
        tone = at < 0.85 ? mix(panelBackground, base, at / 0.85) : mix(base, '#ffffff', (at - 0.85) / 0.15 * 0.6);
      }
      tones.set(key, tone);
    }
    g.set(cell % g.w, Math.floor(cell / g.w), String.fromCharCode(0x2800 + bits[cell]!), tone,
      palette === 'hive' ? mix('#080808', tone, 0.19 * counts[cell]! / 8) : undefined);
  }
  return g.finish();
};
type Sample = [number, number] | null;
/** Per-dot pictures; u and v are in panel heights from the centre. */
const field = (f: (u: number, v: number, t: number, x: number, y: number, dw: number) => Sample, palette?: Palette): Builder => fine((c, t) => {
  const halfW = c.dw / 2;
  for (let y = 0; y < c.dh; y++) {
    const v = (y + 0.5) / c.dh - 0.5;
    for (let x = 0; x < c.dw; x++) {
      const s = f((x + 0.5 - halfW) / c.dh, v, t, x, y, c.dw);
      if (s) c.put(x, y, s[0], s[1]);
    }
  }
}, palette);
/** Curves drawn with a round nib. */
const polar = (u: number, v: number): [number, number] => [Math.hypot(u, v) + 1e-4, Math.atan2(v, u)];
const fbmRow = (y: number, seed: number): ((x: number) => number) => {
  const r0 = noiseRow(y, seed), r1 = noiseRow(y * 2.1, seed + 1), r2 = noiseRow(y * 4.3, seed + 2);
  return x => r0(x) * 0.55 + r1(x * 2.1) * 0.3 + r2(x * 4.3) * 0.15;
};
// After Hex Pulse: a honeycomb whose cells fill from the middle outward as the pulse reaches them.
const hivePulse = field((u, v, t) => { const s = 5.5, q = u * s, row = Math.round(v * s / 0.866), col = Math.round(q - (row & 1) * 0.5), cx = col + (row & 1) * 0.5, cy = row * 0.866, dx = Math.abs(q - cx), dy = Math.abs(v * s - cy), edge = Math.max(dx, dx * 0.5 + dy * 0.866), far = Math.hypot(cx, cy), w = 0.5 + 0.5 * Math.sin(far * 1.2 - t * 3); return edge > 0.39 ? [w * 2 - 1, 1] : edge < 0.3 * w ? [far * 0.3 - 0.7, 0.3 + 0.7 * w] : null; }, 'hive');
// After Galaxy: two arms of stars wound round a bright core, seen at a tilt.
const spiralArms = fine((c, t) => {
  const halfW = c.dw / 2;
  for (let y = 0; y < c.dh; y++) {
    const v = ((y + 0.5) / c.dh - 0.5) * 1.5;
    for (let x = 0; x < c.dw; x++) {
      if (hash(x * 1.7, y * 2.9) > 0.996) { c.put(x, y, 0, 1.2); continue; }
      const u = (x + 0.5 - halfW) / c.dh * 0.62;
      const d = Math.hypot(u, v) + 1e-4, a = Math.atan2(v, u);
      const arm = Math.cos(a * 2 - Math.log(d + 0.04) * 4.4 + t * 0.3);
      const dens = (0.5 + 0.5 * arm) ** 2.2 * Math.exp(-d * 2.2) * 1.5 + Math.exp(-d * d * 90) * 1.3;
      const level = clamp(dens) * (0.7 + 0.3 * hash(x, y));
      if (level > 0) c.put(x, y, d * 3 - 1, level);
    }
  }
});
// After Cyclone: rain bands wrapped round a clear eye.
const eyeWall = field((u, v, t) => { const [d, a] = polar(u * 0.72, v), f = fract((a + 1.9 / (d + 0.08) - t * 0.8) / TAU * 3); return d < 0.055 ? null : [Math.sin(d * 5 - t * 0.2), (f < 0.55 ? 0.2 + 0.85 * (1 - f / 0.55) : 0.04) * clamp(1.5 - d * 1.25)]; });
// After Nebula: clouds of gas in soft grain, with a few hard bright stars set in them.
const starNursery = fine((c, t) => {
  const halfW = c.dw / 2;
  for (let y = 0; y < c.dh; y++) {
    const v = (y + 0.5) / c.dh - 0.5;
    const warpRow = fbmRow(v * 2 - t * 0.02, 9);
    const cloudRow = fbmRow(v * 2.3, 1);
    const hueRow = fbmRow(v * 1.5, 5);
    const bayerRow = (y & 3) * 4;
    for (let x = 0; x < c.dw; x++) {
      if (hash(x * 3.3, y * 7.1) > 0.9955) { c.put(x, y, 0, 1.25); continue; }
      const u = (x + 0.5 - halfW) / c.dh;
      const n = cloudRow(u * 1.7 + t * 0.03 + warpRow(u * 2 + 4) * 0.9);
      const level = clamp((n - 0.36) * 2.4);
      if (!(level > 0) || (level < 1 && level * 16 <= BAYER[bayerRow + (x & 3)]! + 0.5)) continue;
      c.put(x, y, hueRow(u * 1.2 - t * 0.02) * 3 - 1.5, level);
    }
  }
});
// After Motion Contour: the spectrum as six outlines standing one behind another, each a moment older than the one in front.
const contourStack = fine((c, t) => { for (let layer = 5; layer >= 0; layer--) for (let x = 0; x < c.dw; x++) { const u = x / (c.dw - 1), level = clamp(0.05 + band(u * 16 + layer * 1.1, t - layer * 0.22) * 1.05) * Math.sin(u * Math.PI) ** 0.5, foot = c.dh - 2 - layer * c.dh * 0.075, top = foot - level * c.dh * (0.8 - layer * 0.07); for (let y = Math.round(top) + 2; y <= foot; y++) c.put(x, y, 0.85 - layer * 0.34, layer ? 0 : 0.16); c.stamp(x, top, layer ? 0.8 : 1.2, 0.85 - layer * 0.34, 1.1 - layer * 0.14); } });
// After Harmonograph: a pen on two pendulums, the drawing tightening as the swing dies away.
// After Goniometer: left against right, the trace leaning and fattening as the two channels fall in and out of phase.
const phaseScope = fine((c, t) => { const cx = c.dw / 2, cy = c.dh / 2, r = c.dh * 0.46; for (let k = -r; k <= r; k++) { c.put(cx + k * 1.4, cy + k, 0, 0.22); c.put(cx - k * 1.4, cy + k, 0, 0.22); } for (let i = 0; i < 700; i++) { const when = t - i * 0.0011, l = Math.sin(when * 31) * 0.62 + Math.sin(when * 73 + 1) * 0.3, rr = Math.sin(when * 31 + 0.9 + Math.sin(t * 0.5)) * 0.62 + Math.sin(when * 67) * 0.3, e = 0.55 + 0.45 * kick(t); c.stamp(cx + (l - rr) * r * 2.4 * e, cy - (l + rr) * r * 0.62 * e, i < 120 ? 1.1 : 0.75, i / 350 - 1, 1.1 - i / 900); } });
// After Radial EQ: the bands as spokes of stacked segments round a ring.
const radialSpectrum = field((u, v, t) => { const [d, a] = polar(u, v), slot = (a + Math.PI) / TAU * 40, i = Math.floor(slot), level = Math.min(0.37, 0.1 + 0.6 * band(Math.abs(i - 20) * 0.9, t)), core = 0.11; return Math.abs(d - core + 0.025) < 0.011 ? [0.9, 1] : fract(slot) > 0.24 && d > core && d < core + level && fract((d - core) * 34) < 0.68 ? [(d - core) * 5.5 - 0.9, 1] : null; }, 'accent');
// After Spectrogram: time running left, pitch running up, loudness as the density of the grain.
const spectrumFall = fine((c, t) => {
  for (let y = 0; y < c.dh; y++) {
    const pitch = (0.5 - ((y + 0.5) / c.dh - 0.5)) * 22;
    for (let x = 0; x < c.dw; x++) {
      const e = band(pitch, t - (1 - x / c.dw) * 6) ** 0.85;
      if (e > 0) c.put(x, y, e * 2.1 - 1.1, e * 1.15);
    }
  }
});
// After Caustics: the net of light on the floor of a pool, bright cords over a faint shimmer.
const poolLight = fine((c, t) => {
  const halfW = c.dw / 2;
  for (let y = 0; y < c.dh; y++) {
    const v = (y + 0.5) / c.dh - 0.5;
    const rowX = fbmRow(v * 2, 1);
    const rowY = fbmRow(v * 2 - t * 0.2, 4);
    const baseWy = v * 4.6;
    for (let x = 0; x < c.dw; x++) {
      const u = (x + 0.5 - halfW) / c.dh;
      const wx = u * 4.6 + rowX(u * 2 + t * 0.2) * 3;
      const wy = baseWy + rowY(u * 2) * 3;
      const net = (1 - Math.abs(Math.sin(wx))) * (1 - Math.abs(Math.sin(wy))) + (1 - Math.abs(Math.sin(wx + wy + t * 0.6))) * 0.5;
      if (net > 0.5) c.put(x, y, -0.3 + net * 0.5, net > 0.75 ? 1.15 : 0.8);
      else if (net > 0) c.put(x, y, -0.6, net * 0.3);
    }
  }
});

export const finespunReceiverBuilders = {
  'hive-pulse': hivePulse, 'spiral-arms': spiralArms, 'eye-wall': eyeWall,
  'star-nursery': starNursery, 'contour-stack': contourStack,
  'phase-scope': phaseScope, 'radial-spectrum': radialSpectrum, 'spectrum-fall': spectrumFall,
  'pool-light': poolLight
};
