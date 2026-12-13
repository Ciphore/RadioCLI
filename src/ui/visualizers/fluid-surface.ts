import type {ThemeName} from '../../types.js';
import {clamp, grid} from './cell-canvas.js';
import {along, blend, raster, rgb} from './fine-canvas.js';

// Sample two columns per cell. Interpolate the theme ramp before shading
// so slow gradients retain their intermediate colours on truecolor displays.
export function fluidSurface(width: number, height: number, theme: ThemeName) {
  const g = grid(width, height, theme), r = raster(g, theme === 'mono');
  const U = g.w / (r.h * clamp(g.w / r.h / 1.6, 1, 2));
  const stops = [-0.9, -0.45, 0, 0.45, 0.9].map(turn => rgb(g.paint.fan(turn)));
  const ink = {tint: 0.5};
  return {
    U,
    shade(sample: (u: number, v: number, ink: {tint: number}) => number) {
      for (let y = 0; y < r.h; y++) {
        const v = (2 * y + 1) / r.h - 1;
        for (let x = 0; x < r.w; x++) {
          const light = sample(((2 * x + 1) / r.w - 1) * U, v, ink);
          const tone = along(stops, ink.tint);
          r.set(x, y, light <= 1 ? blend(0x050713, tone, light) : blend(tone, 0xffffff, light - 1));
        }
      }
    },
    finish() {
      r.flush();
      return g.finish();
    }
  };
}
