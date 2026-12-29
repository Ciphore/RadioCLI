import {panelBackground} from '../theme.js';
import {TAU, braille, clamp, fract, grid, hash, kick, mix, pixels, seconds, tri, type Builder} from './cell-canvas.js';

// Star figures in a unit box: [x, y] points, then the pairs to join.
const FIGURES: {name: string; stars: [number, number][]; links: [number, number][]}[] = [
  {name: 'ORION', stars: [[0.2, 0], [0.8, 0.08], [0.38, 0.45], [0.5, 0.5], [0.62, 0.55], [0.15, 1], [0.85, 0.95]], links: [[0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [0, 1]]},
  {name: 'URSA MAJOR', stars: [[0, 0.3], [0.2, 0.2], [0.38, 0.3], [0.55, 0.45], [0.6, 0.85], [0.92, 0.9], [1, 0.5]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]]},
  {name: 'CASSIOPEIA', stars: [[0, 0.2], [0.25, 0.8], [0.5, 0.35], [0.75, 0.9], [1, 0.1]], links: [[0, 1], [1, 2], [2, 3], [3, 4]]},
  {name: 'CYGNUS', stars: [[0.5, 0], [0.5, 0.4], [0.5, 1], [0, 0.3], [1, 0.5], [0.25, 0.35], [0.75, 0.45]], links: [[0, 1], [1, 2], [3, 5], [5, 1], [1, 6], [6, 4]]},
  {name: 'LYRA', stars: [[0.5, 0], [0.3, 0.4], [0.7, 0.35], [0.4, 1], [0.8, 0.95]], links: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]]},
  {name: 'SCORPIUS', stars: [[0, 0], [0.1, 0.2], [0.05, 0.4], [0.3, 0.3], [0.5, 0.5], [0.65, 0.8], [0.85, 1], [1, 0.8], [0.95, 0.6]], links: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]]}
];

// A turning night sky: real figures drift past, and each in turn is traced star to star and named.
export const constellation: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const sparkle = hash(x * 1.7, y * 3.1);
    if (sparkle > 0.93) g.set(x, y, sparkle > 0.985 ? '∙' : '·', g.paint.ink(0.2 + 0.4 * tri(t * (0.1 + sparkle) + sparkle * 9)));
  }
  const size = Math.max(4, b.dh * 0.72), pitch = size * 1.9;
  const sky = FIGURES.length * pitch, drift = t * 2.2;
  // Whichever figure is nearest the middle of the panel is the one being traced.
  const middle = (index: number): number => ((index * pitch - drift) % sky + sky) % sky - size / 2 - b.dw / 2 + size * 0.6;
  const chosen = FIGURES.map((_, index) => index).sort((p, q) => Math.abs(middle(p)) - Math.abs(middle(q)))[0]!;
  const traced = clamp(1.15 - Math.abs(middle(chosen)) / (pitch * 0.5));
  const points: [number, number, boolean, number][] = [];
  FIGURES.forEach((figure, index) => {
    const left = ((index * pitch - drift) % sky + sky) % sky - size;
    if (left > b.dw) return;
    const top = (b.dh - size) / 2 + Math.sin(index * 2.4) * b.dh * 0.1;
    const at = (star: number): [number, number] => [left + figure.stars[star]![0] * size * 1.15, top + figure.stars[star]![1] * size];
    const active = index === chosen;
    figure.links.forEach(([from, to], link) => {
      const [x0, y0] = at(from), [x1, y1] = at(to);
      // The chosen figure is drawn in link by link; the rest stay as faint guides.
      const done = active ? clamp(traced * figure.links.length - link) : 1;
      if (done > 0) b.line(x0, y0, x0 + (x1 - x0) * done, y0 + (y1 - y0) * done, active ? g.paint.ink(0.9) : g.paint.ink(0.4));
    });
    figure.stars.forEach((_, star) => points.push([...at(star), active, star]));
    if (active && g.h >= 6) {
      const label = figure.name.slice(0, Math.round(traced * 1.3 * figure.name.length));
      g.write(Math.round((left + size * 0.55) / 2 - label.length / 2), g.h - 1, label, g.paint.fan(0.8));
    }
  });
  b.flush();
  for (const [x, y, active, star] of points) {
    const glow = tri(t * 0.7 + star * 0.37);
    g.set(Math.floor(x / 2), Math.floor(y / 4), active ? (glow > 0.6 ? '✦' : '★') : '•', active ? mix(g.paint.accent, '#ffffff', 0.35 + 0.5 * glow) : g.paint.ink(0.8), undefined, active);
  }
  return g.finish();
};

// The hypercube: an inner cube and an outer cube trading places through the fourth dimension.
export const tesseract: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  const a = t * 0.55, c = t * 0.31, tilt = 0.5;
  const scale = Math.min(b.dh * 0.27, b.dw * 0.27);
  const corners = Array.from({length: 16}, (_, i) => {
    let x = i & 1 ? 1 : -1, y = i & 2 ? 1 : -1, z = i & 4 ? 1 : -1, w = i & 8 ? 1 : -1;
    // One turn through the fourth dimension, then ordinary turns so the solid is seen at an angle.
    [x, w] = [x * Math.cos(a) - w * Math.sin(a), x * Math.sin(a) + w * Math.cos(a)];
    [x, z] = [x * Math.cos(c) - z * Math.sin(c), x * Math.sin(c) + z * Math.cos(c)];
    [y, z] = [y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
    const near = 1 / (2.6 - w), lens = 3.4 / (3.4 - z * near);
    return {x: b.dw / 2 - 0.5 + x * near * lens * scale * 1.5, y: b.dh / 2 - 0.5 + y * near * lens * scale * 1.5, w};
  });
  const edges: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) for (let bit = 0; bit < 4; bit++) if (!(i & (1 << bit))) edges.push([i, i | (1 << bit), (corners[i]!.w + corners[i | (1 << bit)]!.w) / 2]);
  // Far-in-w edges first, so the cube that is currently outside is drawn over the one inside.
  for (const [from, to, w] of edges.sort((p, q) => p[2] - q[2])) {
    b.line(corners[from]!.x, corners[from]!.y, corners[to]!.x, corners[to]!.y, mix(panelBackground, g.paint.fan(w * 0.9), 0.5 + 0.5 * (w * 0.5 + 0.5)));
  }
  b.flush();
  return g.finish();
};

// Flying into the stars: every one a streak from where it was to where it is, longer and brighter as it passes.
export const starfield: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  const count = Math.round(clamp(g.w * g.h / 5, 30, 420));
  const speed = 0.22 + 0.05 * kick(t);
  const heads: [number, number, number, number][] = [];
  for (let star = 0; star < count; star++) {
    const depth = 1 - fract(hash(star, 1) + t * (0.16 + 0.1 * hash(star, 2)));
    const angle = hash(star, 3) * TAU, spread = 0.06 + Math.sqrt(hash(star, 4)) * 1.1;
    const at = (z: number): [number, number] => [b.dw / 2 + Math.cos(angle) * spread / z * b.dw * 0.24, b.dh / 2 + Math.sin(angle) * spread / z * b.dh * 0.42];
    const z = 0.06 + depth * 0.94;
    const [x, y] = at(z), [px, py] = at(z * (1 + speed));
    if (x < -4 || y < -4 || x > b.dw + 4 || y > b.dh + 4) continue;
    const near = 1 - depth;
    b.line(px, py, x, y, mix(panelBackground, g.paint.fan(hash(star, 5) * 2 - 1), 0.45 + 0.55 * near));
    if (near > 0.72) heads.push([x, y, near, star]);
  }
  b.flush();
  for (const [x, y, near, star] of heads) g.set(Math.floor(x / 2), Math.floor(y / 4), near > 0.9 ? '✦' : '•', mix(g.paint.fan(hash(star, 5) * 2 - 1), '#ffffff', 0.6), undefined, true);
  return g.finish();
};

// Rain on a pond, seen from above: every drop throws a ring, the rings cross, and the light catches their slopes.
export const rippleTank: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const shades = Array.from({length: 40}, (_, i) => g.paint.ink(0.87 * (i / 39) ** 1.5));
  const drops = Array.from({length: 14}, (_, k) => {
    const born = Math.floor(t / 0.32) - k;
    const age = t - born * 0.32;
    const front = age * 9;
    const power = (0.6 + 0.4 * hash(born, 3)) * Math.exp(-age * 0.3);
    return {x: hash(born, 1) * p.pw, y: hash(born, 2) * p.ph, age, front, inner: Math.max(0, front - 16), power};
  });
  const fw = p.pw + 2, fh = p.ph + 2;
  const field = new Float64Array(fw * fh);
  for (let fy = 0; fy < fh; fy++) {
    const y = fy - 1;
    const rowOff = fy * fw;
    for (let fx = 0; fx < fw; fx++) {
      field[rowOff + fx] = 0.12 * Math.sin((fx - 1) * 0.11 + y * 0.07 + t * 0.9);
    }
  }
  for (const drop of drops) {
    if (drop.front <= 0) continue;
    const y0 = Math.max(-1, Math.floor(drop.y - drop.front)), y1 = Math.min(p.ph, Math.ceil(drop.y + drop.front));
    const x0 = Math.max(-1, Math.floor(drop.x - drop.front)), x1 = Math.min(p.pw, Math.ceil(drop.x + drop.front));
    const front2 = drop.front * drop.front, inner2 = drop.inner * drop.inner;
    for (let y = y0; y <= y1; y++) {
      const dy = y - drop.y, dy2 = dy * dy;
      const rowOff = (y + 1) * fw;
      for (let x = x0; x <= x1; x++) {
        const dx = x - drop.x, r2 = dx * dx + dy2;
        if (r2 >= front2 || (drop.inner > 0 && r2 <= inner2)) continue;
        const r = Math.sqrt(r2), behind = drop.front - r;
        if (behind > 0 && behind < 16) {
          field[rowOff + x + 1]! += drop.power * Math.sin(behind * 1.15) * Math.exp(-behind * 0.2) / Math.sqrt(1 + r / 10);
        }
      }
    }
  }
  for (let y = 0; y < p.ph; y++) {
    const row = (y + 1) * fw;
    for (let x = 0; x < p.pw; x++) {
      const i = row + x + 1;
      const slope = (field[i + 1]! - field[i - 1]!) * 0.9 + (field[i + fw]! - field[i - fw]!) * 0.7;
      p.px(x, y, shades[Math.round(clamp(0.34 + slope * 1.15) * 39)]!);
    }
  }
  for (const drop of drops) if (drop.age < 0.16) p.px(Math.floor(drop.x), Math.floor(drop.y), g.paint.accent);
  p.flush();
  return g.finish();
};
