import {hash} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

type Pipe = {x: number; gap: number; passed: boolean};
type State = {w: number; h: number; size: number; y: number; vy: number; pipes: Pipe[]; open: number; travel: number; started: boolean; score: number; over: boolean; fall: number};
// The bird is two tiles long and one and a half high, with its wing up or down.
const BIRD = [['..kkkk..', '.kyywwk.', 'kyyywkwk', 'kwwyyooo', '.kyyooo.', '..kkkk..'], ['..kkkk..', '.kyywwk.', 'kyyywkwk', 'kyyyyooo', '.kwwooo.', '..kkkk..']];
const AT = 4, SPACING = 9.5, WIDE = 2.4, LONG = 2, HIGH = 1.5;
// A flap rises about 1.7 tiles. Keep the same arc at every terminal size.
const DT = 0.03, GRAVITY = 26, FLAP = -9.5, DIVE = 10, PACE = 5;

const pipe = (state: State, x: number, random: () => number): Pipe => {
  const previous = state.pipes.at(-1)?.gap ?? state.y - state.open / 2;
  const low = Math.max(1, previous - 3), high = Math.min(state.h - 2 - state.open, previous + 3);
  return {x, gap: low + random() * Math.max(0, high - low), passed: false};
};

export const flap: Game<State> = {
  id: 'flap',
  name: 'Flap',
  blurb: 'Keep a small bird in the air and thread the gaps between the pipes',
  keys: 'Space or ↑ flap',
  tickMs: DT * 1000,
  minCols: 24,
  minRows: 8,
  create(cols, rows, random) {
    // Measured in square tiles; the bottom tile is the ground.
    const size = Math.max(1, Math.min(Math.floor(rows / 12), Math.floor(cols / 24))), state: State = {w: cols / (size * 2), h: rows / size, size, y: rows / size * 0.4, vy: 0, pipes: [], open: 0, travel: 0, started: false, score: 0, over: false, fall: 0};
    state.open = Math.max(4.2, Math.min(5.4, state.h * 0.44));
    for (let n = 0; n < Math.ceil(state.w / SPACING) + 2; n++) state.pipes.push(pipe(state, Math.min(15, Math.max(state.w * 0.8, 12)) + n * SPACING, random));
    return state;
  },
  step(state, keys, random) {
    if (state.over) return;
    const flapped = keys.some(key => key === 'action' || key === 'up');
    // The bird hovers until the first flap, so nobody loses before they are ready.
    if (!state.started) { state.travel += DT; state.y = state.h * 0.4 + Math.sin(state.travel * 4) * 0.18; if (!flapped) return; state.started = true; }
    if (state.fall > 0) { state.vy = Math.min(DIVE * 1.4, state.vy + GRAVITY * DT); state.y += state.vy * DT; if (state.y >= state.h - 1 - HIGH || --state.fall === 0) { state.y = Math.min(state.y, state.h - 1 - HIGH); state.over = true; } return; }
    // Ignore bursts of auto-repeat immediately after takeoff.
    if (flapped && state.vy > FLAP + GRAVITY * 0.12) state.vy = FLAP;
    const nextVy = Math.min(DIVE, state.vy + GRAVITY * DT);
    state.y += (state.vy + nextVy) * 0.5 * DT;
    state.vy = nextVy; state.travel += DT;
    const pace = PACE + Math.min(1.5, state.score * 0.1);
    for (const each of state.pipes) {
      each.x -= pace * DT;
      if (!each.passed && each.x + WIDE < AT) { each.passed = true; state.score++; }
      if (each.x < AT + LONG - 0.25 && each.x + WIDE > AT + 0.25 && (state.y + 0.2 < each.gap || state.y + HIGH - 0.2 > each.gap + state.open)) state.fall = 60;
    }
    if (state.pipes[0]!.x < -WIDE - 1) { state.pipes.shift(); state.pipes.push(pipe(state, state.pipes[state.pipes.length - 1]!.x + SPACING, random)); }
    if (state.y < 0) { state.y = 0; state.vy = 0; }
    if (state.y > state.h - 1 - HIGH) { state.y = state.h - 1 - HIGH; state.over = true; }
  },
  draw(state, g, look) {
    const size = state.size, wide = size * 2, flat = look.ascii || !look.colour, sky = look.tone('#70c5ce'), green = look.tone('#73bf2e'), dark = look.tone('#558022'), ground = g.h - size;
    if (!flat) {
      fill(g, 0, 0, g.w, g.h, ' ', sky, sky);
      // A skyline of low cloud that slides by slower than the pipes.
      for (let x = 0; x < g.w; x++) { const tall = Math.round((0.6 + 1.4 * hash(Math.floor((x + state.travel * 0.7 * wide) / (3 * size)), 3)) * size); fill(g, x, ground - tall, 1, tall, ' ', look.tone('#e8fcd8'), look.tone('#e8fcd8')); }
    }
    for (const each of state.pipes) {
      const x = Math.round(each.x * wide), w = Math.round(WIDE * wide), upper = Math.round(each.gap * size), lower = Math.round((each.gap + state.open) * size), lip = Math.max(1, Math.floor(size / 2));
      if (x >= g.w || x + w < 0) continue;
      if (flat) { fill(g, x, 0, w, upper, look.ascii ? '|' : '║', green); fill(g, x, lower, w, ground - lower, look.ascii ? '|' : '║', green); fill(g, x - 1, upper - 1, w + 2, 1, '=', green); fill(g, x - 1, lower, w + 2, 1, '=', green); continue; }
      for (const [from, to] of [[0, upper], [lower, ground]] as const) { fill(g, x, from, w, to - from, ' ', green, green); fill(g, x, from, Math.max(1, Math.floor(w / 4)), to - from, ' ', look.tone('#9be45a'), look.tone('#9be45a')); fill(g, x + w - Math.max(1, Math.floor(w / 5)), from, Math.max(1, Math.floor(w / 5)), to - from, ' ', dark, dark); }
      fill(g, x - 1, upper - lip, w + 2, lip, ' ', dark, dark); fill(g, x - 1, lower, w + 2, lip, ' ', dark, dark);
    }
    if (flat) fill(g, 0, ground, g.w, size, '#', look.tone('#ded895'));
    else { fill(g, 0, ground, g.w, size, ' ', look.tone('#ded895'), look.tone('#ded895')); fill(g, 0, ground, g.w, 1, '▀', green, look.tone('#ded895')); }
    const bx = Math.round(AT * wide), birdY = state.y * size, by = Math.floor(birdY);
    if (flat) g.write(bx, Math.round(birdY), state.fall > 0 ? 'xx>' : '@@>', look.tone('#f8d020'));
    else {
      const sprite = picture(BIRD[state.vy < -3 ? 1 : 0]!, {k: look.tone('#3a2a18'), y: look.tone('#f8d020'), w: look.tone('#ffffff'), o: look.tone('#f87820')});
      const offset = Math.round((birdY - by) * 2) / 2, height = Math.ceil(HIGH * size + offset);
      paint(g, look, bx, by, LONG * wide, height, (u, v) => {
        const local = (v * height - offset) / (HIGH * size);
        return local >= 0 && local < 1 ? sprite(u, local) : undefined;
      }, '@', sky);
    }
    if (!state.started) g.write(Math.max(0, Math.floor((g.w - 14) / 2)), Math.floor(g.h * 0.7), ' Space to flap ', look.tone('#ffffff'), flat ? undefined : look.tone('#3a2a18'));
  },
  status: state => ({score: state.score, over: state.over})
};
