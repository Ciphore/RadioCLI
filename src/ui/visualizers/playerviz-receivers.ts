import {kick, seconds, tri, type Builder} from './cell-canvas.js';
import {fluidSurface} from './fluid-surface.js';

// Classic WMP "Blazing Colors": fluid iridescent interference bands folding outward from shifting focal points.
const blazingColors: Builder = (pulse, width, height, theme) => {
  const s = fluidSurface(width, height, theme);
  const t = seconds(pulse);
  const f1u = Math.sin(t * 0.63) * 0.65 * s.U, f1v = Math.cos(t * 0.47) * 0.55;
  const f2u = Math.cos(t * 0.51 + 1.2) * 0.65 * s.U, f2v = Math.sin(t * 0.72 + 0.8) * 0.55;
  const boost = 0.82 + 0.36 * kick(t);
  s.shade((u, v, ink) => {
    const r1 = Math.hypot(u - f1u, v - f1v), r2 = Math.hypot(u - f2u, v - f2v);
    const warp = Math.sin(u * 2.1 - t * 0.9) * Math.cos(v * 2.3 + t * 0.7) * 0.7;
    const field = Math.sin(r1 * 5.4 - t * 2.1 + warp) + Math.sin(r2 * 4.7 - t * 1.9 - warp);
    const crest = Math.abs(Math.sin(field * 1.2)) ** 2.4;
    const flare = Math.exp(-r1 * r1 * 2.5) * 0.55 + Math.exp(-r2 * r2 * 2.5) * 0.55;
    ink.tint = tri(field * 0.24 + (r1 - r2) * 0.2 + t * 0.08);
    return (0.12 + crest * 0.98 + flare) * boost;
  });
  return s.finish();
};

export const playervizReceiverBuilders = {
  'blazing-colors': blazingColors,
};
