import {seconds, smooth, type Builder} from './cell-canvas.js';
import {fluidSurface} from './fluid-surface.js';

const ambience: Builder = (pulse, width, height, theme) => {
  const s = fluidSurface(width, height, theme);
  const t = seconds(pulse);
  const breath = 0.8 + 0.2 * Math.sin(t * 1.57);
  s.shade((u, v, ink) => {
    const a = Math.sin(u * 1.3 + t * 0.31 + Math.sin(v * 1.7 - t * 0.23) * 1.2);
    const b = Math.cos(v * 1.9 - t * 0.27 + Math.sin(u * 1.1 + t * 0.19) * 1.4);
    const cloud = Math.sin((u + b) * 2.1 + t * 0.4) * Math.cos((v + a) * 2.3 - t * 0.33);
    const filament = Math.max(0, Math.sin(a * 3 + b * 2 + t * 0.5)) ** 8;
    ink.tint = 0.5 + 0.5 * Math.sin(a * 1.5 + b + t * 0.2);
    return smooth(0.5 + 0.5 * cloud) * 1.04 * breath + filament * 0.68;
  });
  return s.finish();
};

export const mediaPlayerReceiverBuilders = {
  ambience,
};
