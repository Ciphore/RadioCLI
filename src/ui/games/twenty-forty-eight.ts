import {fill} from './draw.js';
import type {Game} from './types.js';

type State = {cells: number[]; score: number; best: number; over: boolean; fresh: number};
// The colours of the original: paper tiles warming to orange and gold as the numbers climb.
const TILES: Record<number, [string, string]> = {
  0: ['#cdc1b4', '#cdc1b4'], 2: ['#eee4da', '#776e65'], 4: ['#ede0c8', '#776e65'], 8: ['#f2b179', '#f9f6f2'], 16: ['#f59563', '#f9f6f2'], 32: ['#f67c5f', '#f9f6f2'],
  64: ['#f65e3b', '#f9f6f2'], 128: ['#edcf72', '#f9f6f2'], 256: ['#edcc61', '#f9f6f2'], 512: ['#edc850', '#f9f6f2'], 1024: ['#edc53f', '#f9f6f2'], 2048: ['#edc22e', '#f9f6f2']
};

const drop = (state: State, random: () => number): void => {
  const free = state.cells.flatMap((value, index) => value ? [] : [index]);
  if (free.length === 0) return;
  state.fresh = free[Math.floor(random() * free.length)]!;
  state.cells[state.fresh] = random() < 0.9 ? 2 : 4;
};
/** Slide one row toward its start, merging each pair of equals once; returns the points won. */
const squash = (row: number[]): number => {
  const kept = row.filter(Boolean);
  let won = 0;
  for (let n = 0; n < kept.length - 1; n++) if (kept[n] === kept[n + 1]) { kept[n]! *= 2; won += kept[n]!; kept.splice(n + 1, 1); }
  for (let n = 0; n < 4; n++) row[n] = kept[n] ?? 0;
  return won;
};
const lines = (key: string): number[][] => [0, 1, 2, 3].map(line => [0, 1, 2, 3].map(step => {
  const along = key === 'right' || key === 'down' ? 3 - step : step;
  return key === 'left' || key === 'right' ? line * 4 + along : along * 4 + line;
}));
const stuck = (cells: number[]): boolean => cells.every((value, index) => value && value !== cells[index + 4] && (index % 4 === 3 || value !== cells[index + 1]));

export const twentyFortyEight: Game<State> = {
  id: '2048',
  name: '2048',
  blurb: 'Slide the tiles; equal numbers merge. Can you build 2048?',
  keys: 'Arrows or WASD slide',
  immediateInput: true,
  tickMs: 80,
  minCols: 24,
  minRows: 4,
  create(_cols, _rows, random) {
    const state: State = {cells: new Array<number>(16).fill(0), score: 0, best: 0, over: false, fresh: -1};
    drop(state, random); drop(state, random);
    return state;
  },
  fits: () => true,
  step(state, keys, random) {
    if (state.over) return;
    for (const key of keys) {
      if (key !== 'up' && key !== 'down' && key !== 'left' && key !== 'right') continue;
      const before = state.cells.join();
      for (const line of lines(key)) {
        const row = line.map(index => state.cells[index]!);
        state.score += squash(row);
        line.forEach((index, n) => { state.cells[index] = row[n]!; });
      }
      if (state.cells.join() === before) continue;
      drop(state, random);
      state.best = Math.max(...state.cells);
      if (stuck(state.cells)) { state.over = true; return; }
    }
  },
  draw(state, g, look) {
    // Tiles as near square as the terminal allows, never narrower than the widest number.
    const tall = Math.max(1, Math.min(Math.floor(g.h / 4), Math.floor(g.w / 4 / 2))), wide = Math.max(6, Math.min(Math.floor(g.w / 4), tall * 2 + (tall > 2 ? 0 : 2)));
    const left = Math.floor((g.w - wide * 4) / 2), top = Math.floor((g.h - tall * 4) / 2), flat = look.ascii || !look.colour, gap = tall > 1 ? 1 : 0;
    if (!flat) fill(g, left, top, wide * 4, tall * 4, ' ', look.tone('#bbada0'), look.tone('#bbada0'));
    state.cells.forEach((value, index) => {
      const x = left + (index % 4) * wide, y = top + Math.floor(index / 4) * tall, [paper, ink] = TILES[Math.min(value, 2048)] ?? TILES[2048]!, text = value ? String(value) : flat ? '.' : '';
      if (!flat) fill(g, x + gap, y, wide - gap * 2, tall - gap, ' ', look.tone(paper), look.tone(paper));
      else if (tall > 1) { g.set(x, y, '[', look.tone('#bbada0')); g.set(x + wide - 1, y, ']', look.tone('#bbada0')); }
      const tx = x + Math.floor((wide - text.length) / 2), ty = y + Math.floor((tall - gap - 1) / 2);
      for (let n = 0; n < text.length; n++) g.set(tx + n, ty, text[n]!, flat ? look.tone(value >= 8 ? '#f2b179' : '#eee4da') : look.tone(ink), flat ? undefined : look.tone(paper), true);
    });
  },
  status: state => ({score: state.score, over: state.over, won: state.best >= 2048, note: state.best >= 2048 ? '2048 reached!' : `best tile ${state.best || 2}`})
};
