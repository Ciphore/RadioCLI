import {panelBackground} from '../theme.js';
import {band, fract, grid, mix, pixels, seconds, type Builder, type Pixels} from './cell-canvas.js';
import {lettering} from './festive-receivers.js';

const pad2 = (n: number): string => String(Math.floor(n)).padStart(2, '0');
const clock = (t: number): string => `${pad2(t / 60 % 100)}:${pad2(t % 60)}`;
/** Pixel lettering with the unlit segments faintly visible, the way a fluorescent tube shows its ghosts. */
const glass = (p: Pixels, text: string, left: number, top: number, scale: number, lit: string, ghost?: string): void => {
  for (let y = 0; y < 5 * scale; y++) for (let x = 0; x < (text.length * 6 - 1) * scale; x++) {
    const fx = Math.floor(x / scale), fy = Math.floor(y / scale);
    if (lettering(text, fx, fy)) p.px(left + x, top + y, lit);
    else if (ghost && fx % 6 !== 5 && lettering('8'.repeat(text.length), fx, fy) && /\d/.test(text[Math.floor(fx / 6)] ?? '')) p.px(left + x, top + y, ghost);
  }
};

// A fluorescent analyser: every band a ladder of bright bricks behind a fine mesh, with a cap that hangs before it falls.
const vfdSpectrum: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const scaleW = g.w >= 30 ? 4 : 0, pitch = g.w >= 60 ? 4 : 3;
  const bands = Math.max(1, Math.floor((g.w - scaleW) / pitch)), rows = g.h - (g.h >= 6 ? 1 : 0);
  const left = scaleW + Math.floor((g.w - scaleW - bands * pitch) / 2);
  const tube = g.paint.accent, hot = g.paint.fan(0.95), off = mix(panelBackground, tube, 0.1);
  for (let row = 0; row < rows && scaleW; row += 2) g.write(0, row, String(-row * 3).padStart(3), mix(panelBackground, tube, 0.4));
  for (let b = 0; b < bands; b++) {
    const level = band(b * 24 / bands, t) * rows;
    let peak = level;
    for (let k = 1; k < 12; k++) peak = Math.max(peak, band(b * 24 / bands, t - k * 0.08) * rows - Math.max(0, k - 4) * 0.5);
    for (let row = 0; row < rows; row++) {
      const up = rows - 1 - row, lit = up < Math.round(level), cap = up === Math.round(peak);
      for (let w = 0; w < pitch - 1; w++) g.set(left + b * pitch + w, row, lit || cap ? '▬' : '─', cap ? '#ffffff' : lit ? (up > rows * 0.72 ? hot : mix(tube, '#ffffff', 0.1)) : off, undefined, lit);
    }
    if (rows < g.h && b % 3 === 0) g.write(left + b * pitch, g.h - 1, ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'][Math.floor(b / 3) % 10]!.slice(0, pitch * 3 - 1), mix(panelBackground, tube, 0.4));
  }
  return g.finish();
};

// Nothing but the time: tall segmented digits, a blinking colon, and a thin row of level lamps underneath.
const segmentClock: Builder = (pulse, width, height, theme, data) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const tube = g.paint.accent, ghost = mix(panelBackground, tube, 0.1);
  const elapsed = data?.stopwatchSeconds ?? t;
  const text = `${pad2(elapsed / 60)}:${pad2(elapsed % 60)}`;
  const digitWidth = text.length * 6 - 1;
  const lit = mix(tube, '#ffffff', 0.3);
  if (p.pw < digitWidth || p.ph < 5) {
    g.write(Math.max(0, Math.floor((g.w - text.length) / 2)), Math.floor(g.h / 2), text, lit, panelBackground);
    return g.finish();
  }
  const scale = Math.max(1, Math.floor(Math.min((p.ph - (p.ph >= 12 ? 5 : 0)) / 5, p.pw * 0.92 / digitWidth)));
  const left = Math.floor((p.pw - digitWidth * scale) / 2), top = Math.max(0, Math.floor((p.ph - 5 * scale) / 2) - (p.ph >= 12 ? 2 : 0));
  glass(p, text, left, top, scale, lit, ghost);
  if (fract(t) < 0.5) {
    const colon = left + (text.indexOf(':') * 6 + 2) * scale;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      p.px(colon + dx, top + scale + dy, lit);
      p.px(colon + dx, top + 3 * scale + dy, lit);
    }
  }
  const lampCount = Math.floor(digitWidth * scale / 3);
  if (p.ph >= 12) for (let lamp = 0; lamp < lampCount; lamp++) {
    const on = lamp / lampCount < band(4, t) * 1.2;
    for (let w = 0; w < 2; w++) p.px(left + lamp * 3 + w, top + 5 * scale + 3, on ? (lamp / lampCount > 0.8 ? g.paint.fan(0.95) : tube) : ghost);
  }
  p.flush();
  return g.finish();
};

// A disc at speed: the rainbow that slides round a spinning CD, and the track counter beside it.
const compactDisc: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const r = Math.max(2, Math.min(p.ph * 0.48, p.pw * 0.3)), cx = p.pw > r * 4.4 ? p.pw * 0.32 : p.pw / 2, cy = p.ph / 2;
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy) / r;
    if (d > 1 || d < 0.1) continue;
    const a = Math.atan2(dy, dx);
    // Two bright fans, opposite each other, sweep round; inside them the colour depends on the radius.
    const fan = Math.max(0, Math.cos((a - t * 1.6) * 2)) ** 6;
    const silver = mix('#4a5060', '#d6dae4', 0.35 + 0.3 * Math.sin(a * 3 + t * 5) * (d > 0.3 ? 1 : 0));
    p.px(x, y, d < 0.3 ? (d < 0.16 ? '#c8ccd6' : mix(silver, '#000000', 0.3)) : mix(silver, g.paint.fan(Math.sin(d * 9 - t * 0.7)), fan * 0.9));
  }
  p.flush();
  if (p.pw > r * 4.4) {
    const x = Math.floor((cx + r) ) + 4, track = 1 + Math.floor(t / 20) % 12, tube = g.paint.accent;
    const lines = ['COMPACT DISC', '', `TRACK  ${pad2(track)}`, `TIME   ${clock(t % 20 + track * 7)}`, '', `${'▮'.repeat(1 + Math.floor(t / 20) % 12)}${'▯'.repeat(11 - Math.floor(t / 20) % 12)}`, fract(t) < 0.5 ? '► PLAY' : '  PLAY'];
    const top = Math.max(0, Math.floor((g.h - lines.length) / 2));
    lines.forEach((line, i) => { if (top + i < g.h) g.write(x, top + i, line.slice(0, g.w - x), i === 0 ? g.paint.ink(0.5) : tube); });
  }
  return g.finish();
};

export const deckReceiverBuilders = {
  'vfd-spectrum': vfdSpectrum,
  'segment-clock': segmentClock,
  'compact-disc': compactDisc,
};
