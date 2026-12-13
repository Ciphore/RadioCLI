import {mix} from '../visualizers/cell-canvas.js';
import {fill, slab} from './draw.js';
import type {Game} from './types.js';

type Piece = {shape: number; turn: number; x: number; y: number};
type State = {w: number; h: number; cells: Uint8Array; piece: Piece; next: number; score: number; lines: number; fall: number; over: boolean};

// Each shape in its spawn orientation, inside the square it turns in.
const BASES: [number, [number, number][]][] = [
  [4, [[0, 1], [1, 1], [2, 1], [3, 1]]], [2, [[0, 0], [1, 0], [0, 1], [1, 1]]], [3, [[1, 0], [0, 1], [1, 1], [2, 1]]],
  [3, [[1, 0], [2, 0], [0, 1], [1, 1]]], [3, [[0, 0], [1, 0], [1, 1], [2, 1]]], [3, [[0, 0], [0, 1], [1, 1], [2, 1]]], [3, [[2, 0], [0, 1], [1, 1], [2, 1]]]
];
const SHAPES = BASES.map(([size, cells]) => {
  const turns = [cells];
  for (let turn = 1; turn < 4; turn++) turns.push(turns[turn - 1]!.map(([x, y]) => [size - 1 - y, x] as [number, number]));
  return turns;
});
const COLORS = ['#35d0ff', '#ffd23a', '#c05cff', '#7dff5a', '#ff5d73', '#4a7dff', '#ff9a3a'];

const cellsOf = (piece: Piece): [number, number][] => SHAPES[piece.shape]![piece.turn]!.map(([x, y]) => [piece.x + x, piece.y + y]);
const fits = (state: State, piece: Piece): boolean => cellsOf(piece).every(([x, y]) => x >= 0 && x < state.w && y < state.h && (y < 0 || state.cells[y * state.w + x] === 0));
const spawn = (state: State, random: () => number): void => {
  state.piece = {shape: state.next, turn: 0, x: Math.floor(state.w / 2) - 2, y: -1};
  state.next = Math.floor(random() * 7);
  if (!fits(state, state.piece)) state.over = true;
};
const level = (state: State): number => Math.floor(state.lines / 10);
const lock = (state: State, random: () => number): void => {
  for (const [x, y] of cellsOf(state.piece)) { if (y < 0) { state.over = true; return; } state.cells[y * state.w + x] = state.piece.shape + 1; }
  let cleared = 0;
  for (let y = state.h - 1; y >= 0; y--) {
    let full = true;
    for (let x = 0; x < state.w; x++) if (state.cells[y * state.w + x] === 0) { full = false; break; }
    if (!full) continue;
    state.cells.copyWithin(state.w, 0, y * state.w);
    state.cells.fill(0, 0, state.w);
    cleared++; y++;
  }
  state.score += [0, 100, 300, 500, 800][cleared]! * (level(state) + 1);
  state.lines += cleared;
  spawn(state, random);
};

export const fallingBlocks: Game<State> = {
  id: 'falling-blocks',
  name: 'Falling Blocks',
  blurb: 'Turn and stack the pieces; full rows clear',
  keys: '←/→ move · ↑ turn · ↓ drop · Space slam',
  earlyInput: true,
  tickMs: 50,
  minCols: 12,
  minRows: 8,
  create(_, rows, random) {
    const state: State = {w: 10, h: Math.max(6, Math.min(20, rows - 1)), cells: new Uint8Array(0), piece: {shape: 0, turn: 0, x: 0, y: 0}, next: Math.floor(random() * 7), score: 0, lines: 0, fall: 0, over: false};
    state.cells = new Uint8Array(state.w * state.h);
    spawn(state, random);
    return state;
  },
  fits: (state, cols, rows) => rows >= state.h + 1 && cols >= state.w + 2,
  step(state, keys, random) {
    if (state.over) return;
    for (const key of keys) {
      const moved = {...state.piece};
      if (key === 'left') moved.x--;
      else if (key === 'right') moved.x++;
      else if (key === 'down') { moved.y++; if (fits(state, moved)) state.score++; }
      else if (key === 'up' || key === 'alt') {
        moved.turn = (moved.turn + 1) % 4;
        // A turn against a wall or the stack may slide a column or two to find room.
        const kick = [0, -1, 1, -2, 2].find(dx => fits(state, {...moved, x: moved.x + dx}));
        if (kick === undefined) continue;
        moved.x += kick;
      } else {
        while (fits(state, {...state.piece, y: state.piece.y + 1})) { state.piece.y++; state.score += 2; }
        lock(state, random);
        state.fall = 0;
        if (state.over) return;
        continue;
      }
      if (fits(state, moved)) state.piece = moved;
    }
    if (++state.fall < Math.max(2, 14 - level(state))) return;
    state.fall = 0;
    if (fits(state, {...state.piece, y: state.piece.y + 1})) state.piece.y++;
    else lock(state, random);
  },
  draw(state, g, look) {
    // The well is ten squares by twenty; the squares grow until it stands as tall as the terminal.
    const size = Math.max(1, Math.min(Math.floor((g.h - 1) / state.h), Math.floor((g.w - 2) / (state.w * 2)))), wide = g.w >= state.w * 2 + 2 ? size * 2 : 1, panel = g.w >= state.w * wide + 2 + 3 + 6 * size + 4;
    const left = Math.max(1, Math.floor((g.w - state.w * wide - (panel ? 3 + Math.max(10, 8 * size) : 0)) / 2)), top = Math.max(0, Math.floor((g.h - state.h * size - 1) / 2)), rule = look.tone('#8a93b8');
    const flat = look.ascii || !look.colour, plain = wide === 1 ? '#' : '[]';
    const square = (x: number, y: number, color: string, px = left, py = top): void => {
      slab(g, look, px + x * wide, py + y * size, wide, size, color, plain);
      // A lighter top edge gives each square its bevel once there is room for one.
      if (!flat && size > 1) fill(g, px + x * wide, py + y * size, wide, 1, '▀', mix(color, '#ffffff', 0.45), color);
    };
    for (let y = 0; y < state.h * size; y++) { g.set(left - 1, top + y, look.ascii ? '|' : '│', rule); g.set(left + state.w * wide, top + y, look.ascii ? '|' : '│', rule); }
    g.write(left - 1, top + state.h * size, (look.ascii ? '+' : '└') + (look.ascii ? '-' : '─').repeat(state.w * wide) + (look.ascii ? '+' : '┘'), rule);
    for (let y = 0; y < state.h; y++) for (let x = 0; x < state.w; x++) {
      const cell = state.cells[y * state.w + x]!;
      if (cell) square(x, y, look.tone(COLORS[cell - 1]!));
      else if (wide > 1) g.set(left + x * wide + size - 1, top + y * size + Math.floor((size - 1) / 2), look.ascii ? '.' : '·', look.tone('#2a3048'));
    }
    if (!state.over) {
      const ghost = {...state.piece};
      while (fits(state, {...ghost, y: ghost.y + 1})) ghost.y++;
      for (const [x, y] of cellsOf(ghost)) if (y >= 0) fill(g, left + x * wide, top + y * size, wide, size, look.ascii ? ':' : '░', look.tone(COLORS[state.piece.shape]!));
    }
    for (const [x, y] of cellsOf(state.piece)) if (y >= 0) square(x, y, look.tone(COLORS[state.piece.shape]!));
    const side = left + state.w * wide + 3;
    if (panel && g.h >= 8) {
      const label = look.tone('#8a93b8'), value = look.tone('#ffffff'), gap = g.h >= 16 ? 1 : 0;
      g.write(side, top, 'NEXT', label);
      for (const [x, y] of SHAPES[state.next]![0]!) square(x, y, look.tone(COLORS[state.next]!), side, top + 1 + gap);
      let row = top + 1 + gap + 2 * size + gap;
      for (const [name, amount] of [['SCORE', state.score], ['LINES', state.lines], ['LEVEL', level(state) + 1]] as const) {
        if (row + 1 >= g.h) break;
        g.write(side, row, name, label); g.write(side, row + 1, String(amount), value);
        row += 2 + gap;
      }
    }
  },
  status: state => ({score: state.score, over: state.over, level: level(state) + 1})
};
