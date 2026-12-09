import {fill, frame, slab} from './draw.js';
import type {Game, GameDirection} from './types.js';

type State = {w: number; h: number; body: number[]; heading: number; turns: number[]; food: number; grow: number; score: number; over: boolean; won: boolean};
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const HEADING = {up: 0, right: 1, down: 2, left: 3} as const;
/** The largest square the field's squares can be, drawn inside a one-cell border. */
const scale = (state: State, cols: number, rows: number): number => Math.min(Math.floor((cols - 2) / (state.w * 2)), Math.floor((rows - 2) / state.h));

const placeFood = (state: State, random: () => number): void => {
  const free: number[] = [], taken = new Set(state.body);
  for (let cell = 0; cell < state.w * state.h; cell++) if (!taken.has(cell)) free.push(cell);
  if (free.length === 0) { state.won = true; state.over = true; return; }
  state.food = free[Math.floor(random() * free.length)]!;
};

export const snake: Game<State> = {
  id: 'snake',
  name: 'Snake',
  blurb: 'Eat, grow, and keep clear of the walls and your own tail',
  keys: 'Arrows or WASD steer',
  earlyInput: true,
  tickMs: 110,
  minCols: 12,
  minRows: 5,
  create(cols, rows, random) {
    // A field of about two dozen chunky squares across, as on a phone screen, however large the terminal.
    const size = Math.max(1, Math.min(Math.floor((cols - 2) / 40), Math.floor((rows - 2) / 10)));
    const w = Math.max(5, Math.floor((cols - 2) / (size * 2))), h = Math.max(3, Math.floor((rows - 2) / size)), row = Math.floor(h / 2), head = row * w + Math.floor(w / 2);
    const state: State = {w, h, body: [head, head - 1, head - 2], heading: 1, turns: [], food: 0, grow: 0, score: 0, over: false, won: false};
    placeFood(state, random);
    return state;
  },
  fits: (state, cols, rows) => scale(state, cols, rows) >= 1,
  step(state, keys, random) {
    if (state.over) return;
    // Turns queue up, so a quick left-then-up is taken a square apart rather than lost.
    for (const key of keys) if (key in HEADING && state.turns.length < 3) state.turns.push(HEADING[key as GameDirection]);
    while (state.turns.length) {
      const turn = state.turns.shift()!;
      if ((turn + 2) % 4 !== state.heading && turn !== state.heading) { state.heading = turn; break; }
    }
    const head = state.body[0]!, x = head % state.w + STEP[state.heading]![0], y = Math.floor(head / state.w) + STEP[state.heading]![1], next = y * state.w + x;
    const tail = state.body[state.body.length - 1]!;
    if (x < 0 || x >= state.w || y < 0 || y >= state.h || (state.body.includes(next) && !(next === tail && state.grow === 0))) { state.over = true; return; }
    state.body.unshift(next);
    if (state.grow > 0) state.grow--; else state.body.pop();
    if (next === state.food) { state.score += 10; state.grow += 1; placeFood(state, random); }
  },
  draw(state, g, look) {
    const size = Math.max(1, scale(state, g.w, g.h)), wide = size * 2, left = Math.floor((g.w - state.w * wide) / 2), top = Math.floor((g.h - state.h * size) / 2);
    const green = look.tone(state.over && !state.won ? '#2f8a22' : '#5fd13f'), red = look.tone('#ff4040'), flat = look.ascii || !look.colour;
    frame(g, look, left - 1, top - 1, state.w * wide + 2, state.h * size + 2, look.tone('#5fd13f'));
    const at = (cell: number): [number, number] => [left + (cell % state.w) * wide, top + Math.floor(cell / state.w) * size];
    // One plain colour from nose to tail: the snake reads as a single line of squares.
    state.body.forEach((cell, index) => slab(g, look, ...at(cell), wide, size, green, index === 0 ? '@' : 'o'));
    const [hx, hy] = at(state.body[0]!);
    if (!flat) {
      // Two eyes on the leading edge of the head.
      const [dx, dy] = STEP[state.heading]!, along = dx > 0 ? wide - 1 : 0, down = dy > 0 ? size - 1 : 0;
      if (dx) { g.set(hx + along, hy, size > 1 ? '▄' : '▪', '#101010', green); if (size > 1) g.set(hx + along, hy + size - 1, '▀', '#101010', green); }
      else { g.set(hx, hy + down, '▪', '#101010', green); g.set(hx + wide - 1, hy + down, '▪', '#101010', green); }
    }
    if (!state.won) {
      const [fx, fy] = at(state.food);
      if (flat) fill(g, fx, fy, wide, size, '*', red);
      else if (size === 1) fill(g, fx, fy, wide, 1, '█', red);
      else slab(g, look, fx, fy, wide, size, red, '*');
    }
  },
  status: state => ({score: state.score, over: state.over, won: state.won, note: `length ${state.body.length}`})
};
