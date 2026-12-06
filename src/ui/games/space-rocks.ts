import {braille, hash, TAU} from '../visualizers/cell-canvas.js';
import type {Game} from './types.js';

type Rock = {x: number; y: number; vx: number; vy: number; size: number; seed: number; turn: number};
type Shot = {x: number; y: number; vx: number; vy: number; life: number};
type State = {w: number; h: number; unit: number; x: number; y: number; vx: number; vy: number; heading: number; flame: number; safe: number; rocks: Rock[]; shots: Shot[]; score: number; lives: number; wave: number; over: boolean};
const TURNS = 32;
const radius = (state: State, rock: Rock): number => state.unit * [0, 1.2, 2.4, 4.4][rock.size]!;
const wrap = (value: number, limit: number): number => ((value % limit) + limit) % limit;
/** Distance across the edges of a field that wraps round. */
const apart = (state: State, ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
  return Math.hypot(Math.min(dx, state.w - dx), Math.min(dy, state.h - dy));
};
const scatter = (state: State, random: () => number): void => {
  for (let n = 0; n < Math.min(9, 3 + state.wave); n++) {
    let x = 0, y = 0;
    // New rocks start well clear of the ship.
    do { x = random() * state.w; y = random() * state.h; } while (apart(state, x, y, state.x, state.y) < state.unit * 12);
    const way = random() * TAU, pace = state.unit * (0.1 + 0.08 * random() + 0.02 * state.wave);
    state.rocks.push({x, y, vx: Math.cos(way) * pace, vy: Math.sin(way) * pace, size: 3, seed: Math.floor(random() * 1000), turn: 0});
  }
};

export const spaceRocks: Game<State> = {
  id: 'space-rocks',
  name: 'Space Rocks',
  blurb: 'Turn, thrust and shoot the drifting rocks into ever smaller pieces',
  keys: '←/→ turn · ↑ thrust · Space fire',
  tickMs: 40,
  minCols: 24,
  minRows: 8,
  create(cols, rows, random) {
    // Measured in braille dots, two across and four down per cell, which come out square.
    const w = cols * 2, h = rows * 4, state: State = {w, h, unit: Math.max(2, Math.min(w, h * 2) / 34), x: w / 2, y: h / 2, vx: 0, vy: 0, heading: TURNS * 3 / 4, flame: 0, safe: 30, rocks: [], shots: [], score: 0, lives: 3, wave: 1, over: false};
    scatter(state, random);
    return state;
  },
  step(state, keys, random, input) {
    if (state.over) return;
    const angle = (): number => state.heading / TURNS * TAU;
    // The ship turns and burns for as long as the keys are held; each press of fire is one shot.
    const down = (key: 'left' | 'right' | 'up'): boolean => keys.includes(key) || input?.held.has(key) === true;
    state.heading = wrap(state.heading + (down('right') ? 1 : 0) - (down('left') ? 1 : 0), TURNS);
    if (down('up')) { state.vx += Math.cos(angle()) * state.unit * 0.045; state.vy += Math.sin(angle()) * state.unit * 0.045; state.flame = 4; }
    for (const key of keys) {
      if (key === 'action' && state.shots.length < 4) state.shots.push({x: state.x + Math.cos(angle()) * state.unit * 1.5, y: state.y + Math.sin(angle()) * state.unit * 1.5, vx: state.vx + Math.cos(angle()) * state.unit * 0.9, vy: state.vy + Math.sin(angle()) * state.unit * 0.9, life: 34});
    }
    const top = state.unit * 0.7, pace = Math.hypot(state.vx, state.vy);
    if (pace > top) { state.vx *= top / pace; state.vy *= top / pace; }
    state.vx *= 0.992; state.vy *= 0.992;
    state.x = wrap(state.x + state.vx, state.w); state.y = wrap(state.y + state.vy, state.h);
    if (state.flame > 0) state.flame--;
    if (state.safe > 0) state.safe--;
    for (const rock of state.rocks) { rock.x = wrap(rock.x + rock.vx, state.w); rock.y = wrap(rock.y + rock.vy, state.h); rock.turn += 0.02; }
    const born: Rock[] = [];
    for (const shot of state.shots) {
      shot.x = wrap(shot.x + shot.vx, state.w); shot.y = wrap(shot.y + shot.vy, state.h); shot.life--;
      const struck = state.rocks.find(rock => rock.size > 0 && apart(state, shot.x, shot.y, rock.x, rock.y) < radius(state, rock) + 1);
      if (!struck) continue;
      shot.life = 0; state.score += [0, 100, 50, 20][struck.size]!;
      // A hit rock breaks into two smaller ones flying apart; the smallest simply go.
      if (struck.size > 1) for (const side of [-1, 1]) {
        const way = Math.atan2(struck.vy, struck.vx) + side * (0.5 + random() * 0.6), speed = Math.hypot(struck.vx, struck.vy) * 1.35 + state.unit * 0.03;
        born.push({x: struck.x, y: struck.y, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, size: struck.size - 1, seed: Math.floor(random() * 1000), turn: 0});
      }
      struck.size = 0;
    }
    state.shots = state.shots.filter(shot => shot.life > 0);
    state.rocks = [...state.rocks.filter(rock => rock.size > 0), ...born];
    if (state.safe === 0 && state.rocks.some(rock => apart(state, state.x, state.y, rock.x, rock.y) < radius(state, rock) + state.unit * 0.7)) {
      if (--state.lives <= 0) { state.over = true; return; }
      Object.assign(state, {x: state.w / 2, y: state.h / 2, vx: 0, vy: 0, safe: 50});
    }
    if (state.rocks.length === 0) { state.wave++; state.score += 500; state.safe = Math.max(state.safe, 20); scatter(state, random); }
  },
  draw(state, g, look) {
    const white = look.tone('#f2f2f2'), sx = g.w * 2 / state.w, sy = g.h * 4 / state.h;
    if (look.ascii) {
      // Without braille the scene is told in letters: rocks by size, the ship by the way it points.
      for (const rock of state.rocks) g.set(Math.floor(rock.x * sx / 2), Math.floor(rock.y * sy / 4), ' .oO'[rock.size]!, white);
      for (const shot of state.shots) g.set(Math.floor(shot.x * sx / 2), Math.floor(shot.y * sy / 4), '*', white);
      if (state.safe % 4 < 2) g.set(Math.floor(state.x * sx / 2), Math.floor(state.y * sy / 4), '>v<^'[Math.round(state.heading / TURNS * 4) % 4]!, white, undefined, true);
      return;
    }
    const b = braille(g), line = (x0: number, y0: number, x1: number, y1: number, color: string): void => b.line(x0 * sx, y0 * sy, x1 * sx, y1 * sy, color);
    for (const rock of state.rocks) {
      const r = radius(state, rock), sides = 6 + rock.size * 2, point = (n: number): [number, number] => { const far = r * (0.72 + 0.4 * hash(rock.seed, n % sides)), at = n / sides * TAU + rock.turn; return [rock.x + Math.cos(at) * far, rock.y + Math.sin(at) * far]; };
      for (let n = 0; n < sides; n++) line(...point(n), ...point(n + 1), white);
    }
    for (const shot of state.shots) b.dot(shot.x * sx, shot.y * sy, white);
    if (state.safe % 4 < 2) {
      const at = state.heading / TURNS * TAU, u = state.unit, tip = (turn: number, far: number): [number, number] => [state.x + Math.cos(at + turn) * far, state.y + Math.sin(at + turn) * far];
      // The ship: a dart open at the back, with a flicker of flame when it thrusts.
      line(...tip(0, u * 1.5), ...tip(2.5, u * 1.3), white); line(...tip(0, u * 1.5), ...tip(-2.5, u * 1.3), white); line(...tip(2.7, u * 0.9), ...tip(-2.7, u * 0.9), white);
      if (state.flame > 0) { line(...tip(2.8, u * 0.8), ...tip(Math.PI, u * 1.8), look.tone('#ff9a3a')); line(...tip(-2.8, u * 0.8), ...tip(Math.PI, u * 1.8), look.tone('#ff9a3a')); }
    }
    b.flush();
  },
  status: state => ({score: state.score, over: state.over, lives: state.lives, level: state.wave})
};
