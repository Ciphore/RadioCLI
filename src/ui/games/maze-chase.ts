import {mulberry} from '../visualizers/cell-canvas.js';
import {fill, paint, picture, slab} from './draw.js';
import type {Game, GameDirection} from './types.js';

type Ghost = {at: number; from: number; heading: number; home: number; scared: boolean};
type State = {
  w: number; h: number; open: Uint8Array; dots: Uint8Array; left: number;
  at: number; heading: number; wish: number; mouth: number;
  ghosts: Ghost[]; fright: number; streak: number; clock: number;
  score: number; lives: number; level: number; over: boolean; pause: number;
};
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const HEADING = {up: 0, right: 1, down: 2, left: 3} as const;
const SHADES = ['#ff0000', '#ffb8ff', '#00ffff', '#ffb852'];
const GHOST = ['..rrrr..', '..rrrr..', '.rrrrrr.', 'rWWrrWWr', 'rWbrrWbr', 'rrrrrrrr', 'rrrrrrrr', 'rr.rr.rr'];
const PELLET = (color: string) => (u: number, v: number): string | undefined => Math.hypot(u - 0.5, v - 0.5) < 0.36 ? color : undefined;

/** A maze with no dead ends, the same either side of its middle: carve passages through the left half, mirror them, then open every cul-de-sac. */
const carve = (w: number, h: number): Uint8Array => {
  const open = new Uint8Array(w * h), random = mulberry(w * 131 + h), mid = (w - 1) / 2, last = mid % 2 ? mid : mid - 1;
  const stack = [w + 1];
  open[w + 1] = 1;
  while (stack.length) {
    const cell = stack[stack.length - 1]!, x = cell % w, y = Math.floor(cell / w);
    const ways = STEP.map(([dx, dy]) => [x + dx * 2, y + dy * 2] as const).filter(([nx, ny]) => nx > 0 && nx <= last && ny > 0 && ny < h - 1 && !open[ny * w + nx]);
    if (ways.length === 0) { stack.pop(); continue; }
    const [nx, ny] = ways[Math.floor(random() * ways.length)]!;
    open[((y + ny) / 2) * w + (x + nx) / 2] = 1;
    open[ny * w + nx] = 1;
    stack.push(ny * w + nx);
  }
  for (let y = 1; y < h - 1; y += 2) for (let x = last; x <= mid; x++) open[y * w + x] = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < mid; x++) open[y * w + (w - 1 - x)] = open[y * w + x]!;
  for (let pass = 0; pass < 3; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x <= mid; x++) {
    if (!open[y * w + x]) continue;
    const walls = STEP.map(([dx, dy]) => [x + dx, y + dy] as const).filter(([nx, ny]) => !open[ny * w + nx]);
    if (walls.length < 3) continue;
    const through = walls.filter(([nx, ny]) => nx > 0 && nx < w - 1 && ny > 0 && ny < h - 1 && open[(2 * ny - y) * w + 2 * nx - x]);
    const pick = through[Math.floor(random() * through.length)];
    if (pick) { open[pick[1] * w + pick[0]] = 1; open[pick[1] * w + (w - 1 - pick[0])] = 1; }
  }
  return open;
};
/** The middle of the maze, where ghosts start and return to. */
const home = (state: State): number => { const y = Math.floor(state.h / 2); return (y % 2 ? y : y - 1) * state.w + (state.w - 1) / 2; };
const lay = (state: State): void => {
  state.dots.fill(0); state.left = 0;
  for (let cell = 0; cell < state.open.length; cell++) if (state.open[cell]) { state.dots[cell] = 1; state.left++; }
  for (const [x, y] of [[1, 1], [state.w - 2, 1], [1, state.h - 2], [state.w - 2, state.h - 2]] as const) state.dots[y * state.w + x] = 2;
};
const place = (state: State): void => {
  const middle = home(state);
  state.at = (state.h - 2) * state.w + (state.w - 1) / 2;
  if (state.dots[state.at]) { state.dots[state.at] = 0; state.left--; }
  state.heading = 3; state.wish = 3; state.fright = 0; state.pause = 8;
  state.ghosts = SHADES.slice(0, state.w * state.h > 240 ? 4 : state.w * state.h > 120 ? 3 : 2).map((_, n) => ({at: middle, from: middle, heading: n % 2 ? 1 : 3, home: 6 + n * 14, scared: false}));
};
const walk = (state: State, cell: number, heading: number): number => {
  const next = cell + STEP[heading]![0] + STEP[heading]![1] * state.w;
  return state.open[next] ? next : -1;
};

export const mazeChase: Game<State> = {
  id: 'maze-chase',
  name: 'Maze Chase',
  blurb: 'Clear the maze; the big dots turn the tables',
  keys: 'Arrows or WASD steer',
  earlyInput: true,
  tickMs: 130,
  minCols: 14,
  minRows: 6,
  create(cols, rows) {
    // Square tiles take two columns; a narrow terminal gets single-column tiles instead of no game.
    // Tiles grow with the terminal so the maze stays around twenty tiles across and fills the space.
    const size = Math.max(1, Math.min(Math.floor(cols / 38), Math.floor(rows / 11))), wide = cols >= 30 ? size * 2 : 1, odd = (n: number): number => n % 2 ? n : n - 1;
    let w = odd(Math.min(41, Math.floor(cols / wide))), h = odd(Math.min(25, Math.floor(rows / size)));
    if ((w - 1) / 2 % 2 === 0) w -= 2;
    w = Math.max(7, w); h = Math.max(5, h);
    const state: State = {w, h, open: carve(w, h), dots: new Uint8Array(w * h), left: 0, at: 0, heading: 3, wish: 3, mouth: 0, ghosts: [], fright: 0, streak: 0, clock: 0, score: 0, lives: 3, level: 1, over: false, pause: 0};
    lay(state); place(state);
    return state;
  },
  fits: (state, cols, rows) => cols >= state.w && rows >= state.h,
  step(state, keys, random) {
    if (state.over) return;
    for (const key of keys) if (key in HEADING) state.wish = HEADING[key as GameDirection];
    if (state.pause > 0) { state.pause--; return; }
    state.clock++; state.mouth++;
    const before = state.at;
    if (walk(state, state.at, state.wish) >= 0) state.heading = state.wish;
    const ahead = walk(state, state.at, state.heading);
    if (ahead >= 0) state.at = ahead;
    const dot = state.dots[state.at]!;
    if (dot) {
      state.dots[state.at] = 0; state.left--; state.score += dot === 2 ? 50 : 10;
      if (dot === 2) { state.fright = 46; state.streak = 0; for (const ghost of state.ghosts) if (ghost.home === 0) { ghost.scared = true; ghost.heading = (ghost.heading + 2) % 4; } }
    }
    if (state.fright > 0 && --state.fright === 0) for (const ghost of state.ghosts) ghost.scared = false;
    const px = state.at % state.w, py = Math.floor(state.at / state.w), scatter = state.clock % 190 > 150;
    state.ghosts.forEach((ghost, n) => {
      ghost.from = ghost.at;
      if (ghost.home > 0) { ghost.home--; return; }
      // Frightened ghosts crawl; the rest lose a step now and then, less often on later levels.
      if (ghost.scared ? state.clock % 2 : state.clock % Math.max(4, 3 + state.level * 2) === n) return;
      const corner = [[state.w - 2, 1], [1, 1], [state.w - 2, state.h - 2], [1, state.h - 2]][n]!;
      const aim = scatter ? corner : n === 1 ? [px + STEP[state.heading]![0] * 4, py + STEP[state.heading]![1] * 4]
        : n === 3 && Math.hypot(ghost.at % state.w - px, Math.floor(ghost.at / state.w) - py) < 5 ? corner : [px, py];
      let best = -1, score = Infinity;
      for (let heading = 0; heading < 4; heading++) {
        if (heading === (ghost.heading + 2) % 4) continue;
        const next = walk(state, ghost.at, heading);
        if (next < 0) continue;
        const far = ghost.scared || n === 2 && state.clock % 9 < 4 ? random() : Math.hypot(next % state.w - aim[0]!, Math.floor(next / state.w) - aim[1]!);
        if (far < score) { score = far; best = heading; }
      }
      if (best < 0) best = (ghost.heading + 2) % 4;
      const next = walk(state, ghost.at, best);
      if (next >= 0) { ghost.at = next; ghost.heading = best; }
    });
    for (const ghost of state.ghosts) {
      if (ghost.home > 0 || !(ghost.at === state.at || (ghost.at === before && ghost.from === state.at))) continue;
      if (ghost.scared) { state.score += 200 * 2 ** state.streak++; ghost.at = home(state); ghost.from = ghost.at; ghost.home = 24; ghost.scared = false; }
      else { if (--state.lives <= 0) state.over = true; else place(state); return; }
    }
    if (state.left === 0) { state.level++; state.score += 500; lay(state); place(state); }
  },
  draw(state, g, look) {
    const size = Math.max(1, Math.min(Math.floor(g.w / (state.w * 2)), Math.floor(g.h / state.h))), wide = g.w >= state.w * 2 ? size * 2 : 1;
    const left = Math.floor((g.w - state.w * wide) / 2), top = Math.floor((g.h - state.h * size) / 2), big = size > 1 && !look.ascii && look.colour;
    const wall = look.tone('#2121de'), pill = look.tone('#ffb897'), yellow = look.tone('#ffe000'), flat = look.ascii || !look.colour;
    for (let y = 0; y < state.h; y++) for (let x = 0; x < state.w; x++) {
      const cell = y * state.w + x, px = left + x * wide, py = top + y * size;
      if (!state.open[cell]) { if (flat) fill(g, px, py, wide, size, look.ascii ? '#' : '▒', wall); else slab(g, look, px, py, wide, size, wall, '#'); }
      else if (state.dots[cell] === 2) { if (big) paint(g, look, px, py, wide, size, PELLET(state.clock % 6 < 3 ? pill : look.tone('#ffffff')), 'O'); else g.set(px, py, look.ascii ? 'O' : '●', state.clock % 6 < 3 ? pill : look.tone('#ffffff'), undefined, true); }
      else if (state.dots[cell]) g.set(px + (wide > 1 ? size - 1 : 0), py + Math.floor((size - 1) / 2), look.ascii ? '.' : size > 1 ? '▪' : '·', pill);
    }
    state.ghosts.forEach((ghost, n) => {
      const ending = ghost.scared && state.fright < 12 && state.clock % 2 === 0, px = left + (ghost.at % state.w) * wide, py = top + Math.floor(ghost.at / state.w) * size;
      const shade = look.tone(ghost.scared ? (ending ? '#ffffff' : '#2121ff') : SHADES[n]!);
      if (big) paint(g, look, px, py, wide, size, picture(GHOST, {r: shade, W: look.tone(ghost.scared ? '#ffb897' : '#ffffff'), b: look.tone(ghost.scared ? '#ffb897' : '#2121de')}), 'M');
      else if (wide > 1 && !flat) { g.set(px, py, '▟', shade); g.set(px + 1, py, '▙', shade); }
      else fill(g, px, py, wide, size, ghost.scared ? 'w' : 'M', shade, undefined, true);
    });
    const px = left + (state.at % state.w) * wide, py = top + Math.floor(state.at / state.w) * size, shut = state.mouth % 2 === 0;
    if (big) {
      const [dx, dy] = STEP[state.heading]!;
      // A disc with a wedge cut from the side it is heading: the mouth opens and shuts as it eats.
      paint(g, look, px, py, wide, size, (u, v) => Math.hypot(u - 0.5, v - 0.5) > 0.52 || (!shut && (u - 0.5) * dx + (v - 0.5) * dy > Math.hypot(u - 0.5, v - 0.5) * 0.78) ? undefined : yellow, 'C');
    } else if (wide > 1 && !flat) { g.set(px, py, shut || state.heading !== 3 ? '█' : '▐', yellow); g.set(px + 1, py, shut || state.heading !== 1 ? '█' : '▌', yellow); }
    else fill(g, px, py, wide, size, shut ? 'O' : look.ascii ? 'C' : ['v', '<', '^', '>'][state.heading]!, yellow, undefined, true);
  },
  status: state => ({score: state.score, over: state.over, lives: state.lives, level: state.level})
};
