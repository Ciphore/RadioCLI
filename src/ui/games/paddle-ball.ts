import {fill, slab} from './draw.js';
import type {Game} from './types.js';

type State = {
  w: number; h: number; paddle: number; reach: number; glide: number; push: number;
  x: number; y: number; vx: number; vy: number; held: boolean; pace: number;
  across: number; down: number; wide: number; tall: number; roof: number; bricks: Uint8Array; left: number;
  score: number; lives: number; level: number; over: boolean;
};
// The wall of the arcade cabinet: two rows each of red, orange, green and yellow, worth more the higher they sit.
const ROWS = ['#d83a34', '#d83a34', '#e8762a', '#e8762a', '#3fa84a', '#3fa84a', '#e8d83a', '#e8d83a'];

const wall = (state: State): void => {
  state.bricks.fill(0);
  state.left = 0;
  // Later walls leave gaps, so the ball gets in behind the bricks sooner.
  for (let row = 0; row < state.down; row++) for (let col = 0; col < state.across; col++) {
    if (state.level > 1 && (col + row * state.level) % (5 - Math.min(2, state.level - 2)) === 0) continue;
    state.bricks[row * state.across + col] = 1 + Math.floor(row * ROWS.length / state.down);
    state.left++;
  }
};
const serve = (state: State): void => { state.held = true; state.x = state.paddle; state.y = state.h - 2; state.vx = 0.47 * state.pace; state.vy = -(0.22 + 0.02 * Math.min(6, state.level)) * state.pace; };

export const paddleBall: Game<State> = {
  id: 'paddle-ball',
  name: 'Paddle Ball',
  blurb: 'Keep the ball up and knock out every brick in the wall',
  keys: '←/→ move · Space serve',
  tickMs: 30,
  minCols: 16,
  minRows: 6,
  create(cols, rows) {
    // The court is the whole terminal: fourteen or so bricks across, in rows that thicken as it grows taller.
    const w = cols, h = rows, wide = Math.max(2, Math.floor(w / 14)), across = Math.floor(w / wide), tall = Math.max(1, Math.floor(h / 22)), down = Math.max(1, Math.min(8, Math.floor(h / 3 / tall))), roof = h >= 12 ? tall : 0;
    const state: State = {w, h, paddle: w / 2, reach: Math.max(2, Math.round(w / 14)), glide: 0, push: 0, x: 0, y: 0, vx: 0, vy: 0, held: true, pace: Math.max(1, h / 22),
      across, down, wide, tall, roof, bricks: new Uint8Array(across * down), left: 0, score: 0, lives: 3, level: 1, over: false};
    wall(state); serve(state);
    return state;
  },
  step(state, keys, _random, input) {
    if (state.over) return;
    if (keys.includes('action') || keys.includes('up')) state.held = false;
    // The paddle moves for as long as a direction is held and stops dead when it is let go.
    const move = (keys.includes('right') || input?.held.has('right') ? 1 : 0) - (keys.includes('left') || input?.held.has('left') ? 1 : 0);
    state.glide = move ? 1 : 0;
    if (move) { state.push = move; state.paddle = Math.max(state.reach, Math.min(state.w - state.reach, state.paddle + move * Math.max(1, state.w / 52))); }
    if (state.held) { state.x = state.paddle; state.y = state.h - 2; return; }
    // Move in steps of under half a cell so a fast ball cannot pass through a brick or the paddle.
    const parts = Math.max(1, Math.ceil(Math.max(Math.abs(state.vx), Math.abs(state.vy)) / 0.45));
    for (let part = 0; part < parts; part++) {
      const fromY = state.y;
      state.x += state.vx / parts; state.y += state.vy / parts;
      if (state.x < 0.5) { state.x = 0.5; state.vx = Math.abs(state.vx); }
      if (state.x > state.w - 0.5) { state.x = state.w - 0.5; state.vx = -Math.abs(state.vx); }
      if (state.y < 0.5) { state.y = 0.5; state.vy = Math.abs(state.vy); }
      const band = (y: number): number => Math.floor((y - state.roof) / state.tall), row = band(state.y), col = Math.floor(state.x / state.wide);
      if (state.y >= state.roof && row < state.down && col >= 0 && col < state.across && state.bricks[row * state.across + col]) {
        const brick = state.bricks[row * state.across + col]!;
        state.bricks[row * state.across + col] = 0;
        state.left--; state.score += (1 + 2 * Math.floor((ROWS.length - brick) / 2)) * state.level;
        // Coming in level with the row means it was struck from the side.
        if (band(fromY) === row) state.vx = -state.vx; else state.vy = -state.vy;
      }
      if (state.vy > 0 && state.y >= state.h - 1.5 && state.y < state.h - 0.5 && Math.abs(state.x - state.paddle) <= state.reach + 0.6) {
        state.y = state.h - 1.5;
        state.vy = -Math.abs(state.vy);
        state.vx = ((state.x - state.paddle) / state.reach * 1.15 + state.push * (state.glide > 0 ? 0.16 : 0)) * state.pace;
      }
      if (state.y > state.h + 0.5) { if (--state.lives <= 0) state.over = true; else serve(state); return; }
    }
    if (state.left === 0) { state.level++; wall(state); serve(state); }
  },
  draw(state, g, look) {
    const left = Math.floor((g.w - state.w) / 2), top = Math.floor((g.h - state.h) / 2), flat = look.ascii || !look.colour;
    for (let row = 0; row < state.down; row++) for (let col = 0; col < state.across; col++) {
      const brick = state.bricks[row * state.across + col]!;
      if (!brick) continue;
      const x = left + col * state.wide, y = top + state.roof + row * state.tall, paint = look.tone(ROWS[brick - 1]!);
      // Each brick stops a cell short of the next, which leaves the mortar line between them.
      if (flat) fill(g, x, y, state.wide - 1, state.tall, look.ascii ? '#' : '▇', paint);
      else if (state.tall === 1) fill(g, x, y, state.wide - 1, 1, '▇', paint);
      else { slab(g, look, x, y, state.wide - 1, state.tall - 1, paint, '#'); fill(g, x, y + state.tall - 1, state.wide - 1, 1, '▀', paint); }
    }
    const bat = look.tone('#4aa8ff');
    for (let x = -state.reach; x <= state.reach; x++) g.set(left + Math.round(state.paddle) + x, top + state.h - 1, look.ascii ? '=' : '▀', bat, undefined, true);
    g.set(left + Math.floor(state.x), top + Math.max(0, Math.min(state.h - 1, Math.floor(state.y))), look.ascii ? 'o' : '●', look.tone('#ffffff'), undefined, true);
    if (state.held) g.write(left + Math.max(0, Math.floor((state.w - 14) / 2)), top + Math.floor(state.h * 0.65), 'Space to serve', look.tone('#c8c8c8'));
  },
  status: state => ({score: state.score, over: state.over, lives: state.lives, level: state.level})
};
