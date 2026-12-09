import {hash} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

const CHICKEN = ['..rr....', '.wwww...', '.wwkwoo.', '.wwww...', 'wwwwww..', 'wwwwww..', '.wwww...', '..o.o...'];
const TREE = ['..gggg..', '.gggggg.', 'ggggdggg', 'gdgggggg', '.gggggd.', '..gggg..', '...tt...', '...tt...'];

type State = {w: number; h: number; size: number; seed: number; x: number; row: number; best: number; camera: number; clock: number; facing: number; idle: number; over: boolean; cause: string};
type Lane = {kind: 'grass' | 'road' | 'rail'; way: number; pace: number; gap: number; long: number; shift: number};

/** Every lane is a pure function of its number, so the world needs no memory however far the chicken walks. */
const lane = (state: State, row: number): Lane => {
  const pick = hash(row, state.seed), hard = Math.min(1, row / 120);
  if (row < 2 || pick < 0.3 - 0.14 * hard) return {kind: 'grass', way: 0, pace: 0, gap: 0, long: 0, shift: 0};
  if (pick > 0.9 - 0.04 * hard) return {kind: 'rail', way: hash(row, state.seed + 1) > 0.5 ? 1 : -1, pace: 0, gap: 0, long: 0, shift: Math.floor(hash(row, state.seed + 2) * 110)};
  const long = hash(row, state.seed + 3) > 0.75 ? 4 : 2;
  return {kind: 'road', way: hash(row, state.seed + 1) > 0.5 ? 1 : -1, pace: 0.1 + 0.16 * hash(row, state.seed + 4) + 0.1 * hard, gap: long + 4 + Math.floor(hash(row, state.seed + 5) * 6 * (1 - 0.4 * hard)), long, shift: hash(row, state.seed + 6) * 40};
};
/** Where a tile sits along a lane's repeating pattern of traffic at this moment. */
const along = (l: Lane, x: number, clock: number): number => { const at = (x - l.way * l.pace * clock - l.shift) % l.gap; return at < 0 ? at + l.gap : at; };
const train = (l: Lane, clock: number): number => (clock + l.shift) % 110;
const tree = (state: State, row: number, x: number): boolean => row > 0 && hash(row * 31 + x, state.seed + 9) > 0.8 && x !== Math.floor(state.w / 2);
const struck = (state: State): string => {
  const l = lane(state, state.row);
  if (l.kind === 'road' && along(l, state.x, state.clock) < l.long) return 'hit by traffic';
  if (l.kind === 'rail' && train(l, state.clock) >= 96) return 'caught by the express';
  return '';
};

export const roadCrossing: Game<State> = {
  id: 'road-crossing',
  name: 'Road Crossing',
  blurb: 'Walk a chicken across roads and railways, as far as you dare',
  keys: 'Arrows or WASD hop',
  earlyInput: true,
  tickMs: 80,
  minCols: 12,
  minRows: 5,
  create(cols, rows, random) {
    // Lanes two rows deep once the terminal is tall enough for a dozen of them: the road fills the screen at any size.
    const size = Math.max(1, Math.min(Math.floor(cols / 28), Math.floor(rows / 9))), w = Math.max(6, Math.floor(cols / (size * 2)));
    return {w, h: Math.max(3, Math.floor(rows / size)), size, seed: Math.floor(random() * 1000), x: Math.floor(w / 2), row: 0, best: 0, camera: 0, clock: 0, facing: 1, idle: 0, over: false, cause: ''};
  },
  step(state, keys) {
    if (state.over) return;
    state.clock++; state.idle++;
    for (const key of keys) {
      const dx = key === 'left' ? -1 : key === 'right' ? 1 : 0, dy = key === 'up' || key === 'action' ? 1 : key === 'down' ? -1 : 0;
      const x = state.x + dx, row = state.row + dy;
      if (dx) state.facing = dx;
      if (x < 0 || x >= state.w || row < state.camera || (lane(state, row).kind === 'grass' && tree(state, row, x))) continue;
      state.x = x; state.row = row; state.idle = 0;
      state.best = Math.max(state.best, row);
      state.cause = struck(state);
      if (state.cause) { state.over = true; return; }
    }
    // The view follows the chicken up but never back down, and creeps on if it dawdles.
    state.camera = Math.max(state.camera, state.row - Math.max(1, Math.floor(state.h / 3)), state.idle > 60 ? state.camera + (state.idle % 12 === 0 ? 1 : 0) : 0);
    state.cause = state.row < state.camera ? 'left behind' : struck(state);
    if (state.cause) state.over = true;
  },
  draw(state, g, look) {
    const size = state.size, wide = size * 2, rows = Math.min(Math.floor(g.h / size), state.h), left = Math.floor((g.w - state.w * wide) / 2), top = Math.floor((g.h - rows * size) / 2);
    const grass = look.tone('#5aa832'), verge = look.tone('#4c9a2a'), tar = look.tone('#3a3d46'), bed = look.tone('#5a4a3a'), flat = look.ascii || !look.colour, big = size > 1 && !flat;
    const groundOf = (row: number): string => { const kind = lane(state, row).kind; return kind === 'grass' ? (row % 2 ? grass : verge) : kind === 'road' ? tar : bed; };
    for (let y = 0; y < rows; y++) {
      const row = state.camera + rows - 1 - y, l = lane(state, row), ground = groundOf(row), py = top + y * size;
      if (!flat) fill(g, left, py, state.w * wide, size, ' ', ground, ground);
      for (let x = 0; x < state.w; x++) {
        const px = left + x * wide;
        if (l.kind === 'grass') {
          if (!tree(state, row, x)) { if (flat && hash(row * 17 + x, 3) > 0.8) g.set(px, py, ',', grass); continue; }
          if (big) paint(g, look, px, py, wide, size, picture(TREE, {g: look.tone('#2f7a22'), d: look.tone('#1f5a18'), t: look.tone('#7a4a22')}), '^', ground);
          else g.write(px, py, look.ascii ? '^^' : '▟▙', look.tone('#1f6a18'), flat ? undefined : ground);
        } else if (l.kind === 'road') {
          const at = along(l, x, state.clock), body = look.tone(['#e8413a', '#f2c230', '#3aa8f2', '#f2f2f2', '#b05cf2'][Math.floor(hash(Math.floor((x - at + 400) / l.gap + 0.5) + row * 7, 2) * 5)]!);
          if (at < l.long) {
            const nose = l.way > 0 ? Math.floor(at) === l.long - 1 : Math.floor(at) === 0;
            if (flat) fill(g, px, py, wide, size, nose ? (l.way > 0 ? '=>' : '<=') : '==', body);
            else {
              fill(g, px, py, wide, size, ' ', body, body);
              // Windscreen at the front, wheels showing along the bottom edge.
              if (nose) fill(g, l.way > 0 ? px : px + wide - size, py, size, Math.max(1, size - 1), ' ', look.tone('#a8dcf2'), look.tone('#a8dcf2'));
              if (size > 1) fill(g, px, py + size - 1, wide, 1, '▄', look.tone('#16181c'), body);
            }
          } else if (x % 3 === 0 && lane(state, row - 1).kind === 'road') fill(g, px, py + size - 1, wide - 1, 1, look.ascii ? '_' : '▁', look.tone('#d8d8c8'), flat ? undefined : ground);
        } else {
          const due = train(l, state.clock);
          if (due >= 96) { if (flat) fill(g, px, py, wide, size, 'X', look.tone('#d8283c')); else { fill(g, px, py, wide, size, ' ', look.tone('#d8283c'), look.tone('#d8283c')); if (x % 3 === 1) fill(g, px, py, wide, Math.max(1, size - 1), ' ', look.tone('#ffe9a8'), look.tone('#ffe9a8')); } }
          else fill(g, px, py + Math.floor(size / 2), wide, 1, look.ascii ? '=#' : '═╪', look.tone('#b8a890'), flat ? undefined : ground);
          // The lamps at either end flash for a few seconds before the train comes through.
          if (due >= 70 && due < 96 && (x === 0 || x === state.w - 1) && state.clock % 6 < 3) fill(g, px, py, wide, size, '!', look.tone('#ff3030'), flat ? undefined : ground, true);
        }
      }
    }
    const py = top + (rows - 1 - (state.row - state.camera)) * size, px = left + state.x * wide, ground = flat ? undefined : groundOf(state.row);
    if (py < top) return;
    if (big) paint(g, look, px, py, wide, size, picture(state.facing > 0 ? CHICKEN : CHICKEN.map(row => [...row].reverse().join('')), state.over ? {w: look.tone('#ff5d73'), r: look.tone('#ff5d73'), o: look.tone('#ff5d73'), k: '#101010'} : {w: look.tone('#ffffff'), r: look.tone('#e8413a'), o: look.tone('#f2a030'), k: '#101010'}), '@', ground);
    else g.write(px, py, state.over ? 'xx' : state.facing > 0 ? 'd>' : '<b', look.tone(state.over ? '#ff5d73' : '#ffffff'), ground);
  },
  status: state => ({score: state.best, over: state.over, note: state.over ? state.cause : undefined})
};
