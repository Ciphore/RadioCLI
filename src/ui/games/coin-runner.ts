import {hash, mulberry} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

type Walker = {x: number; y: number; way: number; alive: boolean; flat: number};
type State = {
  cols: number; rows: number; size: number; seed: number; long: number; tiles: Uint8Array; walkers: Walker[];
  x: number; y: number; vx: number; vy: number; facing: number; grounded: boolean; stride: number;
  /** Seconds left in which a jump still counts: after walking off a ledge, and after pressing a little early. */
  coyote: number; wish: number; rising: boolean;
  safe: number; camera: number; hurt: number; cleared: number;
  score: number; coins: number; lives: number; level: number; over: boolean;
};
// The world is always this many tiles tall; the ground is its bottom two rows.
const TALL = 12, FLOOR = TALL - 2;
const AIR = 0, GROUND = 1, BRICK = 2, PRIZE = 3, SPENT = 4, PIPE = 5, COIN = 6, POLE = 7;
// Motion in tiles and seconds. A held jump floats; letting go (where the terminal reports it) drops the hero early.
const DT = 0.03, RUN = 7.6, PUSH = 46, DRIFT = 26, STOP = 50, LEAP = 17.6, FLOAT = 38, CUT = 100, FALL = 72, PLUNGE = 22;

const HERO = ['..rrrrr.', '.rrrrrrr', '.kkssks.', '.ksssss.', '..rbbr..', '.rrbbrr.', '.sbbbbs.', '.kk..kk.'];
const HERO_STEP = ['..rrrrr.', '.rrrrrrr', '.kkssks.', '.ksssss.', '..rbbr..', '.rrbbrr.', '.sbbbb..', '..kk.kk.'];
const HERO_JUMP = ['..rrrrrs', '.rrrrrrs', '.kkssksr', '.ksssssr', '.rrbbrr.', 'srrbbb..', '.kbbbbk.', '.k....k.'];
const WALKER = ['..nnnn..', '.nnnnnn.', 'nwknnkwn', 'nnnnnnnn', 'nnnnnnnn', '.ssssss.', '.kk..kk.', 'kkk..kkk'];
const PRIZE_ART = ['oooooooo', 'oyyyyyyo', 'oyykkyyo', 'oyyyykyo', 'oyyykyyo', 'oyyyyyyo', 'oyykyyyo', 'oooooooo'];
const BRICK_ART = ['bbbkbbbb', 'bbbkbbbb', 'kkkkkkkk', 'bkbbbbbk', 'bkbbbbbk', 'kkkkkkkk', 'bbbkbbbb', 'bbbkbbbb'];
const COIN_ART = ['........', '...yy...', '..yooy..', '..yooy..', '..yooy..', '..yooy..', '...yy...', '........'];
// The same pictures six pixels square: tiles three rows high show these exactly.
const HERO_6 = ['.rrrr.', '.kssk.', 'rrbbrr', 'sbbbbs', '.bbbb.', '.kk.kk'], HERO_STEP_6 = ['.rrrr.', '.kssk.', 'rrbbrr', 'sbbbbs', '.bbbb.', 'kk..kk'], HERO_JUMP_6 = ['.rrrrs', '.ksskr', 'rrbbr.', 'sbbbb.', '.bbbb.', 'k....k'];
const WALKER_6 = ['.nnnn.', 'nnnnnn', 'nwkkwn', 'nnnnnn', '.ssss.', 'kk..kk'];
const PRIZE_6 = ['oykkyo', 'oyyyko', 'oyykyo', 'oyyyyo', 'oyykyo', 'oooooo'], BRICK_6 = ['bbkbbb', 'bbkbbb', 'kkkkkk', 'bbbbkb', 'bbbbkb', 'kkkkkk'];

const tileAt = (state: State, x: number, y: number): number => x < 0 || x >= state.long ? GROUND : y < 0 || y >= TALL ? AIR : state.tiles[y * state.long + x]!;
const solid = (tile: number): boolean => tile >= GROUND && tile <= PIPE;
const blocked = (state: State, x: number, y: number): boolean => solid(tileAt(state, Math.floor(x), Math.floor(y)));

/** A level is a run of set pieces (pits, pipes, steps, rows of blocks), each followed by flat ground to land on. */
const build = (state: State): void => {
  const random = mulberry(state.seed + state.level * 977), long = 110 + Math.min(4, state.level) * 25, tiles = new Uint8Array(long * TALL);
  const put = (x: number, y: number, tile: number): void => { if (x >= 0 && x < long && y >= 0 && y < TALL) tiles[y * long + x] = tile; };
  for (let x = 0; x < long; x++) { put(x, FLOOR, GROUND); put(x, FLOOR + 1, GROUND); }
  state.walkers = [];
  let x = 12;
  while (x < long - 22) {
    const pick = random(), hard = Math.min(1, 0.4 + state.level * 0.15);
    if (pick < 0.2) {
      const gap = 2 + Math.floor(random() * (1 + 2 * hard));
      for (let n = 0; n < gap; n++) { put(x + n, FLOOR, AIR); put(x + n, FLOOR + 1, AIR); }
      for (let n = 0; n < gap; n++) if (random() < 0.5) put(x + n, FLOOR - 3, COIN);
      x += gap;
    } else if (pick < 0.4) {
      const high = 2 + Math.floor(random() * 2);
      for (let n = 0; n < high; n++) { put(x, FLOOR - 1 - n, PIPE); put(x + 1, FLOOR - 1 - n, PIPE); }
      x += 2;
    } else if (pick < 0.55) {
      const steps = 2 + Math.floor(random() * 3);
      for (let n = 0; n < steps; n++) for (let up = 0; up <= n; up++) put(x + n, FLOOR - 1 - up, BRICK);
      x += steps;
      if (random() < hard) { for (let n = 0; n < 2; n++) { put(x + n, FLOOR, AIR); put(x + n, FLOOR + 1, AIR); } x += 2; }
    } else if (pick < 0.85) {
      const wide = 3 + Math.floor(random() * 4);
      for (let n = 0; n < wide; n++) put(x + n, FLOOR - 4, random() < 0.4 ? PRIZE : BRICK);
      if (random() < 0.4) for (let n = 1; n < wide - 1; n++) put(x + n, FLOOR - 7, random() < 0.5 ? PRIZE : BRICK);
      if (random() < 0.5 + hard / 2) state.walkers.push({x: x + wide - 1, y: FLOOR - 1, way: -1, alive: true, flat: 0});
      x += wide;
    } else {
      const wide = 4 + Math.floor(random() * 3);
      for (let n = 0; n < wide; n++) put(x + n, FLOOR - 2 - Math.round(Math.sin((n + 0.5) / wide * Math.PI) * 2), COIN);
      if (random() < hard) state.walkers.push({x: x + wide, y: FLOOR - 1, way: -1, alive: true, flat: 0});
      x += wide;
    }
    x += 3 + Math.floor(random() * 4);
  }
  // The way out: a flight of steps up to the flagpole.
  for (let n = 0; n < 4; n++) for (let up = 0; up <= n; up++) put(long - 16 + n, FLOOR - 1 - up, BRICK);
  for (let up = 1; up <= 7; up++) put(long - 8, FLOOR - up, POLE);
  Object.assign(state, {long, tiles, x: 3, y: FLOOR - 1, vx: 0, vy: 0, facing: 1, grounded: true, coyote: 0, wish: 0, rising: false, safe: 3, camera: 0, hurt: 0, cleared: 0});
};
const view = (state: State): number => state.cols / (state.size * 2);
const lose = (state: State): void => {
  if (--state.lives <= 0) { state.over = true; return; }
  // The view goes back with the hero, or its left edge would push him into whatever stands there.
  Object.assign(state, {x: state.safe, y: FLOOR - 1, vx: 0, vy: 0, grounded: true, coyote: 0, wish: 0, rising: false, hurt: 40, camera: Math.max(0, Math.min(state.camera, state.safe - view(state) * 0.4))});
};

export const coinRunner: Game<State> = {
  id: 'coin-runner',
  name: 'Coin Runner',
  blurb: 'Run and jump across a side-scrolling land of bricks, pipes and pits',
  keys: '←/→ run · ↑/Space jump (hold to go higher)',
  tickMs: 30,
  minCols: 24,
  minRows: 8,
  create(cols, rows, random) {
    // Eight tiles of height on screen, so the hero and everything he meets are drawn as large as the terminal allows.
    const state = {cols, rows, size: Math.max(1, Math.min(Math.floor(rows / 8), Math.floor(cols / 20))), seed: Math.floor(random() * 100000), score: 0, coins: 0, lives: 3, level: 1, over: false, stride: 0} as State;
    build(state);
    return state;
  },
  step(state, keys, _random, input) {
    if (state.over) return;
    if (state.cleared > 0) { if (--state.cleared === 0) { state.level++; state.score += 1000; build(state); } return; }
    if (state.hurt > 0) state.hurt--;
    const down = (key: 'left' | 'right' | 'up' | 'action'): boolean => keys.includes(key) || input?.held.has(key) === true;
    // The hero runs only while a direction is held, and stops when it is let go.
    // The most recent direction wins when switching feet in one tick.
    const direction = keys[Math.max(keys.lastIndexOf('left'), keys.lastIndexOf('right'))];
    const run = direction ? (direction === 'right' ? 1 : -1)
      : down('left') && down('right') ? state.facing : down('right') ? 1 : down('left') ? -1 : 0;
    const jumping = down('up') || down('action');
    if (run) state.facing = run;
    if (keys.includes('up') || keys.includes('action')) state.wish = 0.18;
    const pull = run ? (state.grounded ? PUSH : DRIFT) : state.grounded ? STOP : input?.exact ? DRIFT * 0.3 : 0, target = run * RUN;
    state.vx += Math.max(-pull * DT, Math.min(pull * DT, target - state.vx));
    if (Math.abs(state.vx) > 0.5) state.stride += Math.abs(state.vx) * DT;
    // A jump asked for just before landing, or just after stepping off an edge, still happens.
    if (state.wish > 0 && (state.grounded || state.coyote > 0)) { state.vy = -LEAP; state.grounded = false; state.coyote = 0; state.wish = 0; state.rising = true; }
    state.wish = Math.max(0, state.wish - DT); state.coyote = Math.max(0, state.coyote - DT);
    // Where the terminal says when a key comes up, letting go of jump cuts it short; elsewhere every jump is a full one.
    if (state.rising && (state.vy >= 0 || ((input?.exactJump ?? input?.exact) && !jumping))) state.rising = false;
    // The hero is a box a little narrower than a tile; move it along each axis in turn and stop it at anything solid.
    const half = 0.38;
    let x = state.x + state.vx * DT;
    if (state.vx > 0 && (blocked(state, x + half, state.y + 0.1) || blocked(state, x + half, state.y + 0.9))) { x = Math.floor(x + half) - half - 0.001; state.vx = 0; }
    if (state.vx < 0 && (blocked(state, x - half, state.y + 0.1) || blocked(state, x - half, state.y + 0.9))) { x = Math.floor(x - half) + 1 + half + 0.001; state.vx = 0; }
    state.x = Math.max(state.camera + half, x);
    state.vy = Math.min(PLUNGE, state.vy + (state.vy < 0 ? (state.rising ? FLOAT : CUT) : FALL) * DT);
    let y = state.y + state.vy * DT;
    const stood = state.grounded;
    state.grounded = false;
    if (state.vy >= 0 && (blocked(state, state.x - half, y + 1) || blocked(state, state.x + half, y + 1))) { y = Math.floor(y + 1) - 1; state.vy = 0; state.grounded = true; }
    else if (state.vy < 0 && (blocked(state, state.x - half, y) || blocked(state, state.x + half, y))) {
      // Heading a prize block from below knocks a coin out of it.
      const row = Math.floor(y), column = Math.floor(state.x);
      for (const tx of [column, Math.floor(state.x - half), Math.floor(state.x + half)]) if (tileAt(state, tx, row) === PRIZE) { state.tiles[row * state.long + tx] = SPENT; state.coins++; state.score += 100; break; }
      y = Math.floor(y) + 1; state.vy = 0; state.rising = false;
    }
    if (stood && !state.grounded && state.vy >= 0) state.coyote = 0.12;
    state.y = y;
    for (const [tx, ty] of [[Math.floor(state.x - half), Math.floor(state.y + 0.2)], [Math.floor(state.x + half), Math.floor(state.y + 0.2)], [Math.floor(state.x - half), Math.floor(state.y + 0.8)], [Math.floor(state.x + half), Math.floor(state.y + 0.8)]] as const) {
      const tile = tileAt(state, tx, ty);
      if (tile === COIN) { state.tiles[ty * state.long + tx] = AIR; state.coins++; state.score += 100; }
      else if (tile === POLE && state.cleared === 0) { state.cleared = 45; state.vx = 0; state.score += Math.max(0, FLOOR - Math.floor(state.y)) * 100; }
    }
    if (state.grounded && tileAt(state, Math.floor(state.x), FLOOR) === GROUND && Math.floor(state.y) === FLOOR - 1 && state.x > state.safe + 8) state.safe = Math.floor(state.x) + 0.5;
    if (state.y > TALL + 1) { lose(state); return; }
    for (const walker of state.walkers) {
      if (!walker.alive) { if (walker.flat > 0) walker.flat--; continue; }
      if (Math.abs(walker.x - state.x) > 40) continue;
      const ahead = walker.x + walker.way * 2.2 * DT, edge = ahead + walker.way * 0.5;
      // Walkers turn round at a wall and at the lip of a pit.
      if (blocked(state, edge, walker.y + 0.5) || !blocked(state, edge, walker.y + 1.5)) walker.way = -walker.way; else walker.x = ahead;
      if (Math.abs(walker.x - state.x) < 0.8 && Math.abs(walker.y - state.y) < 0.9 && state.hurt === 0) {
        // Coming down on a walker flattens it and bounces the hero, higher if jump is held.
        if (state.vy > 0 && state.y < walker.y - 0.2) { walker.alive = false; walker.flat = 18; state.vy = -LEAP * (jumping ? 0.95 : 0.6); state.rising = jumping; state.score += 200; }
        else { lose(state); return; }
      }
    }
    state.camera = Math.max(state.camera, Math.min(state.long - view(state), state.x - view(state) * 0.4));
  },
  draw(state, g, look) {
    const size = state.size, wide = size * 2, flat = look.ascii || !look.colour, big = size > 1 && !flat;
    // The camera moves by whole columns, not whole tiles, so the land scrolls smoothly at any size.
    const shift = Math.round(Math.max(0, state.camera) * wide), sky = look.tone('#5c94fc');
    // Only one row of ground shows unless there is height to spare, which leaves the room for the level above it.
    const base = g.h - (FLOOR + (g.h >= 10 * size ? 2 : 1)) * size, six = size === 3;
    const white = look.tone('#ffffff'), brickMain = look.tone('#c84c0c'), brickMortar = look.tone('#2a1408');
    const spentMain = look.tone('#8a6a4a'), spentMortar = look.tone('#4a3a2a'), grassTop = look.tone('#38b030');
    const deepDirt = look.tone('#a03c08'), prizeFill = look.tone('#fca044'), prizeEdge = look.tone('#c87818'), prizeDark = look.tone('#3a2408');
    const pipeLight = look.tone('#58d850'), pipeDark = look.tone('#289020'), pipeCap = look.tone('#b8f8a8');
    const coinLight = look.tone('#fce0a8'), coinBright = look.tone('#fce044'), poleLight = look.tone('#f8f8f8');
    const walkerMain = look.tone('#a0522d'), walkerFlat = look.tone('#8a3a10'), walkerDark = look.tone('#1a1008'), walkerShoe = look.tone('#f0d0a0');
    const brickPic = big ? picture(six ? BRICK_6 : BRICK_ART, {b: brickMain, k: brickMortar}) : undefined;
    const spentPic = big ? picture(six ? BRICK_6 : BRICK_ART, {b: spentMain, k: spentMortar}) : undefined;
    const prizePic = big ? picture(six ? PRIZE_6 : PRIZE_ART, {o: prizeEdge, y: prizeFill, k: prizeDark}) : undefined;
    const coinPic = big ? picture(COIN_ART, {y: coinLight, o: prizeFill}) : undefined;
    const walkerPic = big ? picture(six ? WALKER_6 : WALKER, {n: walkerMain, w: white, k: walkerDark, s: walkerShoe}) : undefined;
    if (!flat) fill(g, 0, 0, g.w, g.h, ' ', sky, sky);
    // Clouds and hills drift by more slowly than the ground.
    if (!flat) for (let n = 0; n < 40; n++) {
      const cx = Math.round(n * 23 * size + hash(n, state.seed) * 12 * size - shift * 0.4), cy = base + Math.round((1 + hash(n, 5) * 3) * size);
      if (cx > -12 * size && cx < g.w) { fill(g, cx + size, cy, 4 * size, size, ' ', white, white); fill(g, cx, cy + size, 6 * size, Math.max(1, Math.floor(size / 2)), ' ', white, white); }
    }
    const first = Math.floor(shift / wide);
    const last = first + Math.ceil(g.w / wide);
    for (let tx = first; tx <= last; tx++) for (let ty = 0; ty < TALL; ty++) {
      const tile = tileAt(state, tx, ty), px = tx * wide - shift, py = base + ty * size;
      if (tile === AIR || py + size <= 0) continue;
      if (tile === GROUND) {
        if (flat) fill(g, px, py, wide, size, '#', brickMain);
        else if (ty === FLOOR) { fill(g, px, py, wide, size, ' ', brickMain, brickMain); fill(g, px, py, wide, 1, '▀', grassTop, brickMain); }
        else fill(g, px, py, wide, size, ' ', deepDirt, deepDirt);
      } else if (tile === BRICK || tile === SPENT) {
        if (big) paint(g, look, px, py, wide, size, tile === BRICK ? brickPic! : spentPic!, '=');
        else if (flat) fill(g, px, py, wide, size, tile === BRICK ? '=' : '-', brickMain);
        else fill(g, px, py, wide, size, '▄', brickMortar, tile === BRICK ? brickMain : spentMain);
      } else if (tile === PRIZE) {
        if (big) paint(g, look, px, py, wide, size, prizePic!, '?');
        else fill(g, px, py, wide, size, '?', flat ? prizeFill : prizeDark, flat ? undefined : prizeFill, true);
      } else if (tile === PIPE) {
        const cap = tileAt(state, tx, ty - 1) !== PIPE, leftHalf = tileAt(state, tx - 1, ty) !== PIPE;
        if (flat) fill(g, px, py, wide, size, cap ? '=' : leftHalf ? '|:' : ':|', grassTop);
        else {
          const body = leftHalf ? pipeLight : pipeDark;
          fill(g, px, py, wide, size, ' ', grassTop, body);
          if (cap) fill(g, px, py, wide, 1, '▀', pipeCap, body);
        }
      } else if (tile === COIN) {
        if (big) paint(g, look, px, py, wide, size, coinPic!, 'o', sky);
        else g.set(px + (wide > 1 ? 1 : 0), py, look.ascii ? 'o' : '●', flat ? prizeFill : coinBright, flat ? undefined : sky, true);
      } else if (tile === POLE) {
        const tip = tileAt(state, tx, ty - 1) !== POLE;
        fill(g, px + size - 1, py, 1, size, look.ascii ? '|' : '┃', flat ? pipeCap : poleLight, flat ? undefined : sky, true);
        if (tip) fill(g, px + size, py, wide, Math.max(1, size - (size > 1 ? 1 : 0)), look.ascii ? '>' : ' ', grassTop, flat ? undefined : grassTop);
      }
    }
    for (const walker of state.walkers) {
      const px = Math.round((walker.x - 0.5) * wide) - shift, py = base + Math.round(walker.y * size);
      if (px < -wide || px >= g.w || (!walker.alive && walker.flat === 0)) continue;
      if (!walker.alive) fill(g, px, py + size - 1, wide, 1, look.ascii ? '_' : '▄', walkerMain, flat ? undefined : sky);
      else if (big) paint(g, look, px, py, wide, size, walkerPic!, 'M', sky);
      else g.write(px, py, look.ascii ? 'mm' : '▟▙', walkerFlat, flat ? undefined : sky);
    }
    if (state.hurt % 6 < 3) {
      const px = Math.round((state.x - 0.5) * wide) - shift, py = base + Math.round(state.y * size), pose = !state.grounded ? 2 : Math.floor(state.stride * 1.6) % 2, art = (six ? [HERO_6, HERO_STEP_6, HERO_JUMP_6] : [HERO, HERO_STEP, HERO_JUMP])[pose]!;
      const heroRed = look.tone('#e82010'), heroBlue = look.tone('#2038ec');
      if (big) paint(g, look, px, py, wide, size, picture(state.facing > 0 ? art : art.map(row => [...row].reverse().join('')), {r: heroRed, s: look.tone('#fcc898'), b: heroBlue, k: look.tone('#5a3008')}), '@', sky);
      else if (flat) g.write(px, py, state.facing > 0 ? '@>' : '<@', look.tone('#ff4030'));
      else { g.set(px, py, '▀', heroRed, heroBlue, true); g.set(px + 1, py, '▀', heroRed, heroBlue, true); }
    }
    if (state.cleared > 0) g.write(Math.max(0, Math.floor((g.w - 14) / 2)), Math.max(0, Math.floor(g.h / 3)), ' LEVEL CLEAR! ', white, flat ? undefined : look.tone('#2038ec'));
  },
  status: state => ({score: state.score, over: state.over, lives: state.lives, level: state.level, note: `coins ${state.coins}`})
};
