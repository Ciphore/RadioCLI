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
const distance = (a: number, b: number): number => {
  const dr = (a >> 16) - (b >> 16);
  const dg = (a >> 8 & 255) - (b >> 8 & 255);
  const db = (a & 255) - (b & 255);
  return dr * dr + dg * dg + db * db;
};
const LUMEN_MASKS = new Uint8Array([1, 8, 2, 16, 4, 32, 64, 128]);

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
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(h - 1, Math.ceil(cy + ry));
    const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(w - 1, Math.ceil(cx + rx));
    const invRx = 1 / rx, invRy = 1 / ry;
    const maxD = 1 + 0.5 * invRy;
    const maxD2 = maxD * maxD;
    for (let y = y0; y <= y1; y++) {
      const ny = (y + 0.5 - cy) * invRy;
      const ny2 = ny * ny;
      if (ny2 >= maxD2) continue;
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) * invRx;
        const d2 = nx * nx + ny2;
        if (d2 >= maxD2) continue;
        const d = Math.sqrt(d2);
        const cover = Math.min(1, (1 - d) * ry + 0.5);
        if (cover > 0) mix(x, y, paint(d, x, y), opacity * cover);
      }
    }
  };
  const flush = (): void => {
    let lastIn = -1, lastOut = '';
    const tone = (c: number): string => {
      if (c === lastIn) return lastOut;
      lastIn = c;
      lastOut = toHex(grey ? greyOf(c) : c);
      return lastOut;
    };
    const gw = g.w, gh = g.h;
    for (let cy = 0; cy < gh; cy++) {
      const rowBase = cy * 2 * w;
      for (let cx = 0; cx < gw; cx++) {
        const i = rowBase + cx * 2;
        const q0 = px[i]!, q1 = px[i + 1]!, q2 = px[i + w]!, q3 = px[i + w + 1]!;
        if (q0 === q1 && q1 === q2 && q2 === q3) {
          if (q0 >= 0) { const c = tone(q0); g.set(cx, cy, ' ', c, c); }
          continue;
        }
        const c0 = q0 < 0 ? PANEL : q0, c1 = q1 < 0 ? PANEL : q1;
        const c2 = q2 < 0 ? PANEL : q2, c3 = q3 < 0 ? PANEL : q3;
        // Seed two clusters with the pair of pixels furthest apart; the rest join the nearer one.
        let a = 0, b = 1, far = q0 === q1 ? 0 : distance(c0, c1) + 1;
        let d = q0 === q2 ? 0 : distance(c0, c2) + 1; if (d > far) { far = d; a = 0; b = 2; }
        d = q0 === q3 ? 0 : distance(c0, c3) + 1; if (d > far) { far = d; a = 0; b = 3; }
        d = q1 === q2 ? 0 : distance(c1, c2) + 1; if (d > far) { far = d; a = 1; b = 2; }
        d = q1 === q3 ? 0 : distance(c1, c3) + 1; if (d > far) { far = d; a = 1; b = 3; }
        d = q2 === q3 ? 0 : distance(c2, c3) + 1; if (d > far) { a = 2; b = 3; }
        const seedA = a === 0 ? c0 : a === 1 ? c1 : a === 2 ? c2 : c3;
        const seedB = b === 1 ? c1 : b === 2 ? c2 : c3;
        const s0 = a === 0 ? 0 : distance(c0, seedA) <= distance(c0, seedB) ? 0 : 1;
        const s1 = a === 1 ? 0 : b === 1 ? 1 : distance(c1, seedA) <= distance(c1, seedB) ? 0 : 1;
        const s2 = a === 2 ? 0 : b === 2 ? 1 : distance(c2, seedA) <= distance(c2, seedB) ? 0 : 1;
        const s3 = b === 3 ? 1 : distance(c3, seedA) <= distance(c3, seedB) ? 0 : 1;
        let mask = (s0 === 0 ? 1 : 0) | (s1 === 0 ? 2 : 0) | (s2 === 0 ? 4 : 0) | (s3 === 0 ? 8 : 0);
        let r0 = 0, g0 = 0, b0 = 0, n0 = 0, bare0 = true;
        let r1 = 0, g1 = 0, b1 = 0, n1 = 0, bare1 = true;
        if (s0 === 0) { r0 += c0 >> 16; g0 += c0 >> 8 & 255; b0 += c0 & 255; n0++; if (q0 >= 0) bare0 = false; }
        else { r1 += c0 >> 16; g1 += c0 >> 8 & 255; b1 += c0 & 255; n1++; if (q0 >= 0) bare1 = false; }
        if (s1 === 0) { r0 += c1 >> 16; g0 += c1 >> 8 & 255; b0 += c1 & 255; n0++; if (q1 >= 0) bare0 = false; }
        else { r1 += c1 >> 16; g1 += c1 >> 8 & 255; b1 += c1 & 255; n1++; if (q1 >= 0) bare1 = false; }
        if (s2 === 0) { r0 += c2 >> 16; g0 += c2 >> 8 & 255; b0 += c2 & 255; n0++; if (q2 >= 0) bare0 = false; }
        else { r1 += c2 >> 16; g1 += c2 >> 8 & 255; b1 += c2 & 255; n1++; if (q2 >= 0) bare1 = false; }
        if (s3 === 0) { r0 += c3 >> 16; g0 += c3 >> 8 & 255; b0 += c3 & 255; n0++; if (q3 >= 0) bare0 = false; }
        else { r1 += c3 >> 16; g1 += c3 >> 8 & 255; b1 += c3 & 255; n1++; if (q3 >= 0) bare1 = false; }
        // Keep the top-left pixel in the foreground so neighbouring cells choose the same family of glyphs.
        let front = 0;
        if (!(mask & 1)) { mask = ~mask & 15; front = 1; }
        if (front === 0 ? bare0 : bare1) { mask = ~mask & 15; front = 1 - front; }
        const frontMean = front === 0
          ? Math.round(r0 / n0) << 16 | Math.round(g0 / n0) << 8 | Math.round(b0 / n0)
          : Math.round(r1 / n1) << 16 | Math.round(g1 / n1) << 8 | Math.round(b1 / n1);
        const backBare = front === 0 ? bare1 : bare0;
        const backMean = backBare ? -1 : front === 0
          ? Math.round(r1 / n1) << 16 | Math.round(g1 / n1) << 8 | Math.round(b1 / n1)
          : Math.round(r0 / n0) << 16 | Math.round(g0 / n0) << 8 | Math.round(b0 / n0);
        g.set(cx, cy, QUADRANTS[mask]!, tone(frontMean), backBare ? undefined : tone(backMean));
      }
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
  const active = new Uint8Array(cells);
  const glow = (cell: number, c: number, amount: number): void => {
    halo[cell * 3] = halo[cell * 3]! + (c >> 16) * amount;
    halo[cell * 3 + 1] = halo[cell * 3 + 1]! + (c >> 8 & 255) * amount;
    halo[cell * 3 + 2] = halo[cell * 3 + 2]! + (c & 255) * amount;
    active[cell] = 1;
  };
  /** `strength` in [0, 1] dims the dot and decides which stroke owns a shared cell. */
  const dot = (fx: number, fy: number, c: number, strength = 1): void => {
    const x = Math.round(fx), y = Math.round(fy);
    if (x < 0 || x >= dw || y < 0 || y >= dh || strength <= 0.04) return;
    const cell = (y >> 2) * g.w + (x >> 1);
    bits[cell] = bits[cell]! | LUMEN_MASKS[((y & 3) << 1) | (x & 1)]!;
    active[cell] = 1;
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
    const gw = g.w, gh = g.h;
    const panelR = PANEL >> 16, panelG = PANEL >> 8 & 255, panelB = PANEL & 255;
    for (let y = 0; y < gh; y++) {
      const y0 = y > 0 ? y - 1 : 0, y1 = y + 1 < gh ? y + 1 : gh - 1;
      for (let x = 0; x < gw; x++) {
        const cell = y * gw + x;
        const x0 = x > 0 ? x - 1 : 0, x1 = x + 1 < gw ? x + 1 : gw - 1;
        // The halo spreads one cell sideways and half a cell up and down before it is drawn.
        let r = 0, gr = 0, b = 0;
        for (let ny = y0; ny <= y1; ny++) {
          const wy = ny !== y ? 0.25 : 1;
          const rowOffset = ny * gw;
          for (let nx = x0; nx <= x1; nx++) {
            const near = rowOffset + nx;
            if (!active[near]) continue;
            const weight = (nx !== x ? 0.35 : 1) * wy;
            const own = level[near]! * aura * weight, c = color[near]!;
            const h3 = near * 3;
            r += halo[h3]! * weight + (c >> 16) * own;
            gr += halo[h3 + 1]! * weight + (c >> 8 & 255) * own;
            b += halo[h3 + 2]! * weight + (c & 255) * own;
          }
        }
        const most = Math.max(r, gr, b);
        if (most > 60) { const s = 60 / most; r *= s; gr *= s; b *= s; }
        const lit = most > 5;
        const back = lit ? Math.min(255, panelR + r) << 16 | Math.min(255, panelG + gr) << 8 | Math.min(255, panelB + b) : -1;
        if (bits[cell]) g.set(x, y, String.fromCharCode(0x2800 + bits[cell]!), tone(blend(lit ? back : PANEL, color[cell]!, 0.25 + 0.75 * Math.min(1, level[cell]!))), lit ? tone(back) : undefined, level[cell]! > 0.8);
        else if (lit) { const c = tone(back); g.set(x, y, ' ', c, c); }
      }
    }
  };
  return {dw, dh, dot, line, shine, flush};
}
