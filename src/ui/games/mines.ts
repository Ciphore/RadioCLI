import {fill} from './draw.js';
import type {Game} from './types.js';

type State = {w: number; h: number; count: number; mines: Uint8Array; shown: Uint8Array; flags: Uint8Array; laid: boolean; cursor: number; left: number; clock: number; over: boolean; won: boolean; blown: number};
// The numbers keep the colours everyone knows them by.
const NUMBERS = ['', '#4a7dff', '#3fae52', '#ff5d5d', '#8a6aff', '#c0504a', '#35c0c0', '#e0e0e0', '#a0a0a0'];
const scale = (state: State, cols: number, rows: number): number => Math.min(Math.floor(cols / (state.w * 2)), Math.floor(rows / state.h));

const around = (state: State, cell: number): number[] => {
  const x = cell % state.w, y = Math.floor(cell / state.w), cells: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && x + dx >= 0 && x + dx < state.w && y + dy >= 0 && y + dy < state.h) cells.push(cell + dy * state.w + dx);
  return cells;
};
const near = (state: State, cell: number): number => around(state, cell).reduce((sum, next) => sum + state.mines[next]!, 0);
/** Mines go down after the first dig, clear of it, so the first move is never a loss. */
const lay = (state: State, first: number, random: () => number): void => {
  const safe = new Set([first, ...around(state, first)]), free = [...state.mines.keys()].filter(cell => !safe.has(cell));
  for (let n = 0; n < state.count && free.length; n++) state.mines[free.splice(Math.floor(random() * free.length), 1)[0]!] = 1;
  state.laid = true;
};
const dig = (state: State, start: number): void => {
  const queue = [start];
  while (queue.length) {
    const cell = queue.pop()!;
    if (state.shown[cell] || state.flags[cell]) continue;
    state.shown[cell] = 1; state.left--;
    if (state.mines[cell]) { state.over = true; state.blown = cell; return; }
    if (near(state, cell) === 0) queue.push(...around(state, cell));
  }
  if (state.left === 0) { state.over = true; state.won = true; }
};

export const mines: Game<State> = {
  id: 'mines',
  name: 'Mines',
  blurb: 'Clear the field by logic: each number counts the mines around it',
  keys: 'Arrows move · Space dig · f flag',
  immediateInput: true,
  tickMs: 100,
  minCols: 16,
  minRows: 6,
  create(cols, rows) {
    const size = Math.max(1, Math.min(Math.floor(cols / 32), Math.floor(rows / 10))), w = Math.max(6, Math.min(30, Math.floor(cols / (size * 2)))), h = Math.max(4, Math.min(16, Math.floor(rows / size)));
    const count = Math.max(3, Math.round(w * h * 0.15));
    return {w, h, count, mines: new Uint8Array(w * h), shown: new Uint8Array(w * h), flags: new Uint8Array(w * h), laid: false, cursor: Math.floor(h / 2) * w + Math.floor(w / 2), left: w * h - count, clock: 0, over: false, won: false, blown: -1};
  },
  fits: (state, cols, rows) => scale(state, cols, rows) >= 1,
  step(state, keys, random, input) {
    if (state.over) return;
    if (state.laid && !input?.inputOnly) state.clock++;
    for (const key of keys) {
      const x = state.cursor % state.w, y = Math.floor(state.cursor / state.w);
      if (key === 'left') state.cursor = y * state.w + (x + state.w - 1) % state.w;
      else if (key === 'right') state.cursor = y * state.w + (x + 1) % state.w;
      else if (key === 'up') state.cursor = ((y + state.h - 1) % state.h) * state.w + x;
      else if (key === 'down') state.cursor = ((y + 1) % state.h) * state.w + x;
      else if (key === 'alt') { if (!state.shown[state.cursor]) state.flags[state.cursor] = state.flags[state.cursor] ? 0 : 1; }
      else if (state.shown[state.cursor]) {
        // Digging on a number whose mines are all flagged opens the rest of its neighbours.
        const ring = around(state, state.cursor);
        if (ring.filter(cell => state.flags[cell]).length === near(state, state.cursor)) for (const cell of ring) { if (!state.over) dig(state, cell); }
      } else if (!state.flags[state.cursor]) { if (!state.laid) lay(state, state.cursor, random); dig(state, state.cursor); }
      if (state.over) return;
    }
  },
  draw(state, g, look) {
    const size = Math.max(1, scale(state, g.w, g.h)), wide = size * 2, left = Math.floor((g.w - state.w * wide) / 2), top = Math.floor((g.h - state.h * size) / 2), flat = look.ascii || !look.colour;
    const raised = look.tone('#b8b8b8'), sunk = look.tone('#3a3d46'), mid = Math.floor((size - 1) / 2);
    for (let cell = 0; cell < state.w * state.h; cell++) {
      const x = left + (cell % state.w) * wide, y = top + Math.floor(cell / state.w) * size, here = cell === state.cursor, shown = state.shown[cell], mine = state.mines[cell] && state.over, count = shown ? near(state, cell) : 0;
      const ground = flat ? undefined : mine && cell === state.blown ? look.tone('#d8283c') : shown || (mine && !state.won) ? sunk : (cell % state.w + Math.floor(cell / state.w)) % 2 ? raised : look.tone('#c8c8c8');
      const glyph = mine && !(state.won && !shown) ? (look.ascii ? '*' : '●') : state.flags[cell] ? (look.ascii ? 'F' : '⚑') : shown ? (count ? String(count) : ' ') : flat ? (look.ascii ? '#' : '▒') : ' ';
      const ink = look.tone(mine ? (flat ? '#ff5d5d' : '#101010') : state.flags[cell] ? '#d8283c' : shown ? NUMBERS[count] || '#e0e0e0' : '#8a8a8a');
      fill(g, x, y, wide, size, ' ', ink, ground);
      if (flat && !shown && !state.flags[cell] && !mine) fill(g, x, y, wide, size, glyph, ink);
      else g.set(x + size - 1, y + mid, glyph, ink, ground, true);
      // Raised tiles get a light edge once they are big enough to show one.
      if (!flat && size > 1 && !shown && !mine) fill(g, x, y, wide, 1, '▀', look.tone('#f0f0f0'), ground);
      if (!here) continue;
      // The cursor brackets the tile; a tile only two cells wide keeps its number and takes the closing bracket alone.
      for (let row = 0; row < size; row++) { if (size > 1 || shown === 0 || glyph === ' ') g.set(x, y + row, '[', g.paint.accent, ground, true); g.set(x + wide - 1, y + row, ']', g.paint.accent, ground, true); }
      if (size === 1 && !shown && (state.flags[cell] || mine)) g.set(x, y, glyph, ink, ground, true);
    }
  },
  status: state => ({score: state.w * state.h - state.count - state.left, over: state.over, won: state.won, note: `${state.count - state.flags.reduce((sum, flag) => sum + flag, 0)} mines · ${Math.floor(state.clock / 10)}s`})
};
