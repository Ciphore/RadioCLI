import {panelBackground} from '../theme.js';
import {fract, grid, hash, mix, noise, pixels, seconds, type Builder} from './cell-canvas.js';
// A glass of something fizzy held up to the light: bubbles form on the wall, let go, and wobble to the top.
const sodaFizz: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const top = Math.max(1, Math.round(p.ph * 0.14)), drink = mix(panelBackground, g.paint.accent, 0.55);
  for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) {
    const surface = top + Math.sin(x * 0.2 + t * 2) * 0.6;
    p.px(x, y, y < surface ? mix(panelBackground, '#ffffff', 0.04) : mix(drink, '#000000', 0.5 * (y - top) / (p.ph - top) + (noise(x * 0.06, y * 0.1 - t * 0.2, 3) - 0.5) * 0.12));
  }
  for (let bubble = 0; bubble < p.pw * 1.4; bubble++) {
    const speed = 0.12 + 0.3 * hash(bubble, 1), cycle = fract(t * speed + hash(bubble, 2));
    // Small ones climb straight; big ones climb faster and wander.
    const size = hash(bubble, 3), y = p.ph - 1 - cycle ** 0.8 * (p.ph - 1 - top), x = hash(bubble, 4) * p.pw + Math.sin(cycle * 14 + bubble) * (0.4 + size * 1.6);
    const px = Math.round(x), py = Math.round(y);
    p.px(px, py, mix(drink, '#ffffff', 0.5 + 0.5 * size));
    if (size > 0.72) { p.px(px + 1, py, mix(drink, '#ffffff', 0.4)); p.px(px, py + 1, mix(drink, '#ffffff', 0.4)); p.px(px + 1, py + 1, mix(drink, '#ffffff', 0.25)); }
    if (cycle > 0.97) for (const dx of [-1, 1]) p.px(px + dx, top - 1, '#ffffff');
  }
  for (let x = 0; x < p.pw; x++) if (hash(x, Math.floor(t * 6)) > 0.55) p.px(x, top, mix(drink, '#ffffff', 0.7));
  if (p.pw > 40) for (const cube of [0.3, 0.62]) { const cx = p.pw * cube + Math.sin(t * 0.7 + cube * 9) * 2, cy = top + 3 + Math.sin(t + cube * 5) * 0.8; for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 8; dx++) p.px(Math.round(cx) + dx, Math.round(cy) + dy, mix(p.at(Math.round(cx) + dx, Math.round(cy) + dy) ?? drink, '#ffffff', dx === 0 || dy === 0 ? 0.55 : 0.22)); }
  p.flush();
  return g.finish();
};

export const wonderReceiverBuilders = {
  'soda-fizz': sodaFizz,
};
