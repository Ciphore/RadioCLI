import {hash} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

type Thing = {x: number; kind: 'small' | 'tall' | 'pair' | 'cluster' | 'bird'; high: number};
type State = {w: number; h: number; size: number; y: number; vy: number; duck: number; things: Thing[]; next: number; pace: number; travel: number; started: boolean; over: boolean};
const AT = 3, DT = 0.03, GRAVITY = 39, JUMP = 15.5;
const DINO = ['....XXXX', '....X.XX', '....XXXX', 'X..XXX..', 'XXXXXXX.', '.XXXXX..', '..XXXX..', '..X..X..'];
const STRIDE = [DINO, [...DINO.slice(0, 7), '..X.....'], [...DINO.slice(0, 7), '.....X..']];
const LOW = ['........', '........', '........', '........', 'X...XXXX', 'XXXXX.XX', '.XXXXXXX', '..X..X..'];
const SMALL = ['.XX.', 'XXX.', '.XXX', '.XX.'], TALL = ['.XX.', '.XX.', 'XXX.', 'XXXX', '.XXX', '.XX.', '.XX.', '.XX.'];
const BIRD = [['..X.....', 'XXXXX...', '..XXXXXX', '...XX...'], ['........', 'XXXXX...', '..XXXXXX', '..XXX...']];

/** Each obstacle as a box: how far it reaches along the ground, and from what height to what height. */
const box = (thing: Thing): [number, number, number] => thing.kind === 'bird' ? [2, thing.high, thing.high + 0.8] : thing.kind === 'small' ? [1, 0, 1] : thing.kind === 'tall' ? [1, 0, 2] : [thing.kind === 'cluster' ? 3 : 2, 0, 1];

export const dinoRun: Game<State> = {
  id: 'dino-run',
  name: 'Dino Run',
  blurb: 'The offline dinosaur: jump the cacti, duck the birds, run for ever',
  keys: 'Space or ↑ jump · ↓ duck',
  tickMs: DT * 1000,
  minCols: 24,
  minRows: 6,
  create(cols, rows) {
    const size = Math.max(1, Math.min(Math.floor(rows / 10), Math.floor(cols / 24)));
    return {w: cols / (size * 2), h: rows / size, size, y: 0, vy: 0, duck: 0, things: [{x: Math.min(cols / (size * 2) + 1, AT + 16), kind: 'small', high: 0}], next: 14, pace: 10, travel: 0, started: false, over: false};
  },
  step(state, keys, random, input) {
    if (state.over) return;
    const jump = keys.some(key => key === 'action' || key === 'up'), down = keys.includes('down') || input?.held.has('down') === true;
    if (!state.started) { if (!jump) return; state.started = true; }
    if (jump && state.y === 0) { state.vy = JUMP; state.duck = 0; }
    // Down ducks on the ground and drops faster in the air; a terminal sends no key release, so a duck lasts a moment.
    if (down) { if (state.y > 0) state.vy = Math.min(state.vy, -12); else state.duck = 3; }
    else if (state.duck > 0) state.duck--;
    if (state.y > 0 || state.vy > 0) { state.y = Math.max(0, state.y + state.vy * DT - 0.5 * GRAVITY * DT * DT); state.vy -= GRAVITY * DT; if (state.y === 0) state.vy = 0; }
    // Narrow courts retain enough visible approach time to make the next decision.
    state.pace = Math.min(23, (state.w - AT) / 0.7, 10 + state.travel / 38);
    const distance = state.pace * DT;
    state.travel += distance;
    for (const thing of state.things) thing.x -= distance;
    state.things = state.things.filter(thing => thing.x > -4);
    // Keep separation in seconds as speed rises. All obstacles share world speed, so a bird cannot overtake a cactus.
    const last = state.things.at(-1);
    const nextX = last ? last.x + box(last)[0] + state.next : state.w + 1;
    if (nextX <= state.w + 1) {
      const pick = random(), bird = state.travel > 70 && pick > 0.7;
      const kind = bird ? 'bird' : pick < 0.28 ? 'small' : pick < 0.5 ? 'tall' : state.travel > 160 && pick < 0.63 ? 'cluster' : 'pair';
      state.things.push({x: nextX, kind, high: bird ? [0.3, 1.25, 2.7][Math.floor(random() * 3)]! : 0});
      state.next = state.pace * (1.18 + random() * 0.55);
    }
    const tall = state.duck > 0 && state.y === 0 ? 0.95 : 1.9;
    for (const thing of state.things) {
      const [wide, low, high] = box(thing);
      if (thing.x < AT + 1.5 && thing.x + wide > AT + 0.35 && state.y < high - 0.15 && state.y + tall > low + 0.15) { state.over = true; return; }
    }
  },
  draw(state, g, look) {
    const size = state.size, wide = size * 2, flat = look.ascii || !look.colour, big = size > 1 && !flat, ink = look.tone('#c8c8c8'), dim = look.tone('#6a6a6a'), ground = g.h - size;
    // The horizon line, with pebbles that slide by underneath it.
    fill(g, 0, ground, g.w, 1, look.ascii ? '_' : '▁', ink);
    for (let x = 0; x < g.w; x++) if (hash(Math.floor(x + state.travel * wide), 4) > 0.93 && size > 1) g.set(x, ground + 1, look.ascii ? '.' : hash(x, 2) > 0.5 ? '·' : '˙', dim);
    // A night sky, as in the game's dark mode: a scatter of stars above the run.
    for (let y = 0; y < ground - 4 * size; y++) for (let x = 0; x < g.w; x++) if (hash(x * 3 + 1, y * 7 + 2) > 0.985) g.set(x, y, look.ascii ? '.' : hash(x, y) > 0.7 ? '•' : '·', dim);
    for (let n = 0; n < 6 && !flat; n++) {
      const x = Math.round(((n * 37 + hash(n, 9) * 20) * size - state.travel * wide * 0.25) % (g.w + 30 * size));
      const cx = x < -12 * size ? x + g.w + 30 * size : x, cy = Math.round((1 + hash(n, 6) * 2) * size);
      if (cy + 1 < ground - 4 * size) { fill(g, cx + size, cy, 3 * size, 1, '▄', dim); fill(g, cx, cy + 1, 5 * size, 1, '▀', dim); }
    }
    const foot = (height: number, tall: number): number => ground - Math.round((height + tall) * size) + (size > 1 ? 1 : 0);
    for (const thing of state.things) {
      const x = Math.round(thing.x * wide), [across, low, high] = box(thing), y = foot(low, thing.kind === 'bird' ? 1 : high - low);
      if (thing.kind === 'bird') {
        if (big) paint(g, look, x, y, across * wide, size, picture(BIRD[Math.floor(state.travel / 2) % 2]!, {X: ink}), 'v');
        else g.write(x, y, look.ascii ? '<v' : Math.floor(state.travel / 2) % 2 ? '▚▄' : '▀▚', ink);
      } else for (let n = 0; n < across; n++) {
        if (big) paint(g, look, x + n * wide, y, wide, (high - low) * size, picture(thing.kind === 'tall' ? TALL : SMALL, {X: look.tone('#8ac878')}), '#');
        else fill(g, x + n * wide, y, wide, (high - low) * size, look.ascii ? '#' : '▓', look.tone('#8ac878'));
      }
    }
    const low = state.duck > 0 && state.y === 0, x = AT * wide, y = foot(state.y, 2);
    if (big) paint(g, look, x, y, 2 * wide, 2 * size, picture(state.over ? DINO : low ? LOW : state.y > 0 ? DINO : STRIDE[1 + Math.floor(state.travel) % 2]!, {X: state.over ? look.tone('#ff5d73') : ink}), '@');
    else if (low) g.write(x, y + 1, look.ascii ? '=@>' : '▄▄▟▙', state.over ? look.tone('#ff5d73') : ink);
    else { g.write(x + 1, y, look.ascii ? '@>' : '▟█▙', state.over ? look.tone('#ff5d73') : ink); g.write(x, y + 1, look.ascii ? '/|' : '▜█▘', state.over ? look.tone('#ff5d73') : ink); }
    if (!state.started) g.write(Math.max(0, Math.floor((g.w - 14) / 2)), Math.max(0, Math.floor(g.h / 3)), 'Space to start', ink);
  },
  status: state => ({score: Math.floor(state.travel / 2), over: state.over})
};
