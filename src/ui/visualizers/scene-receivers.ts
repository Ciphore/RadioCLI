import type {ThemeName} from '../../types.js';
import {sunAt} from './daylight.js';
import {clamp, fract, grid, hash, mix, noise, pixels, seconds, smooth, tri, type Builder, type Pixels} from './cell-canvas.js';

// Places keep their own colours, like the scenes they sit beside; mono renders them in greys.
const tint = (theme: ThemeName) => (hex: string): string => {
  if (theme !== 'mono') return hex;
  const [r, g, b] = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  const grey = Math.round(0.3 * r! + 0.59 * g! + 0.11 * b!).toString(16).padStart(2, '0');
  return `#${grey}${grey}${grey}`;
};
const wash = (p: Pixels, color: (y: number) => string): void => {
  for (let y = 0; y < p.ph; y++) { const tone = color(y); for (let x = 0; x < p.pw; x++) p.px(x, y, tone); }
};
const ramp = (stops: string[], at: number): string => {
  const scaled = clamp(at) * (stops.length - 1), index = Math.min(stops.length - 2, Math.floor(scaled));
  return mix(stops[index]!, stops[index + 1]!, scaled - index);
};
const stars = (p: Pixels, t: number, below: number, sky: (y: number) => string, visibility = 1): void => {
  for (let star = 0; star < p.pw * below / 60; star++) {
    const y = Math.floor(hash(star, 42) * below);
    p.px(Math.floor(hash(star, 41) * p.pw), y, mix(sky(y), '#ffffff', visibility * (0.2 + 0.6 * tri(t * (0.15 + 0.2 * hash(star, 43)) + hash(star, 44)))));
  }
};
const orb = (p: Pixels, cx: number, cy: number, r: number, color: (d: number, x: number, y: number) => string | undefined): void => {
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
    if (d > 1) continue;
    const tone = color(d, x, y);
    if (tone) p.px(x, y, tone);
  }
};

type Mood = {
  sky: (height: number) => string;
  water: [string, string];
  steel: string;
  shade: string;
  hills: string;
  fog: number;
  night: number;
  sun?: {color: string; visibility: number; x: number; yAboveWater: number};
};
/** The bridge, seen side on: two towers, the long sag of the cables, a deck of traffic, and the strait underneath. */
const bridge = (atmosphere: (nowMs: number | undefined) => Mood): Builder => (pulse, width, height, theme, data) => {
  const mood = atmosphere(data?.nowMs);
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = tint(theme);
  const sea = Math.round(p.ph * 0.74), deck = Math.round(p.ph * 0.58), crown = Math.max(1, Math.round(p.ph * 0.1));
  const sky = (y: number): string => c(mood.sky(y / sea));
  wash(p, y => y < sea ? sky(y) : c(mix(mood.water[0], mood.water[1], (y - sea) / (p.ph - sea))));
  if (mood.night) stars(p, t, sea * 0.8, sky, mood.night);
  const sun = mood.sun, sunlight = sun?.visibility ?? 0;
  const sunX = p.pw * (sun?.x ?? 0.5), sunY = sea - p.ph * (sun?.yAboveWater ?? 0.27), sunR = Math.max(2, p.ph * 0.2);
  if (sun && sunlight) {
    orb(p, sunX, sunY, sunR * 2.2, (d, x, y) => y < sea ? mix(p.at(x, y) ?? sky(y), c(sun.color), sunlight * 0.45 * (1 - d) ** 1.5) : undefined);
    orb(p, sunX, sunY, sunR, (d, x, y) => y < sea
      ? mix(p.at(x, y) ?? sky(y), c(mix(sun.color, '#ffffff', 0.85 - 0.3 * d)), sunlight)
      : undefined);
  }
  if (mood.night) orb(p, p.pw * 0.16, p.ph * 0.2, Math.max(1.5, p.ph * 0.08),
    (d, x, y) => mix(p.at(x, y) ?? sky(y), c(mix('#fdf3c8', '#cfc08a', d)), mood.night));
  const hill = (x: number): number => sea - Math.round(p.ph * (0.05 + 0.13 * noise(x * 0.03, 5) * smooth(Math.abs(x / p.pw - 0.5) * 2.4)));
  for (let x = 0; x < p.pw; x++) for (let y = hill(x); y < sea; y++) p.px(x, y, c(mood.hills));
  // Water: the sky's light lies on it in broken horizontal dashes.
  const reflectedLight = mix(mix('#ffffff', '#ffd9a0', mood.night), sun?.color ?? '#ffffff', sunlight);
  const reflectionStrength = mood.night === 1 ? 0.25 : 0.3 - 0.05 * mood.night;
  for (let y = sea; y < p.ph; y++) for (let x = 0; x < p.pw; x++) {
    const glitter = noise(x * 0.5 + t * (1 + (y - sea) * 0.2), y * 2.1, 3);
    const path = sunlight ? sunlight * Math.exp(-(((x - sunX) / (sunR * (0.8 + (y - sea) * 0.35))) ** 2)) : 0;
    if (glitter > 0.72 - path * 0.45) p.px(x, y, c(mix(mood.water[1], reflectedLight, reflectionStrength + 0.6 * path)));
  }
  const towers = [0.28, 0.72].map(at => Math.round(p.pw * at));
  const thick = Math.max(1, Math.round(p.pw / 55));
  const cable = (x: number): number => {
    // Parabola between the towers; straight runs down to the anchorages outside them.
    const [a, b] = towers as [number, number];
    if (x < a) return crown + (deck - 1 - crown) * (1 - x / a) ** 1.25;
    if (x > b) return crown + (deck - 1 - crown) * ((x - b) / (p.pw - 1 - b)) ** 1.25;
    const u = (x - a) / (b - a) * 2 - 1;
    return deck - 2 - (deck - 2 - crown) * u * u;
  };
  const steel = c(mood.steel), shade = c(mood.shade);
  const cableLight = mix(steel, c('#ffe2a0'), mood.night), towerLight = mix(shade, c('#ff4a4a'), mood.night);
  for (let x = 0; x < p.pw; x++) {
    const y = Math.round(cable(x));
    p.px(x, y, steel);
    if (x % 3 === 0) for (let hang = y + 1; hang < deck; hang++) p.px(x, hang, mix(sky(hang), steel, 0.6));
    for (let d = 0; d < 2; d++) p.px(x, deck + d, d ? shade : steel);
    if (mood.night && x % 4 === 0) p.px(x, y, cableLight);
  }
  for (const x of towers) {
    for (let y = crown - 1; y < p.ph; y++) for (const leg of [-1, 1]) for (let w = 0; w < thick; w++) {
      const px = x + leg * (thick + 1) + (leg > 0 ? -w : w);
      if (y < sea) p.px(px, y, leg > 0 ? shade : steel);
      // Each leg stands on its own wavering reflection.
      else if ((y + Math.floor(t * 3)) % 2 === 0) p.px(px + Math.round(Math.sin(y * 1.3 + t * 2)), y, mix(c(mood.water[1]), steel, 0.5 * (1 - (y - sea) / (p.ph - sea))));
    }
    for (let brace = 0; brace < 4; brace++) {
      const y = Math.round(crown + (deck - crown) * (brace / 4) ** 0.9);
      for (let dx = -thick; dx <= thick; dx++) p.px(x + dx, y, steel);
    }
    if (mood.night) p.px(x, crown - 2, fract(t * 0.6) < 0.5 ? towerLight : shade);
  }
  for (let car = 0; car < p.pw / 7; car++) {
    const way = car % 2 ? 1 : -1, lap = p.pw + 8;
    const x = Math.round((((hash(car, 1) * lap + way * t * (7 + 6 * hash(car, 2))) % lap) + lap) % lap) - 4;
    p.px(x, deck - 1, c(mix(['#e8e8e8', '#30405a', '#c7b23a', '#a03030'][car % 4]!, way > 0 ? '#fff3c0' : '#ff5a5a', mood.night)));
  }
  const boat = Math.round(fract(t * 0.012 + 0.3) * (p.pw + 12)) - 6, by = sea + Math.max(1, Math.round((p.ph - sea) * 0.4));
  for (let dx = -3; dx <= 3; dx++) p.px(boat + dx, by, c('#1b2230'));
  const sail = c(mix('#ffffff', '#c9d2e0', mood.night));
  for (let dy = 1; dy <= 3; dy++) for (let dx = 0; dx < 4 - dy; dx++) p.px(boat + dx, by - dy, sail);
  if (mood.fog) {
    // Fog pours through in banks: thickest at deck height, with the tower tops left standing clear of it.
    for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) {
      const bank = noise(x * 0.045 - t * 0.35, y * 0.16, 9) * 0.65 + noise(x * 0.13 - t * 0.6, y * 0.4, 4) * 0.35;
      const level = Math.exp(-(((y - deck * 1.02) / (p.ph * 0.26)) ** 2));
      const cover = clamp((bank * (0.5 + level) - 0.5) * 2.6) * 0.86 * mood.fog;
      if (cover > 0.04) p.px(x, y, mix(p.at(x, y)!, c('#e9edf2'), cover));
    }
  }
  p.flush();
  return g.finish();
};

const fog: Mood = {sky: y => ramp(['#6f9fc9', '#a9c6dc', '#dfe6ea'], y), water: ['#3f6f8f', '#274a66'], steel: '#d2452f', shade: '#96281d', hills: '#4d5f52', fog: 1, night: 0};
const sunset: Mood = {
  sky: y => ramp(['#2a2350', '#7a3b6e', '#d85f45', '#f08a4a'], y), water: ['#7a3d4d', '#241a3a'],
  steel: '#3a1418', shade: '#220a10', hills: '#2a1a2e', fog: 0, night: 0,
  sun: {color: '#ffb347', visibility: 1, x: 0.5, yAboveWater: 0.27}
};
const night: Mood = {sky: y => ramp(['#04061a', '#0c1638', '#1c2a5a'], y), water: ['#0a1430', '#04081a'], steel: '#c2402c', shade: '#6e1f18', hills: '#070b18', fog: 0.35, night: 1};
const daylight: Mood = {...fog, sky: y => ramp(['#4787bd', '#8ac1de', '#d9e5e8'], y), water: ['#41839d', '#225575'], fog: 0.08};
export const goldenGateLive = bridge(nowMs => {
  const {altitude, progress, morning} = sunAt(nowMs ?? Date.UTC(2026, 0, 1, 20), 37.82, -122.48);
  const light = smooth((altitude + 12) / 12);
  if (light === 0) return night;
  const highSun = smooth((altitude - (morning ? 5 : 4)) / (morning ? 22 : 23));
  const horizon = morning ? fog : sunset;
  const tone = (dark: string, low: string, high: string): string => mix(dark, mix(low, high, highSun), light);
  const water = (i: 0 | 1): string => tone(night.water[i], horizon.water[i], daylight.water[i]);
  return {
    sky: y => tone(night.sky(y), horizon.sky(y), daylight.sky(y)),
    water: [water(0), water(1)],
    steel: tone(night.steel, horizon.steel, daylight.steel),
    shade: tone(night.shade, horizon.shade, daylight.shade),
    hills: tone(night.hills, horizon.hills, daylight.hills),
    fog: night.fog * (1 - light) + (horizon.fog * (1 - highSun) + daylight.fog * highSun) * light,
    night: 1 - light,
    sun: {
      color: mix(horizon.sun?.color ?? '#ffdba0', '#fff2b9', highSun),
      visibility: smooth((altitude + 3) / 5) * (0.7 * highSun + (morning ? 0.12 : 1) * (1 - highSun)),
      x: 0.5 + 0.33 * progress,
      yAboveWater: 0.08 + 0.51 * clamp(altitude / 74)
    }
  };
});
