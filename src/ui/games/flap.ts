import {hash} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

type Pipe = {x: number; gap: number; passed: boolean};
type State = {w: number; h: number; size: number; y: number; vy: number; pipes: Pipe[]; open: number; travel: number; started: boolean; score: number; over: boolean; fall: number};
// The bird is two tiles long and one and a half high, with its wing up or down.
const BIRD = [['..kkkk..', '.kyywwk.', 'kyyywkwk', 'kwwyyooo', '.kyyooo.', '..kkkk..'], ['..kkkk..', '.kyywwk.', 'kyyywkwk', 'kyyyyooo', '.kwwooo.', '..kkkk..']];
const AT = 4, SPACING = 9.5, WIDE = 2.4, LONG = 2, HIGH = 1.5;
// Motion in tiles and seconds: a sharp flap against heavy gravity, as in the original.
const DT = 0.03, GRAVITY = 36, FLAP = -10.5, DIVE = 15, PACE = 4.4;

const pipe = (state: State, x: number, random: () => number): Pipe => ({x, gap: 1 + random() * Math.max(0.5, state.h - 1 - state.open - 2), passed: false});

export const flap: Game<State> = {
  id: 'flap',
  name: 'Flap',
  blurb: 'Keep a small bird in the air and thread the gaps between the pipes',
  keys: 'Space or ↑ flap',
  tickMs: 30,
  minCols: 24,
  minRows: 8,
  create(cols, rows, random) {
    // Measured in square tiles; the bottom tile is the ground.
    const size = Math.max(1, Math.floor(rows / 12)), state: State = {w: cols / (size * 2), h: rows / size, size, y: rows / size * 0.4, vy: 0, pipes: [], open: 0, travel: 0, started: false, score: 0, over: false, fall: 0};
    state.open = Math.max(3.6, Math.min(5.4, state.h * 0.44));
    for (let n = 0; n < Math.ceil(state.w / SPACING) + 2; n++) state.pipes.push(pipe(state, Math.max(state.w * 0.8, 12) + n * SPACING, random));
    return state;
  },
  step(state, keys, random) {
    if (state.over) return;
    const flapped = keys.some(key => key === 'action' || key === 'up');
    // The bird hovers until the first flap, so nobody loses before they are ready.
    if (!state.started) { state.travel += DT; state.y += Math.sin(state.travel * 7) * 0.03; if (!flapped) return; state.started = true; }
    if (state.fall > 0) { state.vy = Math.min(DIVE * 1.4, state.vy + GRAVITY * DT); state.y += state.vy * DT; if (state.y >= state.h - 1 - HIGH || --state.fall === 0) { state.y = Math.min(state.y, state.h - 1 - HIGH); state.over = true; } return; }
    if (flapped) state.vy = FLAP;
    state.vy = Math.min(DIVE, state.vy + GRAVITY * DT); state.y += state.vy * DT; state.travel += DT;
    for (const each of state.pipes) {
      each.x -= PACE * DT;
      if (!each.passed && each.x + WIDE < AT) { each.passed = true; state.score++; }
      if (each.x < AT + LONG - 0.25 && each.x + WIDE > AT + 0.25 && (state.y + 0.2 < each.gap || state.y + HIGH - 0.2 > each.gap + state.open)) state.fall = 60;
    }
    if (state.pipes[0]!.x < -WIDE - 1) { state.pipes.shift(); state.pipes.push(pipe(state, state.pipes[state.pipes.length - 1]!.x + SPACING, random)); }
    if (state.y < -1) { state.y = -1; state.vy = 0; }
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
    const bx = Math.round(AT * wide), by = Math.round(state.y * size), wing = state.vy < 0 || Math.floor(state.travel * 8) % 2 ? 0 : 1;
    if (size > 1 && !flat) paint(g, look, bx, by, LONG * wide, Math.round(HIGH * size), picture(BIRD[wing]!, {k: look.tone('#3a2a18'), y: look.tone('#f8d020'), w: look.tone('#ffffff'), o: look.tone('#f87820')}), '@', sky);
    else if (flat) g.write(bx, by, state.fall > 0 ? 'xx>' : '@@>', look.tone('#f8d020'));
    else { fill(g, bx, by, 3, 1, ' ', look.tone('#f8d020'), look.tone('#f8d020')); g.set(bx + 2, by, '●', look.tone('#101010'), look.tone('#ffffff')); g.set(bx + 3, by, '▶', look.tone('#f87820'), sky); }
    if (!state.started) g.write(Math.max(0, Math.floor((g.w - 14) / 2)), Math.floor(g.h * 0.7), ' Space to flap ', look.tone('#ffffff'), flat ? undefined : look.tone('#3a2a18'));
  },
  status: state => ({score: state.score, over: state.over})
};
