import {fill, paint} from './draw.js';
import type {Game} from './types.js';

type State = {cells: Int8Array; column: number; mine: boolean; thinking: number; winner: number; line: number[]; over: boolean; moves: number; falling: number};
const ACROSS = 7, DOWN = 6;
const WAYS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

const landing = (cells: Int8Array, column: number): number => { for (let row = DOWN - 1; row >= 0; row--) if (!cells[row * ACROSS + column]) return row; return -1; };
/** The four cells of a winning line through a cell, if there is one. */
const lineAt = (cells: Int8Array, cell: number): number[] => {
  const who = cells[cell]!, x = cell % ACROSS, y = Math.floor(cell / ACROSS);
  for (const [dx, dy] of WAYS) {
    const run = [cell];
    for (const way of [1, -1]) for (let n = 1; n < 4; n++) { const nx = x + dx * n * way, ny = y + dy * n * way; if (nx < 0 || nx >= ACROSS || ny < 0 || ny >= DOWN || cells[ny * ACROSS + nx] !== who) break; run.push(ny * ACROSS + nx); }
    if (run.length >= 4) return run;
  }
  return [];
};
// Every window of four is worth more the more of one side's discs it holds, and nothing once both sides are in it.
const worth = (cells: Int8Array): number => {
  let total = 0;
  for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) {
    if (x === 3 && cells[y * ACROSS + x]) total += cells[y * ACROSS + x]! * 3;
    for (const [dx, dy] of WAYS) {
      if (x + dx * 3 >= ACROSS || y + dy * 3 < 0 || y + dy * 3 >= DOWN) continue;
      let mine = 0, theirs = 0;
      for (let n = 0; n < 4; n++) { const disc = cells[(y + dy * n) * ACROSS + x + dx * n]!; if (disc > 0) mine++; else if (disc < 0) theirs++; }
      if (!theirs) total += [0, 1, 6, 40, 0][mine]!; else if (!mine) total -= [0, 1, 6, 40, 0][theirs]!;
    }
  }
  return total;
};
const search = (cells: Int8Array, who: number, depth: number, low: number, high: number): number => {
  if (depth === 0) return worth(cells) * who;
  let best = -Infinity, any = false;
  for (const column of [3, 2, 4, 1, 5, 0, 6]) {
    const row = landing(cells, column);
    if (row < 0) continue;
    any = true;
    const cell = row * ACROSS + column;
    cells[cell] = who;
    const score = lineAt(cells, cell).length ? 10000 + depth : -search(cells, -who, depth - 1, -high, -Math.max(low, best));
    cells[cell] = 0;
    if (score > best) best = score;
    if (best >= high) break;
  }
  return any ? best : 0;
};
const drop = (state: State, column: number, who: number): boolean => {
  const row = landing(state.cells, column);
  if (row < 0) return false;
  const cell = row * ACROSS + column;
  state.cells[cell] = who; state.moves++; state.falling = cell;
  state.line = lineAt(state.cells, cell);
  if (state.line.length) { state.winner = who; state.over = true; }
  else if (state.moves === ACROSS * DOWN) state.over = true;
  state.mine = who < 0;
  return true;
};

export const fourInARow: Game<State> = {
  id: 'four-in-a-row',
  name: 'Four in a Row',
  blurb: 'Drop discs against the computer; first to line up four wins',
  keys: '←/→ choose a column · Space drop',
  immediateInput: true,
  tickMs: 100,
  minCols: 16,
  minRows: 7,
  create() {
    return {cells: new Int8Array(ACROSS * DOWN), column: 3, mine: true, thinking: 0, winner: 0, line: [], over: false, moves: 0, falling: -1};
  },
  fits: () => true,
  step(state, keys, random, input) {
    if (state.over) return;
    if (!state.mine) {
      if (input?.inputOnly) return;
      // A beat before the reply, so the player sees their own disc land first.
      if (++state.thinking < 4) return;
      state.thinking = 0;
      let best = 3, top = -Infinity;
      for (let column = 0; column < ACROSS; column++) {
        const row = landing(state.cells, column);
        if (row < 0) continue;
        const cell = row * ACROSS + column;
        state.cells[cell] = -1;
        const score = (lineAt(state.cells, cell).length ? 20000 : -search(state.cells, 1, 4, -Infinity, Infinity)) + random() * 2;
        state.cells[cell] = 0;
        if (score > top) { top = score; best = column; }
      }
      drop(state, best, -1);
      return;
    }
    for (const key of keys) {
      if (key === 'left') state.column = (state.column + ACROSS - 1) % ACROSS;
      else if (key === 'right') state.column = (state.column + 1) % ACROSS;
      else if ((key === 'action' || key === 'down') && drop(state, state.column, 1)) return;
    }
  },
  draw(state, g, look) {
    // One row above the board for the disc waiting to drop.
    const size = Math.max(1, Math.min(Math.floor(g.h / (DOWN + 1)), Math.floor(g.w / (ACROSS * 2)))), wide = size * 2, left = Math.floor((g.w - ACROSS * wide) / 2), top = Math.floor((g.h - (DOWN + 1) * size) / 2) + size;
    const flat = look.ascii || !look.colour, board = look.tone('#1c5fd8'), red = look.tone('#f03a3a'), yellow = look.tone('#f8d030'), hole = look.tone('#0b1220');
    const disc = (x: number, y: number, color: string, plain: string, ground?: string): void => {
      if (flat) fill(g, x + Math.floor((wide - 2) / 2), y + Math.floor((size - 1) / 2), 2, 1, plain, color, undefined, true);
      else if (size === 1) fill(g, x, y, 2, 1, look.colour ? '█' : plain, color, ground);
      else paint(g, look, x, y, wide, size, (u, v) => Math.hypot(u - 0.5, v - 0.5) < 0.34 ? color : undefined, plain, ground);
    };
    if (!flat) fill(g, left, top, ACROSS * wide, DOWN * size, ' ', board, board);
    for (let cell = 0; cell < ACROSS * DOWN; cell++) {
      const x = left + (cell % ACROSS) * wide, y = top + Math.floor(cell / ACROSS) * size, who = state.cells[cell]!, lit = state.line.includes(cell);
      if (flat) { if (who) disc(x, y, who > 0 ? red : yellow, lit ? (who > 0 ? '##' : '@@') : who > 0 ? 'XX' : 'OO'); else g.set(x + Math.floor((wide - 1) / 2), y + Math.floor((size - 1) / 2), '.', board); }
      else disc(x, y, who ? (lit ? look.tone('#ffffff') : who > 0 ? red : yellow) : hole, '  ', board);
    }
    if (flat) for (let y = 0; y < DOWN * size; y++) { g.set(left - 1, top + y, '|', board); g.set(left + ACROSS * wide, top + y, '|', board); }
    if (!state.over && state.mine) disc(left + state.column * wide, top - size, red, 'XX');
    else if (!state.over) g.write(left, top - 1, 'Thinking...'.slice(0, ACROSS * wide), look.tone('#c8c8c8'));
  },
  status: state => ({score: state.moves, over: state.over, won: state.winner > 0, note: state.over ? (state.winner > 0 ? 'four in a row, you win' : state.winner < 0 ? 'the computer lines up four' : 'a draw') : state.mine ? 'your move' : 'thinking'})
};
