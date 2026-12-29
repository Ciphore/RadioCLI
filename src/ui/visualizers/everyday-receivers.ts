import {panelBackground} from '../theme.js';
import {clamp, fract, grid, hash, mix, noise, pixels, sceneColors, seconds, stroke, tri, type Builder, type Pixels} from './cell-canvas.js';
const disc = (p: Pixels, cx: number, cy: number, rx: number, ry: number, color: (dx: number, dy: number) => string | undefined): void => {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy > 1) continue;
    const tone = color(dx, dy);
    if (tone) p.px(x, y, tone);
  }
};
const fillAll = (p: Pixels, color: (x: number, y: number) => string): void => { for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) p.px(x, y, color(x, y)); };

// The view from a train: far hills barely moving, fields sliding, poles and their wires whipping past the glass.
const trainWindow: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const color = sceneColors(theme);
  const dusk = ['#191e40', '#574263', '#bf786d'].map(color);
  const hills = ['#524259', '#364656', '#293f36'].map(color);
  const dark = color('#0a0c10');
  const field = [color('#172921'), color('#20372a')];
  for (let y = 0; y < p.ph; y++) {
    const at = clamp(y / (p.ph * 0.6)) * 2, i = Math.min(1, Math.floor(at));
    const c = mix(dusk[i]!, dusk[i + 1]!, at - i);
    for (let x = 0; x < p.pw; x++) p.px(x, y, c);
  }
  const sun = color('#ffd6a6');
  disc(p, p.pw * 0.7, p.ph * 0.5, p.ph * 0.13, p.ph * 0.13, () => sun);
  const layers: readonly [number, number, number, number][] = [[0.52, 0.4, 0.025, 0.1], [0.6, 2, 0.05, 0.18], [0.7, 7, 0.09, 0.12]];
  for (let layer = 0; layer < 3; layer++) {
    const [level, speed, scale, lift] = layers[layer]!;
    const hillBase = hills[layer]!;
    const shade = Array.from({length: p.ph + 1}, (_, dy) => mix(hillBase, dark, dy / p.ph * 0.5));
    for (let x = 0; x < p.pw; x++) {
      const top = Math.round(p.ph * (level - lift * noise((x + t * speed * 8) * scale, layer * 9, layer)));
      for (let y = Math.max(0, top); y < p.ph; y++) p.px(x, y, shade[y - top]!);
    }
  }
  for (let x = 0; x < p.pw; x++) for (let y = Math.round(p.ph * 0.82); y < p.ph; y++) p.px(x, y, field[hash(Math.floor((x + t * 150) / 3), y) > 0.6 ? 1 : 0]!);
  // Poles come by one a second; the wires between them sag and rise as each one passes.
  const gap = p.pw * 0.9, offset = (t * 150) % gap, wireTop = p.ph * 0.2;
  for (let x = 0; x < p.pw; x++) {
    const along = fract((x + offset) / gap);
    for (let wire = 0; wire < 2; wire++) p.px(x, Math.round(wireTop + wire * 2 + 4 * along * (1 - along) * p.ph * 0.18), dark);
  }
  for (let pole = -1; pole < 2; pole++) {
    const x = Math.round(pole * gap + gap - offset);
    for (let y = Math.round(wireTop) - 2; y < p.ph; y++) for (let w = 0; w < 2; w++) p.px(x + w, y, dark);
    for (let w = -3; w <= 4; w++) p.px(x + w, Math.round(wireTop) - 1, dark);
  }
  p.flush();
  return g.finish();
};

// An apartment block after dark: lights going on and off behind the blinds, a television flickering, somebody at a window.
const cityWindows: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const wall = mix(panelBackground, '#3a3340', 0.6), paneW = 5, paneH = 5, columns = Math.floor(p.pw / (paneW + 3)), rows = Math.max(1, Math.floor(p.ph / (paneH + 3)));
  const left = Math.floor((p.pw - columns * (paneW + 3)) / 2) + 1, top = Math.floor((p.ph - rows * (paneH + 3)) / 2) + 1;
  fillAll(p, (x, y) => mix(wall, '#000000', 0.12 * hash(x >> 2, y >> 1)));
  const sill = mix(wall, '#ffffff', 0.18);
  const offPane = Array.from({length: paneH}, (_, y) => mix('#0a0d16', '#2a3550', y / paneH * 0.5));
  for (let flat = 0; flat < columns * rows; flat++) {
    const x0 = left + (flat % columns) * (paneW + 3), y0 = top + Math.floor(flat / columns) * (paneH + 3);
    // Every flat keeps its own hours: a slow on-off cycle, shifted from its neighbours.
    const cycle = 22 + 30 * hash(flat, 1), on = fract(t / cycle + hash(flat, 2)) < 0.3 + 0.5 * hash(flat, 3), kind = Math.floor(hash(flat, 4) * 5);
    const lamp = kind === 1 ? mix('#5a8dff', '#e0ecff', noise(t * 6, flat)) : kind === 2 ? '#ffb070' : mix('#ffd98a', g.paint.accent, kind === 3 ? 0.35 : 0);
    const frameColor = on ? mix(lamp, '#000000', 0.5) : '';
    const blindColor = on && kind === 4 ? mix(lamp, '#000000', 0.35) : '';
    for (let y = 0; y < paneH; y++) for (let x = 0; x < paneW; x++) {
      const blind = kind === 4 && y < 3 && y % 2 === 0, frame = x === Math.floor(paneW / 2);
      p.px(x0 + x, y0 + y, !on ? offPane[y]! : frame ? frameColor : blind ? blindColor : lamp);
    }
    if (on && kind === 0) { const sx = x0 + 1 + Math.round(tri(t * 0.07 + hash(flat, 5)) * 2); for (let y = 2; y < paneH; y++) p.px(sx, y0 + y, '#2a2018'); p.px(sx, y0 + 1, '#2a2018'); }
    for (let x = -1; x <= paneW; x++) p.px(x0 + x, y0 + paneH, sill);
  }
  p.flush();
  return g.finish();
};

// Kites up on a good day: diamonds leaning into the gusts, tails snapping behind, strings running down to the hill.
const kites: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const skyTop = mix(panelBackground, g.paint.fan(-0.6), 0.5);
  const skyBot = mix(panelBackground, g.paint.fan(-0.2), 0.22);
  const sky = (y: number): string => mix(skyTop, skyBot, y / p.ph);
  for (let y = 0; y < p.ph; y++) {
    const c = sky(y);
    for (let x = 0; x < p.pw; x++) p.px(x, y, c);
  }
  for (let cloud = 0; cloud < 4; cloud++) {
    const cx = ((hash(cloud, 1) * p.pw + t * (1 + cloud * 0.6)) % (p.pw + 30)) - 15, cy = p.ph * (0.12 + 0.3 * hash(cloud, 2));
    const puff = mix(sky(cy), '#ffffff', 0.5);
    for (const [dx, r] of [[-5, 3], [0, 4.5], [6, 3.2]] as const) disc(p, cx + dx, cy, r * 1.6, r * 0.7, () => puff);
  }
  const hill = (x: number): number => p.ph - 2 - Math.round(Math.sin(x / p.pw * Math.PI) * p.ph * 0.1);
  const turf = mix(panelBackground, g.paint.fan(-0.75), 0.6);
  for (let x = 0; x < p.pw; x++) for (let y = hill(x); y < p.ph; y++) p.px(x, y, turf);
  const count = Math.max(2, Math.round(p.pw / 24));
  for (let kite = 0; kite < count; kite++) {
    const gust = noise(t * 0.35, kite * 5.3), ax = (kite + 0.5) * p.pw / count, ay = hill(Math.round(ax));
    const kx = ax + p.pw * 0.08 + Math.sin(t * 0.6 + kite * 2) * p.pw * 0.05 + gust * 6, ky = p.ph * (0.16 + 0.24 * hash(kite, 3)) + Math.cos(t * 0.8 + kite) * 2 - gust * 2;
    const size = Math.max(2, p.ph * 0.13), tilt = 0.5 + Math.sin(t * 1.1 + kite) * 0.25, tone = g.paint.fan(kite / Math.max(1, count - 1) * 2 - 1);
    const stringColor = mix(sky(ay), '#ffffff', 0.45);
    const darkTone = mix(tone, '#000000', 0.25);
    const tailBright = mix(tone, '#ffffff', 0.5);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    // The string sags towards the flier; the harder the gust, the straighter it pulls.
    for (let s = 0; s <= 40; s++) { const u = s / 40; p.px(Math.round(ax + (kx - ax) * u), Math.round(ay + (ky - ay) * u + Math.sin(u * Math.PI) * (5 - gust * 3)), stringColor); }
    for (let dy = -size; dy <= size * 1.5; dy++) { const half = dy < 0 ? (size + dy) * 0.8 : (size * 1.5 - dy) * 0.55; for (let dx = -half; dx <= half; dx++) { const rx = dx * ct - dy * st, ry = dx * st + dy * ct; p.px(Math.round(kx + rx), Math.round(ky + ry), dx < 0 === dy < 0 ? tone : darkTone); } }
    let tx = kx - st * size * 1.5, ty = ky + ct * size * 1.5;
    for (let seg = 0; seg < 10; seg++) { tx -= 1.4; ty += 0.9 + Math.sin(t * 6 - seg * 0.9 + kite) * 0.9; p.px(Math.round(tx), Math.round(ty), seg % 3 === 1 ? tailBright : tone); }
    stroke(p, ax, ay, ax, ay - 3, 0.3, '#14181c'); p.px(Math.round(ax), ay - 4, '#14181c');
  }
  p.flush();
  return g.finish();
};

export const everydayReceiverBuilders = {
  'train-window': trainWindow,
  'city-windows': cityWindows,
  kites,
};
