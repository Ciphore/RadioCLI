import type {ThemeName} from '../../types.js';
import {themeAccent} from '../theme.js';

type Cell = {text: string; color: string; backgroundColor?: string};
type Line = {text: string; color: string; segments: Cell[]};
type Builder = (pulse: number, width: number, height: number, theme: ThemeName) => Line[];
type Ink = {tint: number};

const clamp = (n: number, low = 0, high = 1): number => Math.max(low, Math.min(high, n));
const smooth = (n: number): number => { const c = clamp(n); return c * c * (3 - 2 * c); };

// The receiver has no audio tap, so every scene dances to the same synthetic
// 120 bpm signal: a kick envelope, a spectrum and a waveform.
const seconds = (pulse: number): number => pulse * 0.08;
const TINTS = 64;
const paletteCache = new Map<ThemeName, Float32Array>();
const hex2 = Array.from({length: 32}, (_, i) => Math.min(255, i * 8 + (i >> 2)).toString(16).padStart(2, '0'));

/** A 150-degree hue fan centered on the theme accent; neutral themes stay neutral. */
function palette(theme: ThemeName): Float32Array {
  const cached = paletteCache.get(theme);
  if (cached) return cached;
  const [r, g, b] = [1, 3, 5].map(offset => parseInt(themeAccent(theme).slice(offset, offset + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  const hue = chroma === 0 ? 0 : max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const saturation = max === 0 ? 0 : chroma / max;
  const value = clamp(max, 0.78, 1);
  const lut = new Float32Array(TINTS * 3);
  for (let i = 0; i < TINTS; i++) {
    const h = (hue + (i / (TINTS - 1) - 0.5) * 2.5 + 6) % 6;
    const channel = (n: number): number => {
      const k = (n + h) % 6;
      return value - value * saturation * clamp(Math.min(k, 4 - k));
    };
    lut.set([channel(5), channel(3), channel(1)], i * 3);
  }
  paletteCache.set(theme, lut);
  return lut;
}

/**
 * An additive light buffer at two pixels per cell (upper and lower half
 * blocks). Scene coordinates are u,v with v in [-1, 1]; wide panels stretch u
 * so centered figures use the room instead of sitting in a square.
 */
function surface(width: number, height: number, theme: ThemeName) {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const ph = h * 2;
  const half = ph / 2;
  const stretch = clamp(w / ph / 1.6, 1, 2);
  const sx = half * stretch;
  const U = w / (2 * sx);
  const lut = palette(theme);
  const light = new Float32Array(w * ph * 3);

  const put = (x: number, y: number, tint: number, amount: number): void => {
    if (x < 0 || x >= w || y < 0 || y >= ph) return;
    const p = (y * w + x) * 3;
    const c = Math.round(clamp(tint) * (TINTS - 1)) * 3;
    light[p] = light[p]! + lut[c]! * amount;
    light[p + 1] = light[p + 1]! + lut[c + 1]! * amount;
    light[p + 2] = light[p + 2]! + lut[c + 2]! * amount;
  };
  const erase = (x: number, y: number): void => {
    if (x < 0 || x >= w || y < 0 || y >= ph) return;
    light.fill(0, (y * w + x) * 3, (y * w + x) * 3 + 3);
  };
  /** Sub-pixel splat in scene coordinates. */
  const dot = (u: number, v: number, tint: number, amount: number): void => {
    const fx = w / 2 - 0.5 + u * sx;
    const fy = half - 0.5 + v * half;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const ax = fx - x;
    const ay = fy - y;
    put(x, y, tint, amount * (1 - ax) * (1 - ay));
    put(x + 1, y, tint, amount * ax * (1 - ay));
    put(x, y + 1, tint, amount * (1 - ax) * ay);
    put(x + 1, y + 1, tint, amount * ax * ay);
  };
  const line = (u0: number, v0: number, u1: number, v1: number, tint: number, amount: number): void => {
    const steps = Math.min(4 * (w + ph), Math.ceil(Math.max(Math.abs(u1 - u0) * sx, Math.abs(v1 - v0) * half))) + 1;
    for (let i = 0; i <= steps; i++) dot(u0 + (u1 - u0) * i / steps, v0 + (v1 - v0) * i / steps, tint, amount);
  };
  /** A column trace joined to the previous column so steep waves stay unbroken. */
  const trace = (x: number, y: number, previous: number | undefined, tint: number, amount: number): void => {
    const from = previous === undefined ? y : previous < y ? previous + 1 : previous > y ? previous - 1 : y;
    for (let yy = Math.min(from, y); yy <= Math.max(from, y); yy++) put(x, yy, tint, amount);
  };
  const shade = (shader: (u: number, v: number, ink: Ink) => number): void => {
    const ink: Ink = {tint: 0.5};
    for (let y = 0; y < ph; y++) {
      const v = (y + 0.5 - half) / half;
      for (let x = 0; x < w; x++) {
        const amount = shader((x + 0.5 - w / 2) / sx, v, ink);
        if (amount > 0) put(x, y, ink.tint, amount);
      }
    }
  };

  const colorAt = (x: number, y: number): string | undefined => {
    const p = (y * w + x) * 3;
    let r = light[p]!, g = light[p + 1]!, b = light[p + 2]!;
    // Overdriven light spills into the other channels: hot cores burn white.
    const spill = Math.max(0, Math.max(r, g, b) - 1) * 0.6;
    r = Math.round(clamp(r + spill) * 31);
    g = Math.round(clamp(g + spill) * 31);
    b = Math.round(clamp(b + spill) * 31);
    return Math.max(r, g, b) < 3 ? undefined : `#${hex2[r]}${hex2[g]}${hex2[b]}`;
  };
  const finish = (): Line[] => {
    const accent = themeAccent(theme);
    return Array.from({length: h}, (_, row) => {
      const segments: Cell[] = [];
      let text = '';
      for (let x = 0; x < w; x++) {
        const top = colorAt(x, row * 2);
        const bottom = colorAt(x, row * 2 + 1);
        const cell: Cell = top === bottom
          ? top ? {text: ' ', color: top, backgroundColor: top} : {text: ' ', color: accent}
          : !bottom ? {text: '▀', color: top!}
            : !top ? {text: '▄', color: bottom}
              : {text: '▀', color: top, backgroundColor: bottom};
        text += cell.text;
        const last = segments.at(-1);
        if (last && last.color === cell.color && last.backgroundColor === cell.backgroundColor) last.text += cell.text;
        else segments.push(cell);
      }
      return {text, color: accent, segments};
    });
  };
  // Splatted scenes overlap more as the panel shrinks; keep them from burning out.
  const gain = clamp(half / 14, 0.3, 1);
  return {w, ph, half, stretch, U, gain, put, erase, dot, line, trace, shade, finish};
}

// Slow coloured smoke folding through itself.
const ambience: Builder = (pulse, width, height, theme) => {
  const s = surface(width, height, theme);
  const t = seconds(pulse);
  const breath = 0.8 + 0.2 * Math.sin(t * 1.57);
  s.shade((u, v, ink) => {
    const a = Math.sin(u * 1.3 + t * 0.31 + Math.sin(v * 1.7 - t * 0.23) * 1.2);
    const b = Math.cos(v * 1.9 - t * 0.27 + Math.sin(u * 1.1 + t * 0.19) * 1.4);
    const cloud = Math.sin((u + b) * 2.1 + t * 0.4) * Math.cos((v + a) * 2.3 - t * 0.33);
    const filament = Math.max(0, Math.sin(a * 3 + b * 2 + t * 0.5)) ** 8;
    ink.tint = 0.5 + 0.5 * Math.sin(a * 1.5 + b + t * 0.2);
    return smooth(0.5 + 0.5 * cloud) * 0.8 * breath + filament * 0.55;
  });
  return s.finish();
};

export const mediaPlayerReceiverBuilders = {
  ambience,
};
