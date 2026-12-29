import {clamp, hash} from '../visualizers/cell-canvas.js';
import type {Game} from './types.js';

type Car = {ahead: number; lane: number; pace: number; paint: number};
type State = {w: number; h: number; x: number; speed: number; travel: number; steer: number; cars: Car[]; lives: number; crash: number; passed: number; over: boolean};
const DT = 0.032, ROAD_SPEED = 40;
const PAINTS = ['#ff5d73', '#35d0ff', '#ffd23a', '#7dff5a', '#f2f2f2'];
const BIG = {ascii: [' .--. ', '[_==_]', ' o  o '], fancy: [' ▄██▄ ', '██▀▀██', '▀▘  ▝▀']};
const MID = {ascii: ['[==]', 'o  o'], fancy: ['▟██▙', '▀  ▀']};
const backdropCache = new Map<number, {stars: Uint8Array; turf: Uint8Array}>();
function getBackdropMasks(w: number, h: number, horizon: number): {stars: Uint8Array; turf: Uint8Array} {
  const key = w * 2048 + h;
  let cached = backdropCache.get(key);
  if (!cached) {
    const stars = new Uint8Array(w * horizon);
    for (let y = 0; y < horizon; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) if (hash(x, y * 7 + 1) > 0.97) stars[rowOff + x] = 1;
    }
    const turf = new Uint8Array(w * (h - horizon));
    for (let y = horizon; y < h; y++) {
      const rowOff = (y - horizon) * w;
      for (let x = 0; x < w; x++) if (hash(x, y) > 0.94) turf[rowOff + x] = 1;
    }
    cached = {stars, turf};
    if (backdropCache.size >= 4) {
      const oldest = backdropCache.keys().next().value;
      if (oldest !== undefined) backdropCache.delete(oldest);
    }
    backdropCache.set(key, cached);
  }
  return cached;
}

/** How hard the road is bending at a distance along it. */
const bend = (at: number): number => Math.sin(at * 0.011) * 0.6 + Math.sin(at * 0.0043 + 1.3) * 0.5;
const spawn = (car: Car, random: () => number, far: number): void => { car.ahead = far; car.lane = [-0.55, 0, 0.55][Math.floor(random() * 3)]!; car.pace = 0.35 + 0.3 * random(); car.paint = Math.floor(random() * PAINTS.length); };

export const nightRacer: Game<State> = {
  id: 'night-racer',
  name: 'Night Racer',
  blurb: 'Hold the road and thread the traffic at speed',
  keys: 'Auto-drive · ←/→ steer · ↑ boost · ↓ brake',
  tickMs: DT * 1000,
  minCols: 20,
  minRows: 6,
  create(cols, rows, random) {
    const state: State = {w: cols, h: rows, x: 0, speed: 0, travel: 0, steer: 0, cars: [], lives: 3, crash: 0, passed: 0, over: false};
    for (let n = 0; n < 4; n++) { const car: Car = {ahead: 0, lane: 0, pace: 0, paint: 0}; spawn(car, random, 40 + n * 45 + random() * 20); state.cars.push(car); }
    return state;
  },
  step(state, keys, random, input) {
    if (state.over) return;
    const down = (key: 'left' | 'right' | 'up' | 'down'): boolean => keys.includes(key) || input?.held.has(key) === true;
    const wheel = Number(down('right')) - Number(down('left'));
    if (state.crash > 0) { state.crash = Math.max(0, state.crash - DT); return; }
    const offRoad = Math.abs(state.x) > 1;
    const target = down('down') ? 0 : offRoad ? 0.35 : down('up') ? 1 : 0.84;
    const deceleration = down('down') ? 1.8 : offRoad ? 1.6 : 0.42;
    state.speed += clamp(target - state.speed, -deceleration * DT, 0.85 * DT);
    // Build steering lock progressively and unwind it when the player centers the wheel.
    state.steer += clamp(wheel - state.steer, -7 * DT, 7 * DT);
    const drift = bend(state.travel) * state.speed * state.speed * 0.62;
    state.x = clamp(state.x + (state.steer * 2.2 * state.speed - drift) * DT, -1.5, 1.5);
    state.travel += state.speed * ROAD_SPEED * DT;
    for (const [index, car] of state.cars.entries()) {
      car.ahead -= (state.speed - car.pace * 0.45) * ROAD_SPEED * DT;
      if (car.ahead < 2.5 && car.ahead > -1 && Math.abs(car.lane - state.x) < 0.34 && state.speed > car.pace * 0.45) {
        state.crash = 1; state.speed = 0; state.steer = 0; state.x = clamp(state.x, -0.9, 0.9);
        if (--state.lives <= 0) state.over = true;
        spawn(car, random, 150 + random() * 60);
        break;
      } else if (car.ahead < -4) { state.passed++; spawn(car, random, 150 + random() * 80); }
      else car.ahead = Math.min(car.ahead, 165 + index * 36);
    }
  },
  draw(state, g, look) {
    const W = Math.min(g.w, state.w), H = Math.min(g.h, state.h), left = Math.floor((g.w - W) / 2), top = Math.floor((g.h - H) / 2), horizon = Math.max(1, Math.floor(H * 0.3));
    const sky = look.tone('#060a1c'), turf = look.tone('#0c2414'), tar = look.tone('#22242c');
    const stars = look.tone('#aab4d8'), grass = look.tone('#2c6a3a'), white = look.tone('#f2f2f2'), red = look.tone('#e8413a');
    const hillInk = look.tone('#141c3a'), dashInk = look.tone('#ffd870'), wheelInk = look.tone('#101014'), tailInk = look.tone('#ff3030'), crashInk = look.tone('#ff9a3a');
    const starGlyph = look.ascii ? '.' : '·', grassGlyph = look.ascii ? ',' : '„', hillGlyph = look.ascii ? '^' : '▄';
    const {stars: starMask, turf: turfMask} = getBackdropMasks(W, H, horizon);
    for (let y = 0; y < horizon; y++) {
      const py = top + y, rowOff = y * W;
      for (let x = 0; x < W; x++) g.set(left + x, py, starMask[rowOff + x] ? starGlyph : ' ', stars, sky);
    }
    // Hills on the skyline slide the other way as the road turns.
    const hillShift = bend(state.travel) * 40 + state.travel * 0.02;
    for (let x = 0; x < W; x++) { const tall = Math.round(1 + 1.6 * hash(Math.floor((x + hillShift) / 5), 7)); if (horizon - tall >= 0 && tall > 1) g.set(left + x, top + horizon - 1, hillGlyph, hillInk, sky); }
    const bendAhead = bend(state.travel + 60) * W * 0.42;
    const halfW = W * 0.5, steerFactor = state.x * W * 0.46;
    const centre = (p: number): number => halfW + bendAhead * (1 - p) * (1 - p) - steerFactor * p;
    const solid = !look.ascii && look.colour;
    const roadRows = H - horizon;
    for (let y = horizon; y < H; y++) {
      const p = (y - horizon + 1) / roadRows, half = p * W * 0.46, invHalf = 1 / half, mid = centre(p), band = Math.floor((22 / p + state.travel) / 12) % 2;
      const kerbCut = 1 - Math.max(0.06, 1.2 * invHalf), dashCut = Math.max(0.03, 0.55 * invHalf);
      const kerb = band ? red : white, py = top + y, rowOff = (y - horizon) * W;
      for (let x = 0; x < W; x++) {
        const off = (x + 0.5 - mid) * invHalf, absOff = off < 0 ? -off : off, px = left + x;
        if (absOff > 1) g.set(px, py, turfMask[rowOff + x] ? grassGlyph : ' ', grass, turf);
        else if (absOff > kerbCut) { if (solid) g.set(px, py, ' ', kerb, kerb); else g.set(px, py, off < 0 ? '/' : '\\', kerb, tar, true); }
        else if (absOff < dashCut && band) { if (solid) g.set(px, py, ' ', white, white); else g.set(px, py, '|', dashInk, tar); }
        else g.set(px, py, ' ', tar, tar);
      }
    }
    // Cars are drawn larger on a tall terminal, each character of the picture as a block of cells.
    const zoom = look.ascii ? 1 : Math.max(1, Math.min(4, Math.floor(H / 20)));
    const stamp = (art: readonly string[], x: number, y: number, k: number, paint: string, own = false): void => {
      const len = art.length;
      for (let n = 0; n < len; n++) {
        const line = art[n]!, lineHalf = Math.floor(line.length / 2), baseY = y - (len - 1 - n) * k - (k - 1);
        const isBottom = n === len - 1 && len > 1;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i]!;
          if (ch === ' ') continue;
          const ink = isBottom ? wheelInk : own && n === 1 && (i === 0 || i === line.length - 1) ? tailInk : paint;
          const baseX = x + (i - lineHalf) * k;
          for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
            const glyph = k > 1 ? (ch === '▀' || ch === '▘' || ch === '▝' ? (dy === 0 ? '█' : ' ') : ch === '▄' ? (dy === k - 1 ? '█' : ' ') : '█') : ch;
            if (glyph !== ' ') g.set(baseX + dx, baseY + dy, glyph, ink, tar, true);
          }
        }
      }
    };
    const sortedCars = state.cars.slice().sort((a, b) => b.ahead - a.ahead);
    for (let c = 0; c < sortedCars.length; c++) {
      const car = sortedCars[c]!;
      if (car.ahead < 0 || car.ahead > 230) continue;
      const p = 1 / (1 + car.ahead / 22), y = top + horizon + Math.round(p * (H - horizon - 1)), x = left + Math.round(centre(p) + car.lane * p * W * 0.46), paint = look.tone(PAINTS[car.paint]!);
      const art = p > 0.62 && H >= 12 ? (look.ascii ? BIG.ascii : BIG.fancy) : p > 0.34 ? (look.ascii ? MID.ascii : MID.fancy) : [p > 0.16 ? (look.ascii ? '[]' : '▄▄') : look.ascii ? '.' : '▪'];
      stamp(art, x, y, art.length === 3 ? zoom : art.length === 2 ? Math.ceil(zoom / 2) : 1, paint);
    }
    stamp(H >= 12 ? (look.ascii ? BIG.ascii : BIG.fancy) : look.ascii ? MID.ascii : MID.fancy, left + Math.floor(W / 2), top + H - 1, zoom, state.crash > 0 ? crashInk : red, true);
    if (state.crash > 0 && !state.over) g.write(left + Math.floor(W / 2) - 3, top + Math.floor(H / 2), 'CRASH!', crashInk);
  },
  status: state => ({score: Math.floor(state.travel / 10) + state.passed * 25, over: state.over, lives: state.lives, note: `${Math.round(state.speed * 190)} km/h`})
};
