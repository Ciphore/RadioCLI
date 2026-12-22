import {panelBackground} from '../theme.js';
import type {Grid} from './cell-canvas.js';

/** Colours as packed 0xRRGGBB, so scenes can light and blend every pixel without parsing strings. */
export const rgb = (hex: string): number => parseInt(hex.slice(1), 16);
const HEX = Array.from({length: 256}, (_, n) => n.toString(16).padStart(2, '0'));
const toHex = (c: number): string => '#' + HEX[c >> 16 & 255]! + HEX[c >> 8 & 255]! + HEX[c & 255]!;
export const blend = (a: number, b: number, t: number): number => {
  if (!(t > 0)) return a;
  if (t >= 1) return b;
  const ar = a >> 16, ag = a >> 8 & 255, ab = a & 255;
  return (ar + ((b >> 16) - ar) * t) << 16 | (ag + ((b >> 8 & 255) - ag) * t) << 8 | (ab + ((b & 255) - ab) * t);
};
/** Light added on top of a colour, clipped at white. */
const glowOn = (a: number, b: number, t: number): number => t <= 0 ? a :
  Math.min(255, (a >> 16) + (b >> 16) * t) << 16 | Math.min(255, (a >> 8 & 255) + (b >> 8 & 255) * t) << 8 | Math.min(255, (a & 255) + (b & 255) * t);
/** A colour along evenly spaced stops. */
export const along = (stops: readonly number[], at: number): number => {
  const scaled = Math.max(0, Math.min(1, at)) * (stops.length - 1), index = Math.min(stops.length - 2, Math.floor(scaled));
  return blend(stops[index]!, stops[index + 1]!, scaled - index);
};
const greyOf = (c: number): number => { const v = Math.round(0.3 * (c >> 16) + 0.59 * (c >> 8 & 255) + 0.11 * (c & 255)); return v << 16 | v << 8 | v; };
const PANEL = rgb(panelBackground);
const QUADRANTS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█';
const distance = (a: number, b: number): number => ((a >> 16) - (b >> 16)) ** 2 + ((a >> 8 & 255) - (b >> 8 & 255)) ** 2 + ((a & 255) - (b & 255)) ** 2;

/**
 * Four pixels per cell, twice as fine across as the half-block canvas. A
 * terminal cell holds two colours, so each cell keeps the two that best
 * separate its four pixels. Pixels are half as wide as they are tall.
 */
export function raster(g: Grid, grey = false) {
  const w = g.w * 2, h = g.h * 2;
  const px = new Int32Array(w * h).fill(-1);
  const get = (x: number, y: number): number => x < 0 || x >= w || y < 0 || y >= h ? -1 : px[y * w + x]!;
  const set = (x: number, y: number, c: number): void => {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && x < w && y >= 0 && y < h) px[y * w + x] = c;
  };
  /** Paint over what is there with some opacity. */
  const mix = (x: number, y: number, c: number, opacity: number): void => {
    x = Math.round(x); y = Math.round(y);
    if (opacity <= 0 || x < 0 || x >= w || y < 0 || y >= h) return;
    const i = y * w + x, under = px[i]!;
    px[i] = blend(under < 0 ? PANEL : under, c, opacity);
  };
  const add = (x: number, y: number, c: number, amount: number): void => {
    x = Math.round(x); y = Math.round(y);
    if (amount <= 0 || x < 0 || x >= w || y < 0 || y >= h) return;
    const i = y * w + x, under = px[i]!;
    px[i] = glowOn(under < 0 ? PANEL : under, c, amount);
  };
  /** A point at a fractional height, shared between the two rows it straddles. */
  const plot = (x: number, y: number, c: number, opacity = 1): void => {
    const top = Math.floor(y), share = y - top;
    mix(x, top, c, opacity * (1 - share));
    mix(x, top + 1, c, opacity * share);
  };
  /** A column filled from a fractional top edge down to a row. */
  const column = (x: number, top: number, bottom: number, c: number, opacity = 1): void => {
    const first = Math.ceil(top);
    if (first - top > 0.02) mix(x, first - 1, c, opacity * (first - top));
    for (let y = Math.max(0, first); y < Math.min(h, bottom); y++) mix(x, y, c, opacity);
  };
  /** A soft-edged ellipse; `ry` is in rows and the width follows the pixel shape. */
  const disc = (cx: number, cy: number, ry: number, paint: (d: number, x: number, y: number) => number, opacity = 1, rx = ry * 2): void => {
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(w - 1, Math.ceil(cx + rx)); x++) {
        const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
        const cover = Math.min(1, (1 - d) * ry + 0.5);
        if (cover > 0) mix(x, y, paint(d, x, y), opacity * cover);
      }
    }
  };
  const flush = (): void => {
    const tone = (c: number): string => toHex(grey ? greyOf(c) : c);
    // Reuse the four pixels and two RGB/count accumulators across the frame.
    const q = new Int32Array(4);
    const sums = new Int32Array(8);
    const bare = [true, true];
    const mean = (side: number): number => Math.round(sums[side * 4]! / sums[side * 4 + 3]!) << 16 | Math.round(sums[side * 4 + 1]! / sums[side * 4 + 3]!) << 8 | Math.round(sums[side * 4 + 2]! / sums[side * 4 + 3]!);
    for (let cy = 0; cy < g.h; cy++) for (let cx = 0; cx < g.w; cx++) {
      const i = cy * 2 * w + cx * 2;
      q[0] = px[i]!; q[1] = px[i + 1]!; q[2] = px[i + w]!; q[3] = px[i + w + 1]!;
      if (q[0] === q[1] && q[1] === q[2] && q[2] === q[3]) {
        if (q[0]! >= 0) { const c = tone(q[0]!); g.set(cx, cy, ' ', c, c); }
        continue;
      }
      // Seed two clusters with the pair of pixels furthest apart; the rest join the nearer one.
      let a = 0, b = 1, far = -1;
      for (let m = 0; m < 4; m++) for (let n = m + 1; n < 4; n++) {
        const d = q[m] === q[n] ? 0 : distance(q[m]! < 0 ? PANEL : q[m]!, q[n]! < 0 ? PANEL : q[n]!) + 1;
        if (d > far) { far = d; a = m; b = n; }
      }
      const seedA = q[a]! < 0 ? PANEL : q[a]!, seedB = q[b]! < 0 ? PANEL : q[b]!;
      let mask = 0;
      bare[0] = bare[1] = true;
      sums.fill(0);
      for (let m = 0; m < 4; m++) {
        const c = q[m]! < 0 ? PANEL : q[m]!, side = m === a ? 0 : m === b ? 1 : distance(c, seedA) <= distance(c, seedB) ? 0 : 1;
        if (side === 0) mask |= 1 << m;
        if (q[m]! >= 0) bare[side] = false;
        const at = side * 4;
        sums[at] = sums[at]! + (c >> 16); sums[at + 1] = sums[at + 1]! + (c >> 8 & 255); sums[at + 2] = sums[at + 2]! + (c & 255); sums[at + 3] = sums[at + 3]! + 1;
      }
      // Keep the top-left pixel in the foreground so neighbouring cells choose the same family of glyphs.
      let front = 0;
      if (!(mask & 1)) { mask = ~mask & 15; front = 1; }
      if (bare[front]) { mask = ~mask & 15; front = 1 - front; }
      g.set(cx, cy, QUADRANTS[mask]!, tone(mean(front)), bare[1 - front] ? undefined : tone(mean(1 - front)));
    }
  };
  return {w, h, get, set, mix, add, plot, column, disc, flush};
}
export type Raster = ReturnType<typeof raster>;

/**
 * Braille strokes that glow: eight sharp dots per cell in the colour of the
 * brightest stroke crossing it, over a soft halo carried by the cell background.
 */
export function lumen(g: Grid, grey = false, aura = 0.07) {
  const dw = g.w * 2, dh = g.h * 4, cells = g.w * g.h;
  const bits = new Uint8Array(cells), level = new Float32Array(cells), color = new Int32Array(cells), halo = new Float32Array(cells * 3);
  const masks = [[1, 8], [2, 16], [4, 32], [64, 128]];
  const glow = (cell: number, c: number, amount: number): void => {
    halo[cell * 3] = halo[cell * 3]! + (c >> 16) * amount; halo[cell * 3 + 1] = halo[cell * 3 + 1]! + (c >> 8 & 255) * amount; halo[cell * 3 + 2] = halo[cell * 3 + 2]! + (c & 255) * amount;
  };
  /** `strength` in [0, 1] dims the dot and decides which stroke owns a shared cell. */
  const dot = (fx: number, fy: number, c: number, strength = 1): void => {
    const x = Math.round(fx), y = Math.round(fy);
    if (x < 0 || x >= dw || y < 0 || y >= dh || strength <= 0.04) return;
    const cell = (y >> 2) * g.w + (x >> 1);
    bits[cell] = bits[cell]! | masks[y & 3]![x & 1]!;
    if (strength >= level[cell]!) { level[cell] = strength; color[cell] = c; }
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: number, strength = 1): void => {
    const steps = Math.min(4 * (dw + dh), Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))) || 1;
    for (let i = 0; i <= steps; i++) dot(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, c, strength);
  };
  /** Light with no stroke of its own, in dot coordinates. */
  const shine = (fx: number, fy: number, c: number, amount: number): void => {
    const x = Math.floor(fx / 2), y = Math.floor(fy / 4);
    if (x >= 0 && x < g.w && y >= 0 && y < g.h && amount > 0) glow(y * g.w + x, c, amount);
  };
  const flush = (): void => {
    const tone = (c: number): string => toHex(grey ? greyOf(c) : c);
    for (let cell = 0; cell < cells; cell++) {
      const x = cell % g.w, y = (cell - x) / g.w;
      // The halo spreads one cell sideways and half a cell up and down before it is drawn.
      let r = 0, gr = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= g.w || ny < 0 || ny >= g.h) continue;
        const near = ny * g.w + nx, weight = (dx ? 0.35 : 1) * (dy ? 0.25 : 1), own = level[near]! * aura * weight, c = color[near]!;
        r += halo[near * 3]! * weight + (c >> 16) * own; gr += halo[near * 3 + 1]! * weight + (c >> 8 & 255) * own; b += halo[near * 3 + 2]! * weight + (c & 255) * own;
      }
      const most = Math.max(r, gr, b);
      if (most > 60) { r *= 60 / most; gr *= 60 / most; b *= 60 / most; }
      const lit = Math.max(r, gr, b) > 5;
      const back = lit ? Math.min(255, (PANEL >> 16) + r) << 16 | Math.min(255, (PANEL >> 8 & 255) + gr) << 8 | Math.min(255, (PANEL & 255) + b) : -1;
      if (bits[cell]) g.set(x, y, String.fromCharCode(0x2800 + bits[cell]!), tone(blend(lit ? back : PANEL, color[cell]!, 0.25 + 0.75 * Math.min(1, level[cell]!))), lit ? tone(back) : undefined, level[cell]! > 0.8);
      else if (lit) { const c = tone(back); g.set(x, y, ' ', c, c); }
    }
  };
  return {dw, dh, dot, line, shine, flush};
}
