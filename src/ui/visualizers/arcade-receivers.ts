import {panelBackground} from '../theme.js';
import {band, braille, clamp, fract, grid, hash, kick, mix, pixels, seconds, smooth, tri, type Builder} from './cell-canvas.js';
import {lettering} from './festive-receivers.js';

const pad = (n: number, width: number): string => String(Math.floor(n)).padStart(width, '0');
// A record going round at thirty-three and a third: the light lies across the grooves, the label turns, and the arm tracks inward.
const turntable: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const r = Math.max(2, Math.min(p.ph * 0.49, p.pw * 0.33)), cx = p.pw / 2 - r * 0.25, cy = p.ph / 2, spin = t * 3.49;
  for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) p.px(x, y, mix(panelBackground, '#3a2c20', 0.5));
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r * 1.2); x <= cx + r * 1.2; x++) {
    const dx = (x + 0.5 - cx) / 1.2, dy = y + 0.5 - cy, d = Math.hypot(dx, dy) / r;
    if (d > 1) continue;
    const a = Math.atan2(dy, dx);
    if (d < 0.07) p.px(x, y, '#c8ccd6');
    else if (d < 0.34) p.px(x, y, Math.abs(Math.sin(a - spin)) < 0.16 && d > 0.14 ? '#ffffff' : mix(g.paint.accent, '#000000', 0.15 + 0.2 * Math.sin((a - spin) * 2)));
    else {
      // Two fans of reflected light, fixed in the room; the grooves are what slides underneath them.
      const sheen = Math.max(0, Math.cos(a * 2 - 0.9)) ** 8, groove = fract(d * r * 0.9) < 0.5 ? 0.06 : 0, band2 = Math.abs(fract(d * 4.2 + 0.1) - 0.5) < 0.04 ? -0.05 : 0;
      p.px(x, y, mix('#08080a', '#c9ced8', clamp(0.05 + groove + band2 + sheen * 0.55 * (0.7 + 0.3 * Math.sin(d * r * 3)))));
    }
  }
  const pivot: [number, number] = [cx + r * 1.45, cy - r * 0.85], inward = 0.92 - 0.5 * fract(t / 120), swing = Math.PI * 0.62 + (1 - inward) * 0.5 + Math.sin(t * 3.49) * 0.006;
  const needle: [number, number] = [pivot[0] + Math.cos(swing) * r * 1.5, pivot[1] + Math.sin(swing) * r * 1.5];
  for (let s = 0; s <= 40; s++) p.px(Math.round(pivot[0] + (needle[0] - pivot[0]) * s / 40), Math.round(pivot[1] + (needle[1] - pivot[1]) * s / 40), '#d8dce6');
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]] as const) { p.px(Math.round(pivot[0]) + dx, Math.round(pivot[1]) + dy, '#8a8f9a'); p.px(Math.round(needle[0]) + dx, Math.round(needle[1]) + dy, g.paint.fan(0.9)); }
  p.flush();
  return g.finish();
};

const POST = ['RadioBIOS (C) 1994 Ciphore Systems', 'CPU: 486DX2 at 66 MHz', '', 'Memory Test: @ OK', '', 'Detecting IDE Primary Master ... WDC AC2850', 'Detecting IDE Primary Slave  ... None', 'Detecting Sound Card ......... SB16 at 220h IRQ 5', 'Detecting Tuner .............. FM/AM/SW ready', '', 'Starting RADIO-DOS...', '', 'HIMEM is testing extended memory...done.', 'C:\\>radiocli', '', '   R A D I O C L I', '   tuning in the world', ''];

// The machine waking up: a memory count racing to its total, a roll-call of hardware, then the prompt and the one command worth typing.
const bootSequence: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const local = t % 26, shown = Math.floor(local / 0.8), first = Math.max(0, Math.min(shown, POST.length) - g.h + 1);
  for (let row = 0; row < g.h; row++) {
    const index = first + row;
    if (index > shown || index >= POST.length) continue;
    const age = local - index * 0.8;
    let line = POST[index]!;
    if (line.includes('@')) line = line.replace('@', `${pad(Math.min(16384, age * 9000), 5)}K`);
    // The command at the prompt is typed by hand; everything else appears as fast as the machine can print it.
    if (line.startsWith('C:')) line = 'C:\\>' + 'radiocli'.slice(0, Math.floor(age * 6));
    const banner = line.startsWith('   ');
    g.write(0, row, line.slice(0, g.w), banner ? g.paint.accent : index === 0 ? g.paint.ink(1) : g.paint.ink(0.72));
    if (index === Math.min(shown, POST.length - 1) && fract(t * 2) < 0.5) g.set(Math.min(g.w - 1, line.length), row, '▁', g.paint.ink(1));
  }
  if (g.w > 60 && shown < 10) { g.write(g.w - 22, 0, '┌─────────────────┐', g.paint.fan(0.7)); g.write(g.w - 22, 1, '│ ENERGY ★ SAVER  │', g.paint.fan(0.7)); g.write(g.w - 22, 2, '└─────────────────┘', g.paint.fan(0.7)); }
  return g.finish();
};

// A mileage counter: the last wheel never stops, and each wheel to its left only turns while the one beside it passes nine.
const odometer: Builder = (pulse, width, height, theme, data) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const wheels = Math.max(2, Math.min(7, Math.floor(p.pw / 14))), scale = Math.max(1, Math.floor(Math.min((p.ph - 4) / 7, p.pw / (wheels * 7.5))));
  const cellW = 7 * scale, cellH = 7 * scale, left = Math.floor((p.pw - wheels * cellW) / 2), top = Math.floor((p.ph - cellH) / 2);
  const value = data?.listeningSeconds === undefined ? 123456 + t * 4.3 : Math.floor(data.listeningSeconds / 60);
  for (let wheel = 0; wheel < wheels; wheel++) {
    const place = wheels - 1 - wheel, turns = value / 10 ** place;
    // A wheel shows its whole digit until the wheel to its right is in the last tenth of a turn, then rolls with it.
    const lower = place === 0 ? fract(turns) : clamp((fract(turns) * 10 - 9));
    const digit = Math.floor(turns) % 10, roll = place === 0 ? fract(turns) : smooth(lower);
    const paper = place === 0 ? '#e8e2d0' : '#14161a', ink = place === 0 ? '#c0281e' : '#f0ece0';
    for (let y = 0; y < cellH; y++) for (let x = 0; x < cellW - 1; x++) {
      const drum = 1 - Math.abs(y / (cellH - 1) - 0.5) * 0.9, fy = y + roll * cellH;
      const which = fy >= cellH ? (digit + 1) % 10 : digit, gy = Math.floor((fy % cellH) / scale) - 1, gx = Math.floor(x / scale) - 1;
      p.px(left + wheel * cellW + x, top + y, mix('#000000', gx >= 0 && gx < 5 && lettering(String(which), gx, gy) ? ink : paper, 0.35 + 0.65 * drum));
    }
  }
  for (let x = left - 2; x < left + wheels * cellW + 1; x++) { p.px(x, top - 1, g.paint.ink(0.5)); p.px(x, top + cellH, g.paint.ink(0.5)); }
  p.flush();
  if (g.h > Math.ceil((top + cellH) / 2) + 1) g.write(Math.floor(g.w / 2) - 7, Math.ceil((top + cellH) / 2) + 1, 'MIN  ●  TOTAL', g.paint.ink(0.45));
  return g.finish();
};

const MORSE: Record<string, string> = {A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..'};
const SIGNAL = 'CQ CQ CQ DE RADIOCLI ON THE AIR TONIGHT K ';
const TAPE = (() => {
  // One unit per column: dot one on, dash three on, one off between marks, three between letters, seven between words.
  const marks: number[] = [], letters: string[] = [];
  for (const char of SIGNAL) {
    if (char === ' ') { for (let i = 0; i < 4; i++) { marks.push(0); letters.push(' '); } continue; }
    const startAt = marks.length;
    for (const mark of MORSE[char]!) { for (let i = 0; i < (mark === '.' ? 1 : 3); i++) marks.push(1); marks.push(0); }
    marks.push(0, 0);
    while (letters.length < marks.length) letters.push(letters.length === startAt ? char : ' ');
  }
  return {marks, letters};
})();

// A message coming in on the wire: marks inked on a moving tape, a sounder lamp keeping time, and the letters decoded underneath.
const telegraph: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const paper = mix(panelBackground, '#eadfc4', 0.9), mid = Math.floor(g.h / 2), tapeH = Math.max(1, Math.min(3, g.h - 4)), head = g.w - 8;
  const now = Math.floor(t * 12), length = TAPE.marks.length, on = TAPE.marks[now % length] === 1;
  for (let x = 0; x < head; x++) {
    const at = ((now - (head - 1 - x)) % length + length) % length;
    for (let y = 0; y < tapeH; y++) g.set(x, mid - Math.floor(tapeH / 2) + y, ' ', paper, paper);
    if (TAPE.marks[at]) g.set(x, mid, '━', '#1d1a16', paper, true);
    if (g.h >= 5 && TAPE.letters[at] !== ' ' && now - (head - 1 - x) >= 0) g.set(x, mid + Math.floor(tapeH / 2) + 1, TAPE.letters[at]!, g.paint.accent, undefined, true);
    if (g.h >= 6 && x % 6 === 0) g.set(x, mid - Math.floor(tapeH / 2) - 1, '·', g.paint.ink(0.3));
  }
  g.write(head + 1, mid, on ? '◉' : '○', on ? '#ffd24a' : g.paint.ink(0.3));
  g.write(head + 3, mid, on ? '))) ' : '    ', g.paint.ink(0.6));
  if (g.h >= 4) g.write(Math.max(0, head - 2), Math.max(0, mid - Math.floor(tapeH / 2) - 1), '▼', g.paint.ink(0.6));
  if (g.h >= 7) g.write(1, 0, `WIRE  ${pad(12 + band(3, t) * 4, 2)} WPM  ${fract(t) < 0.5 ? 'RX' : '  '}`, g.paint.ink(0.45));
  return g.finish();
};

// The mast itself: a lattice with a red lamp on top, and the signal leaving it in rings that thin out as they go.
const radioTower: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (hash(x * 1.3, y + 31) > 0.96) g.set(x, y, '·', g.paint.ink(0.14 + 0.3 * tri(t * 0.2 + hash(x, y))));
  const cx = b.dw / 2 - 0.5, base = b.dh - 2, top = b.dh * 0.14, steel = g.paint.ink(0.7);
  const halfAt = (y: number): number => 1 + (y - top) / (base - top) * b.dh * 0.2;
  for (const side of [-1, 1]) b.line(cx + side * halfAt(top), top, cx + side * halfAt(base), base, steel);
  const bays = Math.max(3, Math.round((base - top) / 7));
  for (let bay = 0; bay < bays; bay++) {
    const y0 = top + (base - top) * bay / bays, y1 = top + (base - top) * (bay + 1) / bays;
    b.line(cx - halfAt(y1), y1, cx + halfAt(y1), y1, steel);
    b.line(cx - halfAt(y0), y0, cx + halfAt(y1), y1, g.paint.ink(0.45)); b.line(cx + halfAt(y0), y0, cx - halfAt(y1), y1, g.paint.ink(0.45));
  }
  b.line(cx, top, cx, top - b.dh * 0.1, steel);
  for (let x = 0; x < b.dw; x++) b.dot(x, b.dh - 1, g.paint.ink(0.3));
  // Rings leave the antenna twice a second; only the sideways arcs are drawn, the way a broadcast is always drawn.
  for (let ring = 0; ring < 7; ring++) {
    const age = fract(t * 0.5 + ring / 7) , r = age * b.dw * 0.5, tone = mix(panelBackground, g.paint.fan(ring % 2 ? 0.7 : -0.5), (1 - age) ** 1.3 * (0.6 + 0.4 * kick(t)));
    for (const side of [-1, 1]) for (let i = -10; i <= 10; i++) { const a = i / 10 * 0.62; b.dot(cx + side * Math.cos(a) * r, top - b.dh * 0.06 + Math.sin(a) * r * 0.9, tone); }
  }
  b.flush();
  g.set(Math.floor(cx / 2), Math.max(0, Math.floor((top - b.dh * 0.1) / 4)), '●', fract(t * 0.7) < 0.5 ? '#ff3a3a' : mix(panelBackground, '#ff3a3a', 0.25), undefined, true);
  if (g.h >= 6) for (let hut = 0; hut < g.w / 14; hut++) {
    const x = Math.round((hut + hash(hut, 3)) * 14);
    if (Math.abs(x - g.w / 2) > 8) g.write(x, g.h - 1, '▟█▙', g.paint.ink(0.3)), g.set(x + 1, g.h - 1, '▪', mix(panelBackground, '#ffd98a', 0.5 + 0.5 * hash(hut, Math.floor(t / 3))), g.paint.ink(0.3));
  }
  return g.finish();
};

export const arcadeReceiverBuilders = {
  turntable,
  'boot-sequence': bootSequence,
  odometer,
  telegraph,
  'radio-tower': radioTower
};
