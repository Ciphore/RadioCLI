import {clamp, hash} from '../visualizers/cell-canvas.js';
import type {Game} from './types.js';

type Car = {ahead: number; lane: number; pace: number; paint: number};
type State = {w: number; h: number; x: number; speed: number; travel: number; steer: number; cars: Car[]; lives: number; crash: number; passed: number; over: boolean};
const DT = 0.032, ROAD_SPEED = 40;
const PAINTS = ['#ff5d73', '#35d0ff', '#ffd23a', '#7dff5a', '#f2f2f2'];
const BIG = {ascii: [' .--. ', '[_==_]', ' o  o '], fancy: [' ▄██▄ ', '██▀▀██', '▀▘  ▝▀']};
const MID = {ascii: ['[==]', 'o  o'], fancy: ['▟██▙', '▀  ▀']};

/** How hard the road is bending at a distance along it. */
const bend = (at: number): number => Math.sin(at * 0.011) * 0.6 + Math.sin(at * 0.0043 + 1.3) * 0.5;
const spawn = (car: Car, random: () => number, far: number): void => { car.ahead = far; car.lane = [-0.55, 0, 0.55][Math.floor(random() * 3)]!; car.pace = 0.35 + 0.3 * random(); car.paint = Math.floor(random() * PAINTS.length); };

export const nightRacer: Game<State> = {
  id: 'night-racer',
  name: 'Night Racer',
  blurb: 'Hold the road and thread the traffic at speed',
  keys: 'Hold ↑ to accelerate · ←/→ steer · ↓ brake',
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
    // The wheel turns and the pedals work for as long as their keys are held.
    const down = (key: 'left' | 'right' | 'up' | 'down'): boolean => keys.includes(key) || input?.held.has(key) === true;
    const throttle = down('down') ? -1.8 : down('up') ? 0.68 : -0.42;
    const wheel = Number(down('right')) - Number(down('left'));
    if (state.crash > 0) { state.crash = Math.max(0, state.crash - DT); return; }
    const top = Math.abs(state.x) > 1 ? 0.35 : 1;
    state.speed = clamp(state.speed + throttle * DT, 0, 1);
    if (state.speed > top) state.speed = Math.max(top, state.speed - 1.6 * DT);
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
    for (let y = 0; y < horizon; y++) for (let x = 0; x < W; x++) g.set(left + x, top + y, hash(x, y * 7 + 1) > 0.97 ? (look.ascii ? '.' : '·') : ' ', stars, sky);
    // Hills on the skyline slide the other way as the road turns.
    for (let x = 0; x < W; x++) { const tall = Math.round(1 + 1.6 * hash(Math.floor((x + bend(state.travel) * 40 + state.travel * 0.02) / 5), 7)); if (horizon - tall >= 0 && tall > 1) g.set(left + x, top + horizon - 1, look.ascii ? '^' : '▄', look.tone('#141c3a'), sky); }
    const centre = (p: number): number => W / 2 + bend(state.travel + 60) * (1 - p) ** 2 * W * 0.42 - state.x * p * W * 0.46;
    const solid = !look.ascii && look.colour;
    for (let y = horizon; y < H; y++) {
      const p = (y - horizon + 1) / (H - horizon), half = p * W * 0.46, mid = centre(p), band = Math.floor((22 / p + state.travel) / 12) % 2;
      for (let x = 0; x < W; x++) {
        const off = (x + 0.5 - mid) / half, px = left + x, py = top + y;
        if (Math.abs(off) > 1) g.set(px, py, hash(x, y) > 0.94 ? (look.ascii ? ',' : '„') : ' ', grass, turf);
        else if (Math.abs(off) > 1 - Math.max(0.06, 1.2 / half)) { const kerb = band ? red : white; if (solid) g.set(px, py, ' ', kerb, kerb); else g.set(px, py, off < 0 ? '/' : '\\', kerb, tar, true); }
        else if (Math.abs(off) < Math.max(0.03, 0.55 / half) && band) { if (solid) g.set(px, py, ' ', white, white); else g.set(px, py, '|', look.tone('#ffd870'), tar); }
        else g.set(px, py, ' ', tar, tar);
      }
    }
    // Cars are drawn larger on a tall terminal, each character of the picture as a block of cells.
    const zoom = look.ascii ? 1 : Math.max(1, Math.min(4, Math.floor(H / 20)));
    const stamp = (art: readonly string[], x: number, y: number, k: number, paint: string, own = false): void => art.forEach((line, n) => {
      for (let i = 0; i < line.length; i++) if (line[i] !== ' ') for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
        const glyph = k > 1 ? (line[i] === '▀' || line[i] === '▘' || line[i] === '▝' ? (dy === 0 ? '█' : ' ') : line[i] === '▄' ? (dy === k - 1 ? '█' : ' ') : '█') : line[i]!;
        if (glyph !== ' ') g.set(x + (i - Math.floor(line.length / 2)) * k + dx, y - (art.length - 1 - n) * k - (k - 1) + dy, glyph, n === art.length - 1 && art.length > 1 ? look.tone('#101014') : own && n === 1 && (i === 0 || i === line.length - 1) ? look.tone('#ff3030') : paint, look.tone('#22242c'), true);
      }
    });
    for (const car of [...state.cars].sort((a, b) => b.ahead - a.ahead)) {
      if (car.ahead < 0 || car.ahead > 230) continue;
      const p = 1 / (1 + car.ahead / 22), y = top + horizon + Math.round(p * (H - horizon - 1)), x = left + Math.round(centre(p) + car.lane * p * W * 0.46), paint = look.tone(PAINTS[car.paint]!);
      const art = p > 0.62 && H >= 12 ? (look.ascii ? BIG.ascii : BIG.fancy) : p > 0.34 ? (look.ascii ? MID.ascii : MID.fancy) : [p > 0.16 ? (look.ascii ? '[]' : '▄▄') : look.ascii ? '.' : '▪'];
      stamp(art, x, y, art.length === 3 ? zoom : art.length === 2 ? Math.ceil(zoom / 2) : 1, paint);
    }
    stamp(H >= 12 ? (look.ascii ? BIG.ascii : BIG.fancy) : look.ascii ? MID.ascii : MID.fancy, left + Math.floor(W / 2), top + H - 1, zoom, state.crash > 0 ? look.tone('#ff9a3a') : look.tone('#e8413a'), true);
    if (state.crash > 0 && !state.over) g.write(left + Math.floor(W / 2) - 3, top + Math.floor(H / 2), 'CRASH!', look.tone('#ff9a3a'));
  },
  status: state => ({score: Math.floor(state.travel / 10) + state.passed * 25, over: state.over, lives: state.lives, note: `${Math.round(state.speed * 190)} km/h`})
};
