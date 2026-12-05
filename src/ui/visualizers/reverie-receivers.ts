import {panelBackground} from '../theme.js';
import {braille, clamp, fract, grid, hash, mix, mulberry, pixels, replay, seconds, smooth, tri, type Builder, type Run} from './cell-canvas.js';

const fold = (distance: number, range: number): number => range > 0 ? range - Math.abs(((distance % (2 * range)) + 2 * range) % (2 * range) - range) : 0;

const SHAPES = [[[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [1, 0], [2, 0], [2, 1]], [[0, 0], [1, 0], [2, 0], [0, 1]], [[1, 0], [2, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]]];
type Well = {cells: Uint8Array; piece: number[][]; kind: number; x: number; y: number; target: number; random: () => number; lines: number; flash: number[]};
const wells = new Map<string, Run<Well>>();

// Falling blocks, played by something patient: every piece is turned, steered to the lowest gap, and dropped; full rows flash and go.
const fallingBlocks: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const columns = Math.max(4, Math.min(Math.floor(g.w / 2), g.h >= 12 ? 14 : 24)), rows = Math.max(4, g.h);
  const left = Math.floor((g.w - columns * 2) / 2);
  const fits = (well: Well, piece: number[][], x: number, y: number): boolean => piece.every(([px, py]) => x + px! >= 0 && x + px! < columns && y + py! < rows && (y + py! < 0 || !well.cells[(y + py!) * columns + x + px!]));
  const turn = (piece: number[][]): number[][] => { const tall = Math.max(...piece.map(c => c[1]!)); return piece.map(([x, y]) => [tall - y!, x!]); };
  const spawn = (well: Well): void => {
    well.kind = Math.floor(well.random() * 7);
    let best = Infinity;
    let piece = SHAPES[well.kind]!;
    // Try every turn in every column; keep whichever lands lowest and leaves the fewest holes under it.
    for (let r = 0; r < 4; r++) {
      const wide = Math.max(...piece.map(c => c[0]!)) + 1;
      for (let x = 0; x <= columns - wide; x++) {
        let y = -4;
        while (fits(well, piece, x, y + 1)) y++;
        let holes = 0;
        for (const [px, py] of piece) for (let below = y + py! + 1; below < rows; below++) { if (well.cells[below * columns + x + px!] || piece.some(c => c[0] === px && y + c[1]! === below)) break; holes++; }
        const score = -y * 3 + holes * 4 + well.random() * 0.5 - piece.filter(c => y + c[1]! === rows - 1).length;
        if (score < best) { best = score; well.piece = piece; well.target = x; }
      }
      piece = turn(piece);
    }
    well.x = Math.floor(columns / 2) - 1; well.y = -2;
  };
  const tick = (well: Well): void => {
    if (well.flash.length) {
      for (const row of well.flash.sort((a, b) => a - b)) { well.cells.copyWithin(columns, 0, row * columns); well.cells.fill(0, 0, columns); }
      well.flash = []; return;
    }
    if (well.x !== well.target) well.x += Math.sign(well.target - well.x);
    if (fits(well, well.piece, well.x, well.y + 1)) { well.y++; return; }
    let over = false;
    for (const [px, py] of well.piece) { if (well.y + py! < 0) over = true; else well.cells[(well.y + py!) * columns + well.x + px!] = well.kind + 1; }
    for (let row = 0; row < rows; row++) if (well.cells.subarray(row * columns, (row + 1) * columns).every(Boolean)) { well.flash.push(row); well.lines++; }
    if (over) well.cells.fill(0);
    spawn(well);
  };
  const life = 900, step = Math.floor(pulse);
  const well = replay(wells, `${columns}x${rows}`, Math.floor(step / life), step % life, epoch => {
    const fresh: Well = {cells: new Uint8Array(columns * rows), piece: [], kind: 0, x: 0, y: 0, target: 0, random: mulberry(epoch * 3571 + columns), lines: 0, flash: []};
    spawn(fresh);
    return fresh;
  }, tick);
  const tone = (kind: number): string => g.paint.fan(kind / 3 - 1);
  const brick = (x: number, y: number, color: string): void => { if (y >= 0) { g.set(left + x * 2, y, '▐', mix(color, '#ffffff', 0.35), color); g.set(left + x * 2 + 1, y, '▌', mix(color, '#000000', 0.35), color); } };
  for (let y = 0; y < rows; y++) {
    g.set(left - 1, y, '│', g.paint.ink(0.4)); g.set(left + columns * 2, y, '│', g.paint.ink(0.4));
    for (let x = 0; x < columns; x++) {
      const kind = well.cells[y * columns + x]!;
      if (well.flash.includes(y)) brick(x, y, '#ffffff'); else if (kind) brick(x, y, tone(kind - 1)); else g.set(left + x * 2, y, '·', g.paint.ink(0.1));
    }
  }
  for (const [px, py] of well.piece) brick(well.x + px!, well.y + py!, mix(tone(well.kind), '#ffffff', 0.2));
  if (left > 14) { g.write(left + columns * 2 + 3, 1, 'LINES', g.paint.ink(0.5)); g.write(left + columns * 2 + 3, 2, String(well.lines).padStart(5, '0'), g.paint.accent); }
  return g.finish();
};

// Two paddles and a ball, rallying for ever: neither misses, and the score only goes up when the ball is feeling generous.
const paddleBall: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const ink = g.paint.ink(0.95);
  for (let y = 0; y < p.ph; y += 3) p.px(Math.floor(p.pw / 2), y, g.paint.ink(0.3));
  const bx = 3 + fold(t * p.pw * 0.42, p.pw - 7), by = fold(t * p.ph * 0.33 + 3, p.ph - 1);
  const paddle = Math.max(2, Math.round(p.ph * 0.24));
  [2, p.pw - 3].forEach((x, side) => {
    // Each paddle drifts towards the ball, a little late when the ball is far away.
    const near = side ? bx / p.pw : 1 - bx / p.pw;
    const aim = clamp(by + (1 - near) * Math.sin(t * 1.3 + side * 2) * p.ph * 0.25 - paddle / 2, 0, p.ph - paddle);
    for (let y = 0; y < paddle; y++) p.px(x, Math.round(aim) + y, ink);
  });
  for (let trail = 3; trail >= 0; trail--) {
    const tx = 3 + fold((t - trail * 0.03) * p.pw * 0.42, p.pw - 7), ty = fold((t - trail * 0.03) * p.ph * 0.33 + 3, p.ph - 1);
    p.px(Math.round(tx), Math.round(ty), trail ? mix(panelBackground, g.paint.accent, 0.5 - trail * 0.12) : mix(g.paint.accent, '#ffffff', 0.6));
  }
  p.flush();
  const rallies = Math.floor(t * 0.42 / 2);
  g.write(Math.floor(g.w / 2) - 5, 0, String(Math.floor(rallies / 2) % 100).padStart(2, '0'), g.paint.ink(0.5));
  g.write(Math.floor(g.w / 2) + 4, 0, String(Math.floor((rallies + 1) / 2) % 100).padStart(2, '0'), g.paint.ink(0.5));
  return g.finish();
};

// A heart monitor: the trace sweeps left to right behind a gap, spiking once a beat, with the rate and a small heart keeping time.
const heartbeat: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (x % 8 === 0 || y % 3 === 0) g.set(x, y, x % 8 === 0 && y % 3 === 0 ? '┼' : x % 8 === 0 ? '│' : '─', g.paint.ink(0.08));
  const beat = (phase: number): number => {
    // P wave, the sharp QRS complex, then the slow T wave.
    const f = fract(phase);
    return 0.12 * Math.exp(-(((f - 0.16) / 0.04) ** 2)) - 0.18 * Math.exp(-(((f - 0.28) / 0.022) ** 2)) + Math.exp(-(((f - 0.33) / 0.028) ** 2)) - 0.28 * Math.exp(-(((f - 0.385) / 0.024) ** 2)) + 0.22 * Math.exp(-(((f - 0.6) / 0.07) ** 2));
  };
  const speed = 46, head = (t * speed) % b.dw, mid = b.dh * 0.62, tall = b.dh * 0.52;
  let last = mid;
  for (let x = 0; x < b.dw; x++) {
    const behind = ((head - x) % b.dw + b.dw) % b.dw;
    const y = mid - beat(t - behind / speed) * tall;
    if (behind < b.dw - 10) b.line(x, last, x, y, mix(panelBackground, g.paint.accent, clamp(1.15 - behind / b.dw)));
    last = y;
  }
  b.flush();
  g.set(Math.floor(head / 2), Math.floor((mid - beat(t) * tall) / 4), '●', '#ffffff', undefined, true);
  const thump = Math.exp(-(((fract(t) - 0.33) / 0.12) ** 2));
  if (g.w > 30) { g.write(g.w - 9, 0, thump > 0.35 ? '♥' : '♡', g.paint.fan(0.95)); g.write(g.w - 7, 0, ' 60 bpm', g.paint.ink(0.8), panelBackground); }
  return g.finish();
};

// An hourglass: the top empties grain by grain through the neck, the heap below grows, and then it is turned over.
const hourglass: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const local = t % 24, run = clamp(local / 20), flip = local > 20 ? smooth((local - 20) / 4) : 0;
  const cx = p.pw / 2, cy = p.ph / 2, half = Math.max(2, p.ph * 0.46), wideAt = (v: number): number => (0.06 + 0.94 * Math.abs(v) ** 0.9) * half * 1.25;
  const sand = g.paint.accent, frame = g.paint.ink(0.75), angle = flip * Math.PI, ca = Math.cos(angle), sa = Math.sin(angle);
  for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) {
    // Work in the glass's own frame, so the turn at the end carries the sand with it.
    const dx = (x + 0.5 - cx) / 1.0, dy = y + 0.5 - cy;
    const u = dx * ca + dy * sa, v = (dy * ca - dx * sa) / half;
    if (Math.abs(v) > 1.08) continue;
    const reach = wideAt(clamp(v, -1, 1));
    if (Math.abs(v) > 1) { if (Math.abs(u) < half * 1.35) p.px(x, y, frame); continue; }
    if (Math.abs(u) > reach) continue;
    if (Math.abs(Math.abs(u) - reach) < 1) { p.px(x, y, g.paint.ink(0.45)); continue; }
    const top = v < 0;
    // Top: a level that sinks and dimples in the middle. Bottom: a cone that rises.
    const filled = top ? -v < (1 - run) ** 0.6 - 0.12 * (1 - Math.abs(u) / (reach + 0.1)) * (run > 0 ? 1 : 0)
      : v > 1 - run ** 0.6 * 0.9 + Math.abs(u) / (half * 1.25) * 0.5 * (run < 1 ? 1 : 0.4);
    if (filled) p.px(x, y, mix(sand, panelBackground, 0.25 * hash(x, y)));
    else if (!top && run > 0 && run < 1 && Math.abs(u) < 0.6 && hash(Math.floor(v * 40 - t * 30), 1) > 0.35) p.px(x, y, mix(sand, '#ffffff', 0.4));
  }
  p.flush();
  return g.finish();
};

const CHORES = ['Reticulating splines', 'Warming up the valves', 'Untangling headphone cables', 'Rewinding the tape', 'Tuning the fourth string', 'Dusting the stylus', 'Counting the stars', 'Aligning the antenna', 'Polishing the dial', 'Buffering good vibes', 'Asking the cat to move', 'Waiting for the bridge', 'Finding the lost chord', 'Charging the flux capacitor'];

// The installer that never finishes: a list of important-sounding jobs, each with its own bar, some of them going backwards.
const progressBars: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const label = Math.min(30, Math.floor(g.w * 0.42)), bar = Math.max(4, g.w - label - 8);
  const first = Math.floor(t / 2.6);
  for (let row = 0; row < g.h; row++) {
    const job = first + row - (g.h - 1), started = t - job * 2.6;
    if (job < 0 || started < 0) continue;
    const pace = 0.06 + 0.2 * hash(job, 1);
    // Most jobs finish. Some stall at ninety-nine. One in a while changes its mind.
    let done = clamp(started * pace);
    if (hash(job, 2) > 0.8) done = Math.min(done, 0.99);
    if (hash(job, 3) > 0.86) done = clamp(0.5 + 0.4 * Math.sin(started * 0.5));
    const name = CHORES[job % CHORES.length]!;
    const finished = done >= 1;
    g.write(0, row, (name + (finished ? '' : '.'.repeat(1 + Math.floor(t * 2) % 3))).slice(0, label).padEnd(label), finished ? g.paint.ink(0.4) : g.paint.ink(0.85));
    const cells = done * bar, whole = Math.floor(cells);
    g.write(label + 1, row, '█'.repeat(whole), finished ? g.paint.ink(0.35) : g.paint.fan(tri(job * 0.17) * 2 - 1));
    if (whole < bar) g.set(label + 1 + whole, row, ' ▏▎▍▌▋▊▉'[Math.floor((cells - whole) * 8)]!, g.paint.fan(tri(job * 0.17) * 2 - 1));
    for (let x = whole + 1; x < bar; x++) g.set(label + 1 + x, row, '░', g.paint.ink(0.14));
    g.write(label + bar + 2, row, finished ? ' ok ' : `${String(Math.floor(done * 100)).padStart(3)}%`, finished ? g.paint.accent : g.paint.ink(0.7));
  }
  return g.finish();
};

export const reverieReceiverBuilders = {
  'falling-blocks': fallingBlocks,
  'paddle-ball': paddleBall,
  heartbeat,
  hourglass,
  'progress-bars': progressBars,
};
