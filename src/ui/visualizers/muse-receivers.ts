import {panelBackground} from '../theme.js';
import {TAU, clamp, fract, grid, hash, mix, noise, pixels, seconds, smooth, stroke, tri, type Builder, type Pixels} from './cell-canvas.js';
import {season} from './festive-receivers.js';

const disc = (p: Pixels, cx: number, cy: number, rx: number, ry: number, color: (dx: number, dy: number, x: number, y: number) => string | undefined): void => {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy > 1) continue;
    const tone = color(dx, dy, x, y);
    if (tone) p.px(x, y, tone);
  }
};
const wash = (p: Pixels, color: (y: number) => string): void => { for (let y = 0; y < p.ph; y++) { const tone = color(y); for (let x = 0; x < p.pw; x++) p.px(x, y, tone); } };
const under = (p: Pixels, x: number, y: number, fallback: string): string => p.at(Math.round(x), Math.round(y)) ?? fallback;

// Moon jellies rising through dark water: each bell squeezes, coasts, and trails its threads behind it.
const moonJellies: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const deep = (y: number): string => mix('#02060f', mix(panelBackground, g.paint.fan(-0.6), 0.35), 1 - y / p.ph);
  wash(p, deep);
  for (let mote = 0; mote < p.pw * p.ph / 60; mote++) p.px(Math.floor(hash(mote, 1) * p.pw), Math.floor(fract(hash(mote, 2) + t * 0.01) * p.ph), mix(deep(0), '#ffffff', 0.12));
  for (let jelly = 0; jelly < Math.max(3, Math.round(p.pw / 13)); jelly++) {
    const r = Math.max(2, p.ph * (0.09 + 0.1 * hash(jelly, 3))), beat = t * (0.7 + 0.4 * hash(jelly, 4)) + hash(jelly, 5) * 9, squeeze = Math.max(0, Math.sin(beat * TAU / 2.5)) ** 2;
    // Each squeeze buys a little height; between them it sinks back a touch.
    const lap = p.ph + r * 8, y = p.ph + r * 3 - ((t * (1.3 + hash(jelly, 6)) + hash(jelly, 7) * lap + squeeze * 2) % lap), x = (hash(jelly, 8) * p.pw + Math.sin(t * 0.3 + jelly) * 3);
    const tone = g.paint.fan(hash(jelly, 9) * 2 - 1), rx = r * (1.25 - 0.3 * squeeze), ry = r * (0.8 + 0.25 * squeeze);
    for (let thread = -2; thread <= 2; thread++) for (let s = 0; s < r * 3.2; s++) {
      const tx = x + thread * rx * 0.36 + Math.sin(s * 0.5 - beat * 2 + thread) * (0.6 + s * 0.08), ty = y + s;
      p.px(Math.round(tx), Math.round(ty), mix(under(p, tx, ty, deep(ty)), tone, 0.5 * (1 - s / (r * 3.2))));
    }
    disc(p, x, y, rx, ry, (dx, dy, px, py) => dy > 0.15 ? undefined : mix(under(p, px, py, deep(py)), mix(tone, '#ffffff', 0.45), Math.hypot(dx, dy) > 0.8 ? 0.85 : 0.3 + 0.3 * (1 + dy)));
    for (const organ of [-1, 1]) p.px(Math.round(x + organ * rx * 0.3), Math.round(y - ry * 0.4), mix(tone, '#ffffff', 0.7));
  }
  p.flush();
  return g.finish();
};

// Sky lanterns let go over water: warm paper lights climbing at their own pace, and their doubles trembling below.
const paperLanterns: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = season(theme);
  const shore = Math.round(p.ph * 0.82), sky = (y: number): string => c(mix('#050818', '#1c1a44', y / shore));
  wash(p, y => y < shore ? sky(y) : c('#04060f'));
  for (let star = 0; star < p.pw * shore / 80; star++) p.px(Math.floor(hash(star, 1) * p.pw), Math.floor(hash(star, 2) * shore * 0.7), mix(sky(0), '#ffffff', 0.25 + 0.5 * tri(t * 0.2 + hash(star, 3))));
  const lanterns = Array.from({length: Math.max(5, Math.round(p.pw / 6))}, (_, i) => ({i, near: hash(i, 4)})).sort((a, c2) => a.near - c2.near);
  for (const {i, near} of lanterns) {
    const size = 1 + near * Math.max(1.2, p.ph * 0.08), lap = shore + size * 6;
    const y = shore + size * 2 - ((t * (0.8 + near * 1.6) + hash(i, 5) * lap) % lap), x = hash(i, 6) * p.pw + Math.sin(t * 0.4 + i) * (1 + near * 2) + t * 0.3 * near;
    const lit = 0.75 + 0.25 * noise(t * 4, i), paper = c(mix('#ff8a2a', '#ffd070', near));
    disc(p, ((x % p.pw) + p.pw) % p.pw, y, size * 2.6, size * 2.4, (dx, dy, px, py) => py < shore ? mix(under(p, px, py, sky(py)), paper, 0.28 * lit * (1 - Math.hypot(dx, dy)) ** 2) : undefined);
    for (let dy = 0; dy < size * 2; dy++) for (let dx = -Math.round(size * 0.7); dx <= size * 0.7; dx++) {
      const px = Math.round(((x % p.pw) + p.pw) % p.pw) + dx, py = Math.round(y - size + dy);
      if (py < shore) p.px(px, py, mix(c('#3a1a08'), mix(paper, '#ffffff', dy > size ? 0.5 : 0.1), lit * (0.5 + 0.5 * near)));
    }
  }
  for (let y = shore; y < p.ph; y++) for (let x = 0; x < p.pw; x++) { const source = p.at(x + Math.round(Math.sin(y * 2.4 + t * 2 + x * 0.3) * 1.2), shore - 1 - (y - shore) * 4); p.px(x, y, mix(c('#04060f'), source ?? c('#04060f'), 0.45)); }
  p.flush();
  return g.finish();
};

// A sheet of bubble wrap, and somebody who cannot leave it alone: pop, pop, pop, until there is nothing left and a fresh sheet arrives.
const bubbleWrap: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const epoch = Math.floor(t / 26), local = t - epoch * 26, slide = local > 24 ? Math.round(smooth((local - 24) / 2) * g.w) : 0;
  for (let y = 0; y < g.h; y++) for (let x = y % 2; x < g.w; x += 2) {
    const fresh = x < slide, due = hash(x * 31 + y, epoch + 1) * 22;
    // A finger works across the sheet in patches rather than rows.
    const order = due * 0.5 + (noise(x * 0.12, y * 0.3, epoch) * 22) * 0.5, since = local - order;
    if (fresh || since < 0) g.set(x, y, '◯', g.paint.ink(0.75));
    else if (since < 0.16) g.set(x, y, '✳', '#ffffff', undefined, true);
    else g.set(x, y, '·', g.paint.ink(0.22));
  }
  if (g.w > 24 && g.h > 2) { let popped = 0, total = 0; for (let y = 0; y < g.h; y++) for (let x = y % 2; x < g.w; x += 2) { total++; if (local > hash(x * 31 + y, epoch + 1) * 11 + noise(x * 0.12, y * 0.3, epoch) * 11) popped++; } g.write(g.w - 12, g.h - 1, ` ${String(popped).padStart(3)} / ${total} `, panelBackground, g.paint.accent); }
  return g.finish();
};

// Turbines on a ridge: blades sweeping round faster when the wind gets up, and the cloud shadows sliding underneath.
const windTurbines: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = season(theme);
  const sky = (y: number): string => c(mix('#3f7fc4', '#bfe0f5', y / p.ph));
  wash(p, sky);
  for (let cloud = 0; cloud < 5; cloud++) { const cx = ((hash(cloud, 1) * p.pw + t * (1.5 + cloud * 0.5)) % (p.pw + 30)) - 15, cy = p.ph * (0.1 + 0.3 * hash(cloud, 2)); for (const [dx, r] of [[-4, 1.6], [0, 2.4], [5, 1.8]] as const) disc(p, cx + dx, cy, r * 1.7, r * 0.7, () => c('#ffffff')); }
  const ridge = (x: number, layer: number): number => p.ph * (0.7 + layer * 0.12) - Math.sin(x * 0.03 + layer * 4) * p.ph * 0.07 - Math.sin(x * 0.08 + layer) * p.ph * 0.03;
  for (let layer = 0; layer < 2; layer++) for (let x = 0; x < p.pw; x++) for (let y = Math.round(ridge(x, layer)); y < p.ph; y++) p.px(x, y, c(mix(layer ? '#4f9a4a' : '#7ab86a', '#2a5a30', clamp((y - ridge(x, layer)) / (p.ph * 0.3)) + (noise((x - t * 3) * 0.04, y * 0.2, 6) > 0.62 ? 0.18 : 0))));
  // Vary the angular speed gently while keeping it positive for the entire run.
  const rotorPhase = 1.8 * t + 2.4 * Math.sin(t * 0.18);
  for (let mill = 0; mill < Math.max(2, Math.round(p.pw / 22)); mill++) {
    const x = (mill + 0.5) * p.pw / Math.max(2, Math.round(p.pw / 22)) + (hash(mill, 4) - 0.5) * 6, foot = ridge(x, 0), tall = p.ph * (0.32 + 0.14 * hash(mill, 5)), hubY = foot - tall, blade = tall * 0.6;
    stroke(p, x, foot, x, hubY, 0.6, c('#f2f4f6'));
    const turn = rotorPhase + mill * 0.9;
    for (let n = 0; n < 3; n++) {
      const angle = turn + n * TAU / 3;
      const dx = Math.cos(angle) * blade * 1.25, dy = Math.sin(angle) * blade;
      const lengthSquared = dx * dx + dy * dy;
      // Blend fractional pixel coverage so small blades don't pop in and out.
      for (let py = Math.floor(Math.min(hubY, hubY + dy) - 1); py <= Math.ceil(Math.max(hubY, hubY + dy) + 1); py++) {
        for (let px = Math.floor(Math.min(x, x + dx) - 1); px <= Math.ceil(Math.max(x, x + dx) + 1); px++) {
          const base = p.at(px, py);
          if (!base) continue;
          const along = clamp(((px - x) * dx + (py - hubY) * dy) / lengthSquared);
          const coverage = clamp(1.05 - Math.hypot(px - x - along * dx, py - hubY - along * dy));
          if (coverage) p.px(px, py, mix(base, '#ffffff', coverage));
        }
      }
    }
    disc(p, x, hubY, 1.3, 1.1, () => c('#c8ccd2'));
  }
  p.flush();
  return g.finish();
};

export const museReceiverBuilders = {
  'moon-jellies': moonJellies,
  'paper-lanterns': paperLanterns,
  'bubble-wrap': bubbleWrap,
  'wind-turbines': windTurbines,
};
