import {fract, hash, mix, noise, type Pixels} from './cell-canvas.js';
import {ramp, scene} from './cityscape-receivers.js';
import {wash} from './festive-receivers.js';

// A world tour in the manner of the cityscapes: one landmark, one kind of light, one thing moving. Fixed palettes; greys on mono.
type Tone = (hex: string) => string;
const pick = <T>(list: T[], n: number): T => list[((Math.floor(n) % list.length) + list.length) % list.length]!;
const gradient = (p: Pixels, c: Tone, stops: string[], line: number, below: string): ((y: number) => string) => { const sky = (y: number): string => c(ramp(stops, y / line)); wash(p, y => y < line ? sky(y) : c(below)); return sky; };

const kyoto = scene((p, t, c) => { const g = Math.round(p.ph * 0.84); gradient(p, c, ['#1a1a4a', '#5a3a7a', '#e87a6a', '#ffc890'], g, '#1c1418');
  for (let x = 0; x < p.pw; x++) for (let y = g - Math.round(p.ph * (0.2 + 0.14 * noise(x * 0.03, 1))); y < g; y++) p.px(x, y, c('#3a2a4a'));
  const cx = Math.round(p.pw * 0.5), tiers = 5, tierH = (g - 3) / (tiers + 0.6);
  for (let tier = 0; tier < tiers; tier++) { const y0 = Math.round(g - (tier + 1) * tierH), wide = Math.round(p.ph * (0.34 - tier * 0.045));
    for (let dx = -wide; dx <= wide; dx++) { const lift = Math.abs(dx) > wide - 3 ? -(Math.abs(dx) - wide + 3) : 0; p.px(cx + dx, y0 + lift, c('#2a1414')); p.px(cx + dx, y0 + 1 + lift, c('#5a2424')); }
    for (let dx = -Math.round(wide * 0.5); dx <= wide * 0.5; dx++) for (let y = y0 + 2; y < y0 + tierH; y++) p.px(cx + dx, y, dx % 3 === 0 ? c('#b83a2a') : c(hash(tier * 9 + dx, 3) > 0.4 ? '#ffd98a' : '#f2e0c0')); }
  for (let s = 1; s < 5; s++) p.px(cx, Math.round(g - tiers * tierH) - s, c('#ffd23a'));
  for (let lamp = 0; lamp < p.pw / 7; lamp++) { const x = lamp * 7 + 3; if (Math.abs(x - cx) < p.ph * 0.4) continue; for (let y = g - 5; y < g; y++) p.px(x, y, c('#1c1418')); for (let dy = 0; dy < 2; dy++) for (let dx = -1; dx <= 1; dx++) p.px(x + dx, g - 7 + dy, mix(c('#e0281e'), c('#ffd98a'), 0.3 + 0.4 * noise(t * 2, lamp))); }
  for (let leaf = 0; leaf < p.pw * p.ph / 60; leaf++) { const fall = fract(hash(leaf, 5) + t * (0.04 + 0.05 * hash(leaf, 6))); p.px(Math.floor(((hash(leaf, 7) * p.pw + Math.sin(t + leaf) * 3 + fall * 10) % p.pw + p.pw) % p.pw), Math.floor(fall * p.ph), c(pick(['#e0281e', '#ff7a1a', '#ffb02a'], leaf))); } });

export const worldtourReceiverBuilders = {
  'kyoto-lanterns': kyoto
};
