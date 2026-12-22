import {expect, it} from 'vitest';
import {noise, noiseRow} from './cell-canvas.js';

it('matches independent noise samples across cell boundaries, gaps and direction changes', () => {
  for (const y of [-3.7, 0, 1.3, 75.4]) {
    for (const seed of [0, 6, 39]) {
      const sample = noiseRow(y, seed);
      for (const x of [-8.02, -1, -0.08, 0, 0.012, 0.04, 0.999, 1, 1.01, 50.1, 0.04]) {
        expect(sample(x)).toBe(noise(x, y, seed));
      }
    }
  }
});
