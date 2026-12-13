import {TAU, clamp, fract, grid, hash, kick, pixels, seconds, textPixel, tri, type Builder, type Rgb} from './cell-canvas.js';

// The idle logo that never quite hits the corner, changing colour off every wall.
const bounce: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const label = p.pw >= 44 && p.ph >= 14 ? 'RADIO' : p.pw >= 16 ? 'FM' : '*';
  const scale = p.pw >= 100 && p.ph >= 36 ? 2 : 1;
  const sw = label.length * 6 - 1, sh = p.ph >= 12 ? 9 : 5;
  const rangeX = Math.max(0, p.pw - sw * scale), rangeY = Math.max(0, p.ph - sh * scale);
  // Both axes advance one square pixel per frame, including the frames
  // on either side of a collision. Only the origin moves, never the mask.
  const fold = (d: number, range: number): number => range ? range - Math.abs(d % (2 * range) - range) : 0;
  const x = Math.floor(pulse) + 3, y = Math.floor(pulse) + 2;
  const left = fold(x, rangeX), top = fold(y, rangeY);
  const hits = (rangeX ? Math.floor(x / rangeX) : 0) + (rangeY ? Math.floor(y / rangeY) : 0);
  const color = g.paint.fan(hash(hits, 5) * 2 - 1);
  for (let dy = 0; dy < sh * scale; dy++) for (let dx = 0; dx < sw * scale; dx++) {
    const col = Math.floor(dx / scale), row = Math.floor(dy / scale);
    const radius = Math.abs(col - (sw - 1) / 2);
    const disc = row === 7 ? radius > 2.5 : (row === 6 || row === 8) && radius < sw / 2 - 3;
    if (disc || textPixel(label, col, row)) p.px(left + dx, top + dy, color);
  }
  p.flush();
  return g.finish();
};

const PHI = (1 + Math.sqrt(5)) / 2;
const FACETS: Rgb[] = [[0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI], [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0], [PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, 1], [-PHI, 0, -1]]
  .map(([x, y, z]) => { const n = Math.hypot(x!, y!, z!); return [x! / n, y! / n, z! / n] as Rgb; });
const RAMP = '.:-=+*#%@';

// A cut stone turning under one lamp, shaded the way ASCII art always was: by how much ink a letter uses.
const gem: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (hash(x, y) > 0.975) g.set(x, y, '·', g.paint.ink(0.15 + 0.35 * tri(t * 0.3 + hash(x, y + 7))));
    }
  }
  const stones = [{at: g.w / 2, size: 0.72, phase: 0}];
  if (g.w / g.h >= 5) stones.push({at: g.w * 0.17, size: 0.44, phase: 2.1}, {at: g.w * 0.83, size: 0.44, phase: 4.3});
  for (const stone of stones) {
    const a = t * 0.6 + stone.phase, b = t * 0.37 + stone.phase * 1.7;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    // World to object: undo the X tilt, then the Y spin.
    const local = (x: number, y: number, z: number): Rgb => {
      const y1 = y * cb + z * sb, z1 = z * cb - y * sb;
      return [x * ca - z1 * sa, y1, x * sa + z1 * ca];
    };
    const ray = local(0, 0, 1), lamp = local(-0.45, -0.7, -0.55);
    const size = stone.size * (1 + 0.04 * kick(t));
    const reach = Math.ceil(g.h * 1.8 * stone.size);
    for (let y = 0; y < g.h; y++) {
      for (let x = Math.max(0, Math.floor(stone.at - reach)); x < Math.min(g.w, Math.ceil(stone.at + reach)); x++) {
        const origin = local((x + 0.5 - stone.at) / g.h, (y + 0.5 - g.h / 2) / (g.h / 2), -5);
        let enter = -Infinity, exit = Infinity, face = FACETS[0]!;
        for (const n of FACETS) {
          const along = n[0] * ray[0] + n[1] * ray[1] + n[2] * ray[2];
          const distance = (size - (n[0] * origin[0] + n[1] * origin[1] + n[2] * origin[2])) / along;
          if (along < 0) { if (distance > enter) { enter = distance; face = n; } }
          else if (distance < exit) exit = distance;
        }
        if (enter >= exit) continue;
        const lit = clamp(0.12 + 0.95 * Math.max(0, face[0] * lamp[0] + face[1] * lamp[1] + face[2] * lamp[2]));
        g.set(x, y, RAMP[Math.round(lit * (RAMP.length - 1))]!, g.paint.ink(0.3 + 0.7 * lit), undefined, lit > 0.8);
      }
    }
  }
  return g.finish();
};

// Folded paper: each cell is one triangle, and the creases keep changing their minds.
const quilt: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const u = (x + 0.5 - g.w / 2) / g.h, v = (y + 0.5 - g.h / 2) / (g.h / 2);
      const fold = Math.sin(u * 2.2 + t * 0.5) + Math.cos(v * 2.6 - t * 0.4) + Math.sin((u + v) * 1.7 + t * 0.3);
      const facing = (Math.floor(fract(fold * 0.5 + t * 0.05) * 4) + ((x + y) & 1) * 2) % 4;
      const front = 0.5 + 0.5 * Math.sin(fold * 2 + t * 0.8), back = 0.5 + 0.5 * Math.cos(fold * 1.3 - t * 0.6 + Math.hypot(u, v) * 2);
      g.set(x, y, '◢◣◤◥'[facing]!, g.paint.ink(0.3 + 0.6 * front), g.paint.ink(0.04 + 0.4 * back));
    }
  }
  return g.finish();
};

const ARROWS = '→↘↓↙←↖↑↗';

// A weather chart of needles that swing to follow two drifting pressure systems.
const windMap: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const pressure = (u: number, v: number): number =>
    Math.sin(u * 1.7 + t * 0.3) * Math.cos(v * 2.1 - t * 0.25) + 0.5 * Math.sin(u * 3.1 - v * 2.3 + t * 0.4);
  for (let y = 0; y < g.h; y++) {
    for (let x = y % 2; x < g.w; x += 2) {
      const u = (x + 0.5 - g.w / 2) / g.h, v = (y + 0.5 - g.h / 2) / (g.h / 2);
      const windX = (pressure(u, v + 0.01) - pressure(u, v - 0.01)) / 0.02, windY = -(pressure(u + 0.01, v) - pressure(u - 0.01, v)) / 0.02;
      const force = clamp(Math.hypot(windX, windY) / 2.6);
      const gust = 0.5 + 0.5 * Math.sin(pressure(u, v) * 7 - t * 3);
      const level = 0.12 + 0.88 * force * (0.55 + 0.45 * gust);
      if (force < 0.12) g.set(x, y, '·', g.paint.ink(0.2));
      else g.set(x, y, ARROWS[(Math.round(Math.atan2(windY, windX) / (TAU / 8)) + 8) % 8]!, level > 0.8 ? g.paint.fan(0.7) : g.paint.ink(level), undefined, level > 0.8);
    }
  }
  return g.finish();
};

export const screensaverReceiverBuilders = {
  bounce,
  gem,
  quilt,
  'wind-map': windMap,
};
