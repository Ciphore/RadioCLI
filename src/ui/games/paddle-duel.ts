import {figures, fill} from './draw.js';
import type {Game} from './types.js';

type State = {
  w: number; h: number; reach: number; mine: number; theirs: number;
  x: number; y: number; vx: number; vy: number; serve: number; rally: number;
  score: number; against: number; over: boolean;
};
const GOAL = 7;

const serve = (state: State, toward: number): void => {
  Object.assign(state, {x: state.w / 2, y: state.h / 2, vx: toward * state.w / 93, vy: (state.rally % 2 ? 1 : -1) * state.h / 120, serve: 20, rally: 0});
};

export const paddleDuel: Game<State> = {
  id: 'paddle-duel',
  name: 'Paddle Duel',
  blurb: 'Table tennis against the computer, first to seven',
  keys: '↑/↓ move your paddle',
  tickMs: 30,
  minCols: 24,
  minRows: 6,
  create(cols, rows) {
    const state: State = {w: cols, h: rows, reach: Math.max(1, Math.round(rows / 9)), mine: rows / 2, theirs: rows / 2, x: 0, y: 0, vx: 0, vy: 0, serve: 0, rally: 0, score: 0, against: 0, over: false};
    serve(state, 1);
    return state;
  },
  step(state, keys, random, input) {
    if (state.over) return;
    const clamp = (y: number): number => Math.max(state.reach + 0.5, Math.min(state.h - state.reach - 0.5, y));
    // The paddle moves for as long as a direction is held.
    const move = (keys.includes('down') || input?.held.has('down') ? 1 : 0) - (keys.includes('up') || input?.held.has('up') ? 1 : 0);
    if (move) state.mine = clamp(state.mine + move * Math.max(0.5, state.h / 38));
    // The computer follows the ball only while it is coming, and never quite fast enough to be unbeatable.
    const aim = state.vx > 0 ? state.y : state.h / 2, pace = Math.max(0.22, state.h / 74) * (state.vx > 0 ? 1 : 0.4);
    if (Math.abs(aim - state.theirs) > state.reach * 0.5) state.theirs = clamp(state.theirs + Math.sign(aim - state.theirs) * pace);
    if (state.serve > 0) { state.serve--; return; }
    const parts = Math.max(1, Math.ceil(Math.abs(state.vx) / 0.9));
    for (let part = 0; part < parts; part++) {
      state.x += state.vx / parts; state.y += state.vy / parts;
      if (state.y < 0.5) { state.y = 0.5; state.vy = Math.abs(state.vy); }
      if (state.y > state.h - 0.5) { state.y = state.h - 0.5; state.vy = -Math.abs(state.vy); }
      for (const [edge, paddle, way] of [[2, state.mine, 1], [state.w - 2, state.theirs, -1]] as const) {
        if ((way > 0 ? state.vx < 0 && state.x <= edge && state.x > edge - 1.5 : state.vx > 0 && state.x >= edge && state.x < edge + 1.5) && Math.abs(state.y - paddle) <= state.reach + 0.8) {
          // Each return is a little faster, and the angle depends on where the ball met the paddle.
          state.x = edge; state.rally++;
          state.vx = way * Math.min(state.w / 30, Math.abs(state.vx) * 1.06);
          state.vy = (state.y - paddle) / (state.reach + 0.8) * state.h / 43 + (random() - 0.5) * 0.04;
        }
      }
      if (state.x < 0) { state.against++; if (state.against >= GOAL) state.over = true; else serve(state, -1); return; }
      if (state.x > state.w) { state.score++; if (state.score >= GOAL) state.over = true; else serve(state, 1); return; }
    }
  },
  draw(state, g, look) {
    const left = Math.floor((g.w - state.w) / 2), top = Math.floor((g.h - state.h) / 2), white = look.tone('#f2f2f2'), flat = look.ascii || !look.colour, mid = left + Math.floor(state.w / 2);
    for (let y = 0; y < state.h; y += 2) g.set(mid, top + y, look.ascii ? ':' : '┃', look.tone('#8a8a8a'));
    const scale = state.h >= 20 && state.w >= 60 ? 2 : 1;
    if (state.h >= 9 && state.w >= 30) {
      figures(g, look, mid - 3 - 3 * scale - (state.score > 9 ? 4 * scale : 0), top + 1, state.score, scale, white);
      figures(g, look, mid + 4, top + 1, state.against, scale, white);
    } else { g.write(mid - 3, top, String(state.score), white); g.write(mid + 3, top, String(state.against), white); }
    for (const [x, paddle] of [[1, state.mine], [state.w - 2, state.theirs]] as const) {
      const from = Math.round(paddle - state.reach - 0.5);
      if (flat) fill(g, left + x, top + from, 1, state.reach * 2 + 1, look.ascii ? '|' : '█', white, undefined, true);
      else fill(g, left + x - (x === 1 ? 1 : 0), top + from, 2, state.reach * 2 + 1, ' ', white, white);
    }
    const bx = left + Math.max(0, Math.min(state.w - 1, Math.floor(state.x))), by = top + Math.max(0, Math.min(state.h - 1, Math.floor(state.y)));
    if (flat) g.set(bx, by, look.ascii ? 'o' : '■', white, undefined, true);
    else { g.set(bx, by, ' ', white, white); g.set(Math.min(left + state.w - 1, bx + 1), by, ' ', white, white); }
  },
  status: state => ({score: state.score, over: state.over, won: state.score >= GOAL, note: `you ${state.score} · computer ${state.against}`})
};
