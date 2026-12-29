import {fill} from './draw.js';
import type {Game} from './types.js';

type State = {given: Uint8Array; cells: Uint8Array; cursor: number; clock: number; over: boolean};

const peers = (cell: number): number[] => {
  const x = cell % 9, y = Math.floor(cell / 9), found = new Set<number>();
  for (let n = 0; n < 9; n++) { found.add(y * 9 + n); found.add(n * 9 + x); found.add((y - y % 3 + Math.floor(n / 3)) * 9 + x - x % 3 + n % 3); }
  found.delete(cell);
  return [...found];
};
const PEERS = Array.from({length: 81}, (_, cell) => peers(cell));
const CELL_ROW = Uint8Array.from({length: 81}, (_, cell) => Math.floor(cell / 9));
const CELL_COL = Uint8Array.from({length: 81}, (_, cell) => cell % 9);
const CELL_BOX = Uint8Array.from({length: 81}, (_, cell) => Math.floor(cell / 27) * 3 + Math.floor((cell % 9) / 3));
const POPCOUNT = Uint8Array.from({length: 512}, (_, bits) => {
  let n = bits, c = 0;
  while (n) { n &= n - 1; c++; }
  return c;
});
const allowed = (cells: Uint8Array, cell: number, digit: number): boolean => PEERS[cell]!.every(peer => cells[peer] !== digit);
/** Count the ways to finish a grid, stopping at `limit`: one means the puzzle has a single answer. */
const solutions = (cells: Uint8Array, limit: number): number => {
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);
  for (let at = 0; at < 81; at++) {
    const digit = cells[at]!;
    if (digit) {
      const bit = 1 << (digit - 1);
      rowMask[CELL_ROW[at]!]! |= bit;
      colMask[CELL_COL[at]!]! |= bit;
      boxMask[CELL_BOX[at]!]! |= bit;
    }
  }
  const solve = (remainingLimit: number): number => {
    // Fill the most constrained empty cell first; it keeps the search short.
    let cell = -1, fewest = 10, bestMask = 0;
    for (let at = 0; at < 81; at++) {
      if (cells[at]) continue;
      const avail = ~(rowMask[CELL_ROW[at]!]! | colMask[CELL_COL[at]!]! | boxMask[CELL_BOX[at]!]!) & 0x1ff;
      const count = POPCOUNT[avail]!;
      if (count === 0) return 0;
      if (count < fewest) {
        fewest = count;
        cell = at;
        bestMask = avail;
        if (count === 1) break;
      }
    }
    if (cell < 0) return 1;
    const r = CELL_ROW[cell]!, c = CELL_COL[cell]!, b = CELL_BOX[cell]!;
    let found = 0;
    for (let mask = bestMask; mask && found < remainingLimit; mask &= mask - 1) {
      const bit = mask & -mask;
      const digit = 32 - Math.clz32(bit);
      cells[cell] = digit;
      rowMask[r]! |= bit;
      colMask[c]! |= bit;
      boxMask[b]! |= bit;
      found += solve(remainingLimit - found);
      cells[cell] = 0;
      rowMask[r]! &= ~bit;
      colMask[c]! &= ~bit;
      boxMask[b]! &= ~bit;
    }
    return found;
  };
  return solve(limit);
};
const shuffled = <T,>(items: T[], random: () => number): T[] => { for (let n = items.length - 1; n > 0; n--) { const pick = Math.floor(random() * (n + 1)); [items[n], items[pick]] = [items[pick]!, items[n]!]; } return items; };
const wrong = (state: State, cell: number): boolean => state.cells[cell] !== 0 && !allowed(state.cells, cell, state.cells[cell]!);

export const sudoku: Game<State> = {
  id: 'sudoku',
  name: 'Sudoku',
  blurb: 'Fill the grid so every row, column and box holds 1 to 9 once',
  keys: 'Arrows move · 1-9 write · Space next figure · f clear',
  immediateInput: true,
  tickMs: 100,
  digits: true,
  minCols: 20,
  minRows: 9,
  create(_cols, _rows, random) {
    // Start from a full valid grid (a shifted pattern with its rows, columns and figures shuffled), then take figures away while the answer stays unique.
    const lines = (): number[] => shuffled([0, 1, 2], random).flatMap(band => shuffled([0, 1, 2], random).map(line => band * 3 + line));
    const rows = lines(), cols = lines(), figures = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random), cells = new Uint8Array(81);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) cells[y * 9 + x] = figures[(rows[y]! * 3 + Math.floor(rows[y]! / 3) + cols[x]!) % 9]!;
    let left = 81;
    for (const cell of shuffled([...cells.keys()], random)) {
      if (left <= 32) break;
      const kept = cells[cell]!;
      cells[cell] = 0;
      if (solutions(cells, 2) === 1) left--; else cells[cell] = kept;
    }
    return {given: cells.map(value => value ? 1 : 0), cells, cursor: cells.indexOf(0), clock: 0, over: false};
  },
  fits: () => true,
  step(state, keys, _random, input) {
    if (state.over) return;
    if (!input?.inputOnly) state.clock++;
    for (const key of keys) {
      const x = state.cursor % 9, y = Math.floor(state.cursor / 9);
      if (key === 'left') state.cursor = y * 9 + (x + 8) % 9;
      else if (key === 'right') state.cursor = y * 9 + (x + 1) % 9;
      else if (key === 'up') state.cursor = ((y + 8) % 9) * 9 + x;
      else if (key === 'down') state.cursor = ((y + 1) % 9) * 9 + x;
      else if (!state.given[state.cursor]) state.cells[state.cursor] = key === 'alt' ? 0 : key === 'action' ? (state.cells[state.cursor]! + 1) % 10 : Number(key);
    }
    if (state.cells.every((value, cell) => value && !wrong(state, cell))) state.over = true;
  },
  draw(state, g, look) {
    // Cells are an odd number of columns wide so a figure sits in the middle; a spare column and row part the boxes when there is room.
    let tall = 1;
    while (9 * (tall + 1) + 2 <= g.h && 9 * (2 * tall + 3) + 2 <= g.w) tall++;
    const wide = tall === 1 && g.w < 29 ? 2 : 2 * tall + 1, gap = g.h >= 9 * tall + 2 ? 1 : 0, left = Math.floor((g.w - 9 * wide - 2) / 2), top = Math.floor((g.h - 9 * tall - gap * 2) / 2);
    const flat = look.ascii || !look.colour, rule = look.tone('#5a6a8a');
    for (let cell = 0; cell < 81; cell++) {
      const cx = cell % 9, cy = Math.floor(cell / 9), x = left + cx * wide + Math.floor(cx / 3), y = top + cy * tall + Math.floor(cy / 3) * gap, here = cell === state.cursor, value = state.cells[cell]!;
      const linked = PEERS[state.cursor]!.includes(cell), same = value !== 0 && value === state.cells[state.cursor];
      const ground = flat ? undefined : here ? look.tone('#f2e05a') : same ? look.tone('#3a5a9a') : linked ? look.tone('#1e2a44') : (Math.floor(cx / 3) + Math.floor(cy / 3)) % 2 ? look.tone('#141c2c') : look.tone('#1a2438');
      const ink = wrong(state, cell) ? look.tone('#ff5d5d') : here && !flat ? look.tone('#101010') : state.given[cell] ? look.tone('#f2f2f2') : look.tone('#6ab8ff');
      fill(g, x, y, wide, tall, ' ', ink, ground);
      g.set(x + Math.floor((wide - 1) / 2), y + Math.floor((tall - 1) / 2), value ? String(value) : flat ? '.' : ' ', ink, ground, state.given[cell] === 1);
      if (here && flat && wide > 2) { g.set(x, y + Math.floor((tall - 1) / 2), '[', g.paint.accent, undefined, true); g.set(x + wide - 1, y + Math.floor((tall - 1) / 2), ']', g.paint.accent, undefined, true); }
      else if (here && flat) g.set(x + 1, y, '<', g.paint.accent, undefined, true);
    }
    if (flat) for (const box of [1, 2]) {
      for (let y = 0; y < 9 * tall + gap * 2; y++) g.set(left + box * 3 * wide + box - 1, top + y, '|', rule);
      if (gap) for (let x = 0; x < 9 * wide + 2; x++) g.set(left + x, top + box * 3 * tall + box - 1, x === 3 * wide || x === 6 * wide + 1 ? '+' : '-', rule);
    }
  },
  status: state => {
    const empty = state.cells.reduce((sum, value) => sum + (value ? 0 : 1), 0), seconds = Math.floor(state.clock / 10);
    return {score: 81 - empty - state.given.reduce((sum, value) => sum + value, 0), over: state.over, won: state.over, note: `${empty} to go · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`};
  }
};
