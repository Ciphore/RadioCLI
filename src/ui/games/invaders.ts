import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

type Shot = {x: number; y: number};
type State = {
  w: number; h: number; size: number; across: number; down: number; alive: Uint8Array; left: number;
  ox: number; oy: number; way: number; beat: number; wait: number; frame: number;
  x: number; shot: Shot | null; bombs: Shot[]; shields: Set<number>;
  hit: number; score: number; lives: number; wave: number; over: boolean;
};
// Two poses for each of the three kinds, swapped on every step of the march.
const KINDS = [
  [['..XX..', '.XXXX.', 'X.XX.X', 'XXXXXX', '.X..X.', 'X.XX.X'], ['..XX..', '.XXXX.', 'X.XX.X', 'XXXXXX', 'X.XX.X', '.X..X.']],
  [['X....X', '.XXXX.', 'X.XX.X', 'XXXXXX', 'X.XX.X', '.X..X.'], ['.X..X.', 'XXXXXX', 'X.XX.X', 'XXXXXX', '.X..X.', 'X....X']],
  [['.XXXX.', 'XXXXXX', 'X.XX.X', 'XXXXXX', '.X..X.', 'X.XX.X'], ['.XXXX.', 'XXXXXX', 'X.XX.X', 'XXXXXX', '..XX..', 'XX..XX']]
] as const;
const CANNON = ['..XX..', '..XX..', '.XXXX.', 'XXXXXX', 'XXXXXX', 'XXXXXX'];
const SHADES = ['#f25cf2', '#5cd8f2', '#5cf27a'];
const SMALL = [['/\\', '\\/'], ['<>', '><'], ['{}', '}{']];

const pitchX = (state: State): number => state.size * 2 + Math.max(1, state.size - 1), pitchY = (state: State): number => state.size + 1;
const kindOf = (state: State, row: number): number => row === 0 ? 0 : row <= state.down / 2 ? 1 : 2;
const ship = (state: State): number => state.h - state.size;
const muster = (state: State): void => {
  state.alive.fill(1); state.left = state.alive.length;
  state.ox = 0; state.oy = Math.min(state.size + Math.min(4, state.wave - 1), Math.max(0, state.h - state.down * pitchY(state) - 4 * state.size));
  state.way = 1; state.beat = 0; state.frame = 0; state.shot = null; state.bombs = [];
  state.shields.clear();
  const rows = state.h >= 14 ? Math.max(1, state.size) : 0, top = ship(state) - 1 - rows, count = Math.max(2, Math.min(4, Math.floor(state.w / (state.size * 10)))), wide = state.size * 4;
  for (let n = 0; n < count; n++) {
    const at = Math.round((n + 0.5) * state.w / count - wide / 2);
    for (let y = 0; y < rows; y++) for (let x = 0; x < wide; x++) state.shields.add((top + y) * state.w + at + x);
  }
};
/** The alien, if any, covering a cell of the screen. */
const alienAt = (state: State, x: number, y: number): number => {
  const col = Math.floor((x - state.ox) / pitchX(state)), row = Math.floor((y - state.oy) / pitchY(state));
  if (col < 0 || col >= state.across || row < 0 || row >= state.down || !state.alive[row * state.across + col]) return -1;
  return x - state.ox - col * pitchX(state) < state.size * 2 && y - state.oy - row * pitchY(state) < state.size ? row * state.across + col : -1;
};

export const invaders: Game<State> = {
  id: 'invaders',
  name: 'Invaders',
  blurb: 'Hold the line as the ranks march down, faster the fewer they are',
  keys: '←/→ move · Space fire',
  tickMs: 40,
  minCols: 24,
  minRows: 8,
  create(cols, rows) {
    // Aliens are six pixels square once there is room: three rows of the terminal each, the smallest size at which they keep their shapes.
    const size = rows >= 20 ? Math.max(3, Math.floor(rows / 9)) : 1, across = Math.max(4, Math.min(14, Math.floor(cols * 0.7 / (size * 2 + Math.max(1, size - 1))))), down = Math.max(2, Math.min(5, Math.floor(rows * 0.5 / (size + 1))));
    const state: State = {w: cols, h: rows, size, across, down, alive: new Uint8Array(across * down), left: 0, ox: 0, oy: 0, way: 1, beat: 0, wait: 0, frame: 0,
      x: cols / 2, shot: null, bombs: [], shields: new Set(), hit: 0, score: 0, lives: 3, wave: 1, over: false};
    muster(state);
    return state;
  },
  step(state, keys, random, input) {
    if (state.over) return;
    const size = state.size, half = size, deck = ship(state);
    // The cannon slides for as long as a direction is held; holding fire shoots again as soon as the last shot is spent.
    const move = (keys.includes('right') || input?.held.has('right') ? 1 : 0) - (keys.includes('left') || input?.held.has('left') ? 1 : 0);
    const fire = keys.includes('action') || keys.includes('up') || input?.held.has('action') === true || input?.held.has('up') === true;
    if (fire && !state.shot && state.hit === 0) state.shot = {x: Math.round(state.x), y: deck - 1};
    if (state.hit > 0) { if (--state.hit === 0 && state.lives <= 0) state.over = true; return; }
    if (move) state.x = Math.max(half, Math.min(state.w - half, state.x + move * Math.max(1, state.w / 75)));
    // The player's shot climbs a row at a time so it cannot pass through a rank.
    if (state.shot) for (let n = 0; n < Math.max(1, size) && state.shot; n++) {
      const shot = state.shot, struck = alienAt(state, shot.x, shot.y);
      if (struck >= 0) { state.alive[struck] = 0; state.left--; state.score += [30, 20, 10][kindOf(state, Math.floor(struck / state.across))]! * state.wave; state.shot = null; }
      else if (state.shields.delete(shot.y * state.w + shot.x) || --shot.y < 0) state.shot = null;
    }
    for (const bomb of state.bombs) {
      bomb.y += Math.max(0.4, size * 0.4);
      const y = Math.floor(bomb.y);
      if (state.shields.delete(y * state.w + bomb.x)) bomb.y = state.h + 9;
      else if (y >= deck && y < state.h && Math.abs(bomb.x - state.x) <= half) { bomb.y = state.h + 9; state.lives--; state.hit = 25; state.bombs = []; break; }
    }
    state.bombs = state.bombs.filter(bomb => bomb.y < state.h);
    if (state.left === 0) { state.wave++; state.score += 100; muster(state); return; }
    // The march quickens as the ranks thin: the whole rhythm of the game.
    if (++state.wait >= Math.max(1, Math.round(1 + 14 * state.left / state.alive.length - Math.min(4, state.wave - 1)))) {
      state.wait = 0; state.frame ^= 1;
      let first = state.across, last = -1, lowest = 0;
      for (let cell = 0; cell < state.alive.length; cell++) if (state.alive[cell]) { first = Math.min(first, cell % state.across); last = Math.max(last, cell % state.across); lowest = Math.max(lowest, Math.floor(cell / state.across)); }
      const stride = Math.max(1, Math.round(state.w / 60)), next = state.ox + state.way * stride;
      if (next + first * pitchX(state) < 0 || next + last * pitchX(state) + size * 2 > state.w) { state.way = -state.way; state.oy += Math.max(1, Math.round(size / 2)); }
      else state.ox = next;
      if (state.oy + lowest * pitchY(state) + size > deck) { state.over = true; return; }
      for (const cell of [...state.shields]) if (alienAt(state, cell % state.w, Math.floor(cell / state.w)) >= 0) state.shields.delete(cell);
      // Only the lowest alien of a column can drop a bomb.
      if (state.bombs.length < 2 + Math.min(3, state.wave) && random() < 0.45) {
        const col = first + Math.floor(random() * (last - first + 1));
        for (let row = state.down - 1; row >= 0; row--) if (state.alive[row * state.across + col]) { state.bombs.push({x: state.ox + col * pitchX(state) + size, y: state.oy + row * pitchY(state) + size}); break; }
      }
    }
  },
  draw(state, g, look) {
    const size = state.size, flat = look.ascii || !look.colour, big = size > 1 && !flat, left = Math.floor((g.w - state.w) / 2), top = Math.floor((g.h - state.h) / 2);
    for (let row = 0; row < state.down; row++) for (let col = 0; col < state.across; col++) {
      if (!state.alive[row * state.across + col]) continue;
      const kind = kindOf(state, row), x = left + state.ox + col * pitchX(state), y = top + state.oy + row * pitchY(state), shade = look.tone(SHADES[kind]!);
      if (big) paint(g, look, x, y, size * 2, size, picture(KINDS[kind]![state.frame]!, {X: shade}), 'W');
      else if (flat) g.write(x, y, SMALL[kind]![state.frame]!, shade);
      else g.write(x, y, [['▟▙', '▙▟'], ['▛▜', '▜▛'], ['▞▚', '▚▞']][kind]![state.frame]!, shade);
    }
    const green = look.tone('#5cf27a');
    for (const cell of state.shields) g.set(left + cell % state.w, top + Math.floor(cell / state.w), look.ascii ? '#' : '█', green);
    if (state.shot) g.set(left + state.shot.x, top + state.shot.y, look.ascii ? '|' : '┃', look.tone('#ffffff'), undefined, true);
    for (const bomb of state.bombs) g.set(left + bomb.x, top + Math.floor(bomb.y), look.ascii ? '!' : '╿', look.tone('#ffd23a'), undefined, true);
    const x = left + Math.round(state.x) - size, y = top + ship(state);
    if (state.hit > 0) fill(g, x, y, size * 2, size, state.hit % 4 < 2 ? '*' : '+', look.tone('#ff5d73'), undefined, true);
    else if (big) paint(g, look, x, y, size * 2, size, picture(CANNON, {X: green}), 'A');
    else g.write(x, y, look.ascii ? '/\\' : '▟▙', green);
  },
  status: state => ({score: state.score, over: state.over, lives: Math.max(0, state.lives), level: state.wave})
};
