import {fill, paint} from './draw.js';
import type {Game} from './types.js';

type State = {cells: Int8Array; cursor: number; mine: boolean; wait: number; winner: number; line: number[]; over: boolean};
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;

const lineOf = (cells: Int8Array): readonly number[] => LINES.find(([a, b, c]) => cells[a] !== 0 && cells[a] === cells[b] && cells[a] === cells[c]) ?? [];
/** The whole game is small enough to play out to the end: the value of a position for the side about to move, sooner wins counting for more. */
const value = (cells: Int8Array, who: number, depth: number): number => {
  if (lineOf(cells).length) return depth - 10;
  let best = -Infinity;
  for (let cell = 0; cell < 9; cell++) if (!cells[cell]) { cells[cell] = who; best = Math.max(best, -value(cells, -who, depth + 1)); cells[cell] = 0; }
  return best === -Infinity ? 0 : best;
};
const settle = (state: State): void => {
  state.line = [...lineOf(state.cells)];
  if (state.line.length) { state.winner = state.cells[state.line[0]!]!; state.over = true; }
  else if (state.cells.every(cell => cell !== 0)) state.over = true;
};

export const noughts: Game<State> = {
  id: 'tic-tac-toe',
  name: 'Tic-Tac-Toe',
  blurb: 'Noughts and crosses against a computer that never makes a mistake',
  keys: 'Arrows move · Space place',
  immediateInput: true,
  tickMs: 80,
  minCols: 12,
  minRows: 5,
  create(_cols, _rows, random) {
    // Who goes first is a toss of a coin; you are always the crosses.
    return {cells: new Int8Array(9), cursor: 4, mine: random() < 0.5, wait: 0, winner: 0, line: [], over: false};
  },
  fits: () => true,
  step(state, keys, random, input) {
    if (state.over) return;
    if (!state.mine) {
      if (input?.inputOnly) return;
      // A beat before the reply, so the player sees their own mark land first.
      if (++state.wait < 5) return;
      state.wait = 0;
      // Every reply is the best there is; among equals it picks at random, so games differ.
      let top = -Infinity, picks: number[] = [];
      for (let cell = 0; cell < 9; cell++) {
        if (state.cells[cell]) continue;
        state.cells[cell] = -1;
        const score = -value(state.cells, 1, 0);
        state.cells[cell] = 0;
        if (score > top) { top = score; picks = [cell]; } else if (score === top) picks.push(cell);
      }
      state.cells[picks[Math.floor(random() * picks.length)]!] = -1;
      state.mine = true;
      settle(state);
      return;
    }
    for (const key of keys) {
      const x = state.cursor % 3, y = Math.floor(state.cursor / 3);
      if (key === 'left') state.cursor = y * 3 + (x + 2) % 3;
      else if (key === 'right') state.cursor = y * 3 + (x + 1) % 3;
      else if (key === 'up') state.cursor = ((y + 2) % 3) * 3 + x;
      else if (key === 'down') state.cursor = ((y + 1) % 3) * 3 + x;
      else if (key === 'action' && !state.cells[state.cursor]) { state.cells[state.cursor] = 1; state.mine = false; settle(state); return; }
    }
  },
  draw(state, g, look) {
    // Three square cells each way with a ruled line between them, as large as the terminal allows.
    const tall = Math.max(1, Math.min(Math.floor((g.h - 2) / 3), Math.floor((g.w - 2) / 6))), wide = tall * 2, left = Math.floor((g.w - wide * 3 - 2) / 2), top = Math.floor((g.h - tall * 3 - 2) / 2);
    const flat = look.ascii || !look.colour, rule = look.tone('#8a93b8'), cross = look.tone('#4aa8ff'), nought = look.tone('#ff6a5a'), thick = 0.11;
    for (const line of [1, 2]) {
      fill(g, left + line * (wide + 1) - 1, top, 1, tall * 3 + 2, look.ascii ? '|' : '│', rule);
      fill(g, left, top + line * (tall + 1) - 1, wide * 3 + 2, 1, look.ascii ? '-' : '─', rule);
    }
    for (const x of [1, 2]) for (const y of [1, 2]) g.set(left + x * (wide + 1) - 1, top + y * (tall + 1) - 1, look.ascii ? '+' : '┼', rule);
    for (let cell = 0; cell < 9; cell++) {
      const x = left + (cell % 3) * (wide + 1), y = top + Math.floor(cell / 3) * (tall + 1), who = state.cells[cell]!, lit = state.line.includes(cell), here = cell === state.cursor && !state.over && state.mine;
      const ground = flat ? undefined : lit ? look.tone('#2a3a2a') : here ? look.tone('#1e2a44') : undefined, ink = lit && !flat ? look.tone('#ffffff') : who > 0 ? cross : nought;
      if (ground) fill(g, x, y, wide, tall, ' ', ink, ground);
      if (who && tall > 1) paint(g, look, x, y, wide, tall, who > 0
        ? (u, v) => u > 0.12 && u < 0.88 && v > 0.12 && v < 0.88 && (Math.abs(u - v) < thick || Math.abs(u + v - 1) < thick) ? ink : undefined
        : (u, v) => { const far = Math.hypot(u - 0.5, v - 0.5); return far < 0.4 && far > 0.4 - thick * 1.5 ? ink : undefined; }, who > 0 ? 'X' : 'O', ground);
      else if (who) g.set(x + tall - 1, y, who > 0 ? 'X' : 'O', ink, ground, true);
      if (here) { g.set(x, y + Math.floor((tall - 1) / 2), '[', g.paint.accent, ground, true); g.set(x + wide - 1, y + Math.floor((tall - 1) / 2), ']', g.paint.accent, ground, true); }
    }
  },
  status: state => ({score: state.cells.reduce((sum, cell) => sum + (cell > 0 ? 1 : 0), 0), over: state.over, won: state.winner > 0, note: state.over ? (state.winner > 0 ? 'three in a row, you win' : state.winner < 0 ? 'the computer wins' : 'a draw') : state.mine ? 'your move' : 'thinking'})
};
