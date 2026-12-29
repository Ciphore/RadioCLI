import {TAU, clamp, fract, grid, hash, noise, noiseRow, seconds, smooth, tri, type Builder} from './cell-canvas.js';
import {daylightAt, duskAt, type Daylight} from './daylight.js';
import {along, blend, raster, rgb, type Raster} from './fine-canvas.js';

// Places drawn at their own hour: the fixtures stay put while the sun, the sky, the lamps and the water follow the
// real clock at that longitude. Pixels here are half a cell wide, so widths are written at twice their height.
type Stage = {
  r: Raster; W: number; H: number; t: number; d: Daylight; accent: number;
  /** One colour for each light: night, dawn, full day, dusk. */
  tone(night: number, dawn: number, day: number, dusk: number): number;
};
type Sky = (y: number) => number;
type Lights = {sunX: number; sunY: number; sunR: number; sun: number; glint: number; moonX: number};

const live = (latitude: number, longitude: number | 'local', draw: (s: Stage) => void): Builder => (pulse, width, height, theme, data) => {
  const g = grid(width, height, theme), r = raster(g, theme === 'mono');
  // A place with no address keeps the listener's own hours.
  const east = longitude === 'local' ? (data?.nowMs === undefined ? 0 : -new Date(data.nowMs).getTimezoneOffset() / 4) : longitude;
  const d = daylightAt(data?.nowMs ?? duskAt(latitude, east), latitude, east);
  const tone = (night: number, dawn: number, day: number, dusk: number): number => blend(night, blend(d.morning ? dawn : dusk, day, d.high), d.light);
  draw({r, W: r.w, H: r.h, t: seconds(pulse), d, accent: rgb(g.paint.accent), tone});
  r.flush();
  return g.finish();
};

type Stops = readonly [number, number, number];
const heavens = (s: Stage, horizon: number, night: Stops, dawn: Stops, day: Stops, dusk: Stops): Sky => {
  const stops = night.map((n, i) => s.tone(n, dawn[i]!, day[i]!, dusk[i]!));
  const sky: Sky = y => along(stops, y / Math.max(1, horizon));
  for (let y = 0; y < s.H; y++) { const c = sky(Math.min(y, horizon)); for (let x = 0; x < s.W; x++) s.r.set(x, y, c); }
  return sky;
};

/** Stars and a moon by night; by day the sun on its arc, with the glow it throws along the horizon. */
const celestial = (s: Stage, horizon: number, moonAt: readonly [number, number] = [0.14, 0.24], arc = 0.36): Lights => {
  const {r, W, H, t, d} = s;
  if (d.night > 0.04) {
    for (let star = 0; star < W * horizon / 70; star++) {
      const x = Math.floor(hash(star, 41) * W), y = Math.floor(hash(star, 42) ** 1.4 * horizon * 0.9);
      r.mix(x, y, hash(star, 45) > 0.8 ? 0xcfe0ff : 0xffffff, d.night * (0.2 + 0.7 * tri(t * (0.12 + 0.2 * hash(star, 43)) + hash(star, 44))) * (1 - 0.5 * y / horizon));
    }
    const mx = W * moonAt[0], my = horizon * moonAt[1], mr = Math.max(1.2, H * 0.055);
    for (let y = Math.floor(my - mr * 4); y <= my + mr * 4; y++) for (let x = Math.floor(mx - mr * 8); x <= mx + mr * 8; x++) {
      const dist = Math.hypot((x - mx) / 2, y - my) / (mr * 4);
      if (dist < 1 && y < horizon) r.add(x, y, 0x8fa0d0, d.night * 0.3 * (1 - dist) ** 2);
    }
    r.disc(mx, my, mr, (dist, x, y) => blend(0xfdf6d8, 0xc9c4a8, clamp(dist * 0.7 + 0.5 * noise(x * 0.4, y * 0.9, 11) - 0.2)), d.night);
  }
  const sunX = W * (0.5 + arc * d.progress), sunY = horizon - horizon * 0.86 * d.altitude / 65;
  const sunR = Math.max(1.2, H * 0.05) * (1.5 - 0.5 * d.high), sun = smooth((d.altitude + 6) / 6);
  const glint = blend(0xff8a4a, 0xfff6d8, d.high);
  if (sun > 0) {
    const low = 1 - d.high, reach = sunR * (3 + 4 * low);
    for (let y = Math.max(0, Math.floor(sunY - reach)); y < horizon; y++) for (let x = Math.max(0, Math.floor(sunX - reach * 3)); x <= Math.min(W - 1, sunX + reach * 3); x++) {
      const dist = Math.hypot((x - sunX) / 3, y - sunY) / reach;
      if (dist < 1) r.add(x, y, glint, sun * (0.22 + 0.3 * low) * (1 - dist) ** 2);
    }
    // Low sun spreads along the horizon rather than round the disc.
    if (low > 0) for (let y = Math.max(0, Math.floor(horizon * 0.55)); y < horizon; y++) { const band = ((y - horizon * 0.55) / (horizon * 0.45)) ** 2; for (let x = 0; x < W; x++) r.add(x, y, 0xff7a3a, sun * low * 0.3 * band * Math.exp(-(((x - sunX) / (W * 0.45)) ** 2))); }
    r.disc(sunX, sunY, sunR, dist => blend(0xffffff, glint, 0.25 + 0.6 * dist), sun);
  }
  return {sunX, sunY, sunR, sun, glint, moonX: moonAt[0]};
};

/** Drifting cloud, lit from above and shaded underneath, in whatever the hour makes of it. */
const clouds = (s: Stage, horizon: number, cover: number, seed = 0, lit = s.tone(0x232a44, 0xffc9b4, 0xffffff, 0xffa37a), shade = s.tone(0x0c1020, 0x8f6f92, 0xb9c8dc, 0x6f4a72)): void => {
  const {r, W, t} = s;
  const maxY = horizon * 0.9, cutoff = 1 - cover;
  const tCoarse = t * 0.012, tFine = t * 0.03;
  for (let y = 0; y < maxY; y++) {
    const c1 = noiseRow(y * 0.2, 20 + seed), f1 = noiseRow(y * 0.55, 21 + seed);
    const c2 = noiseRow((y + 1.3) * 0.2, 20 + seed), f2 = noiseRow((y + 1.3) * 0.55, 21 + seed);
    const alphaScale = 0.85 * (1 - (y / maxY) ** 3);
    for (let x = 0; x < W; x++) {
      const n = c1(x * 0.012 + tCoarse) * 0.62 + f1(x * 0.04 + tFine) * 0.38;
      if (n <= cutoff) continue;
      const body = smooth((n - cutoff) / 0.16);
      const sx = x + 2;
      const sh = c2(sx * 0.012 + tCoarse) * 0.62 + f2(sx * 0.04 + tFine) * 0.38;
      r.mix(x, y, blend(shade, lit, clamp(0.5 + (n - sh) * 9)), body * alphaScale);
    }
  }
};

/** Water below a line: what stands above it, turned over, squeezed and broken up, with the sun's or moon's road laid across. */
const waters = (s: Stage, line: number, shallow: number, deep: number, lights?: Lights, strength = 0.6, chop = 1): void => {
  const {r, W, H, t, d} = s;
  const crest = s.tone(0x5a6a9a, 0xffe0d0, 0xffffff, 0xffc8a0);
  const moonX = W * (lights?.moonX ?? 0.14);
  const hasSun = Boolean(lights && lights.sun > 0);
  const hasMoon = d.night > 0.3;
  const span = Math.max(1, H - line);
  const dashCutoff = 0.78 - 0.08 * (chop - 1);
  for (let y = line; y < H; y++) {
    const wave = noiseRow(y * 3.7, 6);
    const sunNoise = hasSun ? noiseRow(y * 5.3, 3) : undefined;
    const moonNoise = hasMoon ? noiseRow(y * 5.3, 4) : undefined;
    const dir = y % 2 ? 1 : -1;
    const reach = y - line, f = reach / span, base = blend(shallow, deep, f);
    const srcY = line - 1 - Math.floor(reach * 1.5);
    const amp1 = (0.6 + f * 2.4) * chop, amp2 = f * 1.6 * chop;
    const ph1 = y * 2.3 + t * 1.6, ph2 = y * 0.9 - t * 0.8, ph3 = y * 3.1 + t;
    const refStrength = strength * (1 - 0.55 * f);
    const crestAlpha = 0.16 + 0.1 * f;
    const waveShift = t * 0.3 * dir;
    const sunInvSpan = hasSun ? 1 / (lights!.sunR * 2 * (0.9 + f * 3.5)) : 0;
    const sunGain = hasSun ? lights!.sun * (1 - 0.6 * d.high) : 0;
    const sunShift = t * 1.2 * dir;
    const moonInvSpan = 1 / (3 + f * 9);
    const moonShift = t * dir;
    for (let x = 0; x < W; x++) {
      const sway = Math.sin(ph1 + x * 0.07) * amp1 + Math.sin(x * 0.03 + ph2) * amp2;
      const source = r.get(Math.round(x + sway), srcY);
      let c = source < 0 ? base : blend(base, source, refStrength * (0.8 + 0.2 * Math.sin(ph3 + x * 0.05)));
      // Wavelets: short level dashes that catch the sky.
      if (wave(x * 0.045 + waveShift) > dashCutoff) c = blend(c, crest, crestAlpha);
      if (hasSun) {
        const dx = (x - lights!.sunX) * sunInvSpan;
        const road = sunGain * Math.exp(-(dx * dx));
        if (road > 0.03 && sunNoise!(x * 0.1 + sunShift) > 0.74 - road * 0.42) c = blend(c, lights!.glint, 0.2 + road * 0.5);
      }
      if (hasMoon) {
        const dx = (x - moonX) * moonInvSpan;
        const road = d.night * Math.exp(-(dx * dx));
        if (road > 0.03 && moonNoise!(x * 0.1 + moonShift) > 0.74 - road * 0.4) c = blend(c, 0xdfe6ff, road * 0.45);
      }
      r.set(x, y, c);
    }
  }
};

type Look = {face: number; side: number; glass: number; lamps: readonly number[]; share: number; haze?: number; crown?: readonly number[]; cap?: number};
/** A run of towers standing on a baseline. Windows are a pixel wide: dark glass by day, lit one by one as the lamps come on. */
const towers = (s: Stage, sky: Sky, base: number, seed: number, from: number, to: number, low: number, high: number, look: Look, wide: readonly [number, number] = [7, 16]): void => {
  const {r, H, t, d} = s;
  for (let x = Math.round(from), n = 0; x < to; n++) {
    const w = wide[0] + Math.floor(hash(seed + n, 1) * (wide[1] - wide[0] + 1)), tall = Math.max(1, Math.round(H * (low + (high - low) * hash(seed + n, 2) ** 1.7)));
    const kind = Math.floor(hash(seed + n, 3) * 5), top = base - tall, sunny = d.progress < 0 ? 0 : 1;
    for (let dx = 0; dx < w; dx++) {
      const inset = kind === 1 ? (dx < 2 || dx >= w - 2 ? 2 : 0) : kind === 2 ? Math.min(3, Math.floor(Math.abs(dx - (w - 1) / 2) / (w / 6))) : kind === 3 ? Math.round(dx / w * 2) : 0;
      const half = dx < w / 2 ? 0 : 1, wall = blend(half === sunny ? look.side : look.face, look.face, d.night);
      for (let y = Math.max(0, top + inset); y < base; y++) {
        const pane = dx % 2 === 1 && dx < w - 1 && (base - y) % 2 === 0 && y > top + inset;
        const on = pane && hash(seed * 7 + n * 13 + dx, y) < look.share * d.lamps;
        let c = on ? blend(look.lamps[Math.floor(hash(seed + n, dx + y * 3) * look.lamps.length)]!, wall, 0.25 * noise(t * 0.3, n * 9 + dx + y, 8)) : pane ? blend(wall, look.glass, 0.5) : wall;
        if (y === Math.max(0, top + inset)) c = look.cap ?? (look.crown && n % 2 === 0 ? blend(c, look.crown[n % look.crown.length]!, d.lamps) : c);
        if (look.haze) c = blend(c, sky(y), look.haze);
        r.set(x + dx, y, c);
      }
    }
    if (kind === 4 && w > 8) {
      const mast = x + Math.floor(w / 2);
      for (let y = top - Math.max(2, Math.round(H * 0.08)); y < top; y++) r.set(mast, y, look.haze ? blend(look.face, sky(y), look.haze) : look.face);
      if (d.lamps > 0.3 && fract(t * 0.4 + hash(seed, n)) < 0.5) r.set(mast, top - Math.max(2, Math.round(H * 0.08)), 0xff4040);
    }
    x += w + (hash(seed + n, 4) > 0.65 ? 2 : 0);
  }
};

/** Land along the horizon: a rolling edge, softened where it meets the sky. */
const ridge = (s: Stage, base: number, height: (x: number) => number, paint: (x: number, y: number, top: number) => number): void => {
  for (let x = 0; x < s.W; x++) {
    const top = base - height(x), first = Math.ceil(top);
    if (first - top > 0.05) s.r.mix(x, first - 1, paint(x, first - 1, top), first - top);
    for (let y = Math.max(0, first); y < base; y++) s.r.set(x, y, paint(x, y, top));
  }
};

const sailboat = (s: Stage, x: number, y: number, size: number, hull: number, sail: number): void => {
  const {r, d} = s;
  x = Math.round(x);
  for (let dx = -size * 2; dx <= size * 2; dx++) r.set(x + dx, y, hull);
  for (let up = 1; up <= size * 2; up++) {
    r.set(x, y - up, blend(hull, sail, 0.3));
    for (let dx = 1; dx <= (size * 2 - up) * 1.6 + 1; dx++) r.set(x + dx, y - up, sail);
    if (up > 1) for (let dx = 1; dx <= (size * 2 - up) * 0.9; dx++) r.set(x - dx - 1, y - up, blend(sail, hull, 0.25));
  }
  if (d.lamps > 0.4) r.set(x, y - size * 2 - 1, 0xfff3c0);
};

/** A working boat: hull, a lit cabin, a funnel, and the wake it leaves. */
const ferry = (s: Stage, x: number, y: number, way: number, hull: number, cabin: number, long = 9): void => {
  const {r, t, d} = s;
  x = Math.round(x);
  for (let dx = -long; dx <= long; dx++) {
    r.set(x + dx, y, hull);
    if (Math.abs(dx) < long - 1) r.set(x + dx, y - 1, dx % 2 ? blend(0x2a3a4a, 0xffe9a0, d.lamps) : cabin);
    if (Math.abs(dx) < long - 4) r.set(x + dx, y - 2, cabin);
  }
  r.set(x - way * 2, y - 3, hull); r.set(x - way * 2 + 1, y - 3, hull);
  if (d.lamps > 0.3) { r.set(x + way * long, y - 1, 0xfff3c0); r.set(x - way * long, y - 1, way > 0 ? 0xff4040 : 0x40ff70); }
  for (let wake = 1; wake < long * 3; wake++) r.mix(x - way * (long + wake), y + (Math.floor(wake / 3 + t * 3) % 2), 0xffffff, 0.5 * (1 - wake / (long * 3)));
};

const birds = (s: Stage, count: number, level: number, ink: number, seed = 0): void => {
  const {r, W, H, t, d} = s;
  if (d.light < 0.3) return;
  for (let bird = 0; bird < count; bird++) {
    const x = Math.round(fract(t * 0.012 * (1 + 0.4 * hash(bird, seed + 1)) + hash(bird, seed + 2)) * (W + 20)) - 10;
    const y = Math.round(H * level + bird * 1.3 + Math.sin(t * 0.8 + bird * 1.7) * 1.2), up = Math.sin(t * 5 + bird * 2.1) > 0 ? -1 : 0;
    for (const dx of [-1, 0, 1]) r.mix(x + dx, y + (dx ? up * 2 + 1 : 0), ink, d.light * 0.7);
  }
};

const rainfall = (s: Stage, amount: number, tint: number, slant = 0.5): void => {
  const {r, W, H, t} = s;
  for (let drop = 0; drop < W * H / 22 * amount; drop++) {
    const fall = fract(hash(drop, 6) + t * (1 + 0.7 * hash(drop, 7))), x = Math.floor(hash(drop, 8) * (W + H * slant * 2) - fall * H * slant * 2), y = Math.floor(fall * H), far = hash(drop, 9);
    r.mix(x, y, tint, 0.2 + 0.3 * far);
    if (far > 0.5) r.mix(x + 1, y - 1, tint, 0.18);
  }
};

const snowfall = (s: Stage, amount: number, wind = 1): void => {
  const {r, W, H, t} = s;
  for (let flake = 0; flake < W * H / 30 * amount; flake++) {
    const near = hash(flake, 9), fall = fract(hash(flake, 5) + t * (0.05 + 0.09 * near));
    const x = ((hash(flake, 7) * W + (t * 5 + fall * 40) * wind * (0.4 + near) + Math.sin(t * 0.7 + flake) * 2) % W + W) % W;
    r.mix(Math.floor(x), Math.floor(fall * H), 0xffffff, 0.35 + 0.6 * near);
    if (near > 0.75) r.mix(Math.floor(x) + 1, Math.floor(fall * H), 0xffffff, 0.5);
  }
};

/** A point of light with a short bloom either side. */
const lamp = (s: Stage, x: number, y: number, c: number, power = 1): void => {
  if (power <= 0) return;
  s.r.mix(x, y, c, power);
  s.r.add(x - 1, y, c, 0.28 * power); s.r.add(x + 1, y, c, 0.28 * power); s.r.add(x, y - 1, c, 0.16 * power);
};

// Sydney from the water: the sails, the arch behind them, ferries by day, and fireworks off the bridge once it is properly dark.
const sydneyHarbor = live(-33.86, 151.21, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.72);
  const sky = heavens(s, water, [0x03051a, 0x0a1034, 0x1a2052], [0x33488c, 0xb07c9c, 0xffcb94], [0x2877cc, 0x74b4ea, 0xcfe7f6], [0x241d58, 0x9a3f78, 0xff8c4c]);
  const lights = celestial(s, water, [0.3, 0.2]);
  clouds(s, water, 0.34);
  const dark = smooth((d.night - 0.55) / 0.3);
  if (dark > 0) {
    const sparks = [0xffd23a, 0xff5d73, 0x63e6ff, 0xb0ff7a, 0xd59bff, s.accent];
    for (let n = Math.floor(t / 1.9); n > Math.floor(t / 1.9) - 3; n--) {
      const age = t - n * 1.9, bx = W * (0.5 + 0.42 * hash(n, 1)), by = H * (0.12 + 0.2 * hash(n, 2)), reach = H * (0.16 + 0.12 * hash(n, 3)) * (1 - Math.exp(-age * 2.6)), fade = clamp(1.15 - age * 0.42);
      const tint = sparks[((n % 6) + 6) % 6]!, rays = 26 + (n % 3) * 6;
      if (age < 0.25) for (let rise = 0; rise < 4; rise++) r.add(Math.round(bx), Math.round(by + (0.25 - age) * H * 2 + rise), 0xfff0c0, dark * 0.5);
      for (let ray = 0; ray < rays; ray++) {
        const a = ray / rays * TAU + n, speed = 0.7 + 0.3 * hash(n * 31 + ray, 4);
        for (let tail = 0; tail < 4; tail++) {
          const rr = reach * speed * (1 - tail * 0.09), x = bx + Math.cos(a) * rr * 2, y = by + Math.sin(a) * rr + age * age * H * 0.035;
          if (y < water) r.add(Math.round(x), Math.round(y), tail ? tint : blend(tint, 0xffffff, 0.6), dark * fade * (1 - tail * 0.24) * (hash(ray, Math.floor(t * 8)) > 0.25 ? 1 : 0.4));
        }
      }
    }
  }
  const shore = s.tone(0x080b1a, 0x4b4c6c, 0x4f7480, 0x33264a);
  ridge(s, water, x => H * (0.03 + 0.05 * noise(x * 0.02, 5)), (x, y) => d.lamps > 0.2 && hash(x, y * 3.1) > 0.9 ? blend(shore, 0xffd98a, d.lamps * 0.8) : blend(shore, sky(y), 0.25));
  // The bridge: two chords of steel tied together, a deck hung beneath, and a pair of stone pylons at each end.
  const a = W * 0.46, b = W * 0.97, deck = water - H * 0.13, steel = s.tone(0x232a46, 0x4a5068, 0x56646f, 0x2b1b2d), stone = s.tone(0x22243a, 0xb39c8c, 0xd9c9a9, 0x8b5b4b);
  for (let x = Math.round(a); x <= b && x < W; x++) {
    const u = (x - a) / (b - a) * 2 - 1, upper = deck - H * (0.07 + 0.3 * (1 - u * u)), lower = deck + H * 0.03 - H * 0.26 * (1 - u * u);
    if (x % 4 === 0) { for (let y = Math.ceil(upper); y < Math.min(lower, water); y++) r.mix(x, y, steel, 0.75); for (let y = Math.ceil(lower); y < deck; y++) r.mix(x, y, steel, 0.5); }
    else if (x % 4 === 2) r.mix(x, Math.round((upper + lower) / 2), steel, 0.6);
    r.plot(x, upper, steel); r.plot(x, upper + 0.6, steel, 0.7);
    if (lower < water - 1) r.plot(x, lower, steel);
    if (x % 6 === 0) lamp(s, x, Math.round(upper) - 1, 0xffe2a0, d.lamps);
  }
  for (let x = Math.round(a - W * 0.08); x < W; x++) { r.plot(x, deck, steel); r.plot(x, deck + 0.8, blend(steel, 0x000000, 0.3)); if ((x < a || x > b) && x % 10 === 0) for (let y = Math.ceil(deck + 1); y < water; y++) r.set(x, y, stone); }
  for (const at of [a, b]) for (const leg of [-3, 2]) for (let dx = 0; dx < 3; dx++) for (let y = Math.round(deck - H * 0.16); y < water; y++) r.set(Math.round(at) + leg + dx, y, dx === 2 ? blend(stone, 0x000000, 0.3) : stone);
  for (let car = 0; car < W / 16; car++) {
    const way = car % 2 ? 1 : -1, span = W * 0.6, x = Math.round(a - W * 0.08 + ((hash(car, 1) * span + way * t * (5 + 4 * hash(car, 2))) % span + span) % span);
    r.set(x, Math.round(deck) - 1, blend([0xe8e8e8, 0x30405a, 0xc7b23a, 0xa03030][car % 4]!, way > 0 ? 0xfff3c0 : 0xff5a5a, d.lamps));
  }
  // The opera house: shells standing on a podium, each a back that rises straight and curls over to a point.
  const white = s.tone(0x9aa2cc, 0xffdcc6, 0xfbfaf2, 0xffb892), shadow = s.tone(0x2a2f52, 0x9c7c90, 0xb5c2d4, 0x8a4c60);
  const shell = (at: number, wide: number, tall: number, way: number): void => {
    const bx = W * at, ww = W * wide * way, hh = Math.max(2, H * tall);
    for (let y = Math.floor(water - 1 - hh); y < water - 1; y++) {
      const v = clamp((water - 1 - y) / hh), back = bx + ww * (1 - Math.sqrt(1 - v * v)), front = bx + ww * (0.72 + 0.28 * v);
      const from = Math.round(Math.min(back, front)), to = Math.round(Math.max(back, front));
      for (let x = from; x <= to; x++) {
        const across = Math.abs(x - back) / Math.max(1, Math.abs(front - back));
        const rib = Math.floor(across * 5 + v * 2) % 2 ? 0.08 : 0;
        r.set(x, y, across < 0.12 ? blend(white, 0xffffff, 0.5) : blend(blend(white, shadow, clamp(across * 1.2 - 0.1 + rib)), 0xfff0c8, d.lamps * 0.35 * (1 - v)));
      }
    }
  };
  for (const [at, wide, tall, way] of [[0.31, 0.05, 0.24, -1], [0.36, 0.035, 0.17, -1], [0.06, 0.1, 0.5, 1], [0.13, 0.085, 0.42, 1], [0.2, 0.065, 0.32, 1]] as const) shell(at, wide, tall, way);
  const podium = s.tone(0x1d1b26, 0x8c6c5c, 0xa58f77, 0x5c3c3c);
  for (let x = Math.round(W * 0.03); x < W * 0.4; x++) { r.set(x, water - 1, podium); if (x % 5 === 0) lamp(s, x, water - 2, 0xffd98a, d.lamps * 0.8); }
  waters(s, water, s.tone(0x070a1c, 0x5a6a94, 0x2f7fb4, 0x5a3a62), s.tone(0x03040c, 0x24345c, 0x124a7c, 0x1a1436), lights, 0.62);
  const fx = fract(t * 0.011 + 0.2) * (W + 60) - 30;
  ferry(s, fx, water + Math.max(2, Math.round((H - water) * 0.45)), 1, s.tone(0x0c2a1c, 0x1f6a44, 0x1f7a4a, 0x174a34), s.tone(0xb8b08a, 0xf0e0b0, 0xf6e9b8, 0xe8c890));
  sailboat(s, W * 0.3 + Math.sin(t * 0.07) * W * 0.05, water + Math.max(1, Math.round((H - water) * 0.2)), 1, s.tone(0x10141e, 0x2a3040, 0x24303c, 0x1a1420), s.tone(0x8088a8, 0xffe8d8, 0xffffff, 0xffc8a8));
  birds(s, 4, 0.2, s.tone(0x000000, 0x2a2a3a, 0x33404c, 0x1a1020));
});


const NIGHT = [0x03051a, 0x0a1034, 0x1a2052] as const, DAWN = [0x33488c, 0xb07c9c, 0xffcb94] as const, DAY = [0x2877cc, 0x74b4ea, 0xcfe7f6] as const, DUSK = [0x241d58, 0x9a3f78, 0xff8c4c] as const;
const WARM = [0xffd98a, 0xffc86a, 0xfff0c0, 0xbfe8ff] as const;
/** A single named tower: half-width in pixels as a function of height (0 at the tip, 1 at the street), glazed like the rest. */
const landmark = (s: Stage, cx: number, base: number, tall: number, half: (v: number) => number, wall: number, glass: number, share = 0.7, paint?: (dx: number, v: number, y: number, c: number) => number): void => {
  const {r, d} = s, top = Math.round(base - tall);
  cx = Math.round(cx);
  for (let y = Math.max(0, top); y < base; y++) {
    const v = (y - top) / Math.max(1, base - top), w = Math.round(half(v));
    for (let dx = -w; dx <= w; dx++) {
      const pane = (dx + 64) % 2 === 1 && (base - y) % 2 === 0 && Math.abs(dx) < w, on = pane && hash(cx * 3 + dx, y) < share * d.lamps;
      const face = blend(wall, 0x000000, dx > 0 === d.progress < 0 ? 0.18 * d.light : 0);
      const c = on ? WARM[Math.floor(hash(cx + dx, y * 7) * 3)]! : pane ? blend(face, glass, 0.5) : face;
      r.set(cx + dx, y, paint ? paint(dx, v, y, c) : c);
    }
  }
};
const beacon = (s: Stage, x: number, y: number, phase = 0): void => { if (s.d.lamps > 0.3 && fract(s.t * 0.45 + phase) < 0.5) lamp(s, Math.round(x), Math.round(y), 0xff4040, s.d.lamps); };

// A pleasure pier: the wheel turning, a coaster running its humps, and strings of bulbs that come on with the evening.
const pierLights = live(34.01, -118.5, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.7), deck = water - Math.max(2, Math.round(H * 0.1));
  const sky = heavens(s, water, NIGHT, DAWN, DAY, [0x1c1850, 0xa03a7a, 0xff8a5a]);
  const lights = celestial(s, water, [0.86, 0.2], -0.36);
  clouds(s, water, 0.3, 3);
  const land = s.tone(0x070914, 0x54506e, 0x6f8478, 0x3a2a4a);
  ridge(s, water, x => H * 0.16 * smooth(1 - x / (W * 0.3)) * (0.5 + 0.7 * noise(x * 0.025, 2)), (_, y) => blend(land, sky(y), 0.3));
  const wood = s.tone(0x241a12, 0x6d4d37, 0x8f6f4f, 0x4d3323), dark = s.tone(0x0f0a07, 0x3c2c22, 0x4f3f31, 0x271911), steel = s.tone(0x30303c, 0x6c5c74, 0x53627e, 0x4a3050);
  const bulbs = [0xff3b6b, 0xffd23a, 0x35d0ff, 0x7dff5a, s.accent];
  const bulb = (n: number): number => bulbs[((Math.floor(n) % 5) + 5) % 5]!;
  // The coaster stands furthest back: a white ribbon of track on a lattice of timber.
  const start = W * 0.52, hump = Math.max(8, W * 0.15);
  const track = (x: number): number => deck - 2 - Math.abs(Math.sin((x - start) * Math.PI / hump)) ** 1.4 * H * 0.36 * (0.55 + 0.45 * hash(Math.floor((x - start) / hump), 3));
  for (let x = Math.round(start); x < W; x++) {
    const y = track(x);
    if (x % 4 === 0) for (let h = Math.ceil(y) + 1; h < deck; h++) r.mix(x, h, steel, 0.5);
    else if (x % 4 === 2) for (let h = Math.ceil(y) + 2; h < deck; h += 2) r.mix(x, h, steel, 0.35);
    r.plot(x, y, steel);
    if (x % 6 === 3) lamp(s, x, Math.round(y) - 1, bulb(x / 6), d.lamps * 0.8);
  }
  const ride = start + fract(t * 0.07) * (W - start);
  for (let car = 0; car < 6; car++) { const x = ride - car * 3; if (x > start) for (let dx = 0; dx < 2; dx++) r.set(Math.round(x) + dx, Math.round(track(x)) - 1, car ? 0xe0281e : 0xffd23a); }
  // The wheel.
  const cx = W * 0.27, R = Math.max(3, Math.min(H * 0.3, W * 0.085)), cy = deck - R - 1.5, cars = 12, turn = t * 0.25;
  for (const leg of [-1, 1]) for (let step = 0; step < R + 1.5; step += 0.5) r.mix(Math.round(cx + leg * step * 0.9), Math.round(cy + step), steel, 0.9);
  for (let i = 0; i < R * 16; i++) {
    const a = i / (R * 16) * TAU;
    r.plot(Math.round(cx + Math.cos(a) * R * 2), cy + Math.sin(a) * R, steel);
    if (i % 2 === 0) r.plot(Math.round(cx + Math.cos(a) * R * 1.56), cy + Math.sin(a) * R * 0.78, steel, 0.45);
  }
  for (let car = 0; car < cars; car++) {
    const a = turn + car / cars * TAU;
    for (let along2 = 0.5; along2 < R; along2 += 0.5) {
      const chase = (Math.floor(along2 * 1.5) - Math.floor(t * 6) + car * 2) % 4 === 0;
      r.plot(Math.round(cx + Math.cos(a) * along2 * 2), cy + Math.sin(a) * along2, blend(steel, bulb(car), chase ? d.lamps : 0), chase ? 0.6 + 0.4 * d.lamps : 0.6);
    }
    const x = Math.round(cx + Math.cos(a) * R * 2), y = Math.round(cy + Math.sin(a) * R);
    for (let dx = -1; dx <= 1; dx++) r.set(x + dx, y + 1, blend(bulb(car), 0xffffff, 0.25 * d.lamps));
  }
  r.disc(cx, cy, Math.max(0.8, R * 0.12), () => blend(steel, s.accent, d.lamps));
  // Stalls with striped awnings, lamp posts, and the bulbs strung between them.
  for (const [at, wide, stripe] of [[0.05, 0.07, 0xe0281e], [0.13, 0.05, 0x2f6fd8], [0.4, 0.05, 0xe8a020], [0.46, 0.045, 0x2fa85a]] as const) {
    const x0 = Math.round(W * at), w = Math.max(4, Math.round(W * wide)), tall = Math.max(2, Math.round(H * 0.11));
    for (let dx = 0; dx < w; dx++) {
      for (let y = deck - tall; y < deck; y++) r.set(x0 + dx, y, dx % 4 === 1 && y > deck - tall && y < deck - 1 ? blend(dark, 0xffd98a, 0.2 + 0.8 * d.lamps) : s.tone(0x1c1a22, 0xc9b9a9, 0xefe7d9, 0xb98d7b));
      const roof = Math.max(0, Math.round((1 - Math.abs(dx / (w - 1) * 2 - 1)) * 1.6));
      for (let up = 0; up <= roof; up++) r.set(x0 + dx, deck - tall - 1 - up, Math.floor(dx / 2) % 2 ? stripe : 0xf6f0e4);
    }
  }
  const post = Math.max(10, Math.round(W / 11));
  for (let x = 0; x < W; x++) {
    const u = (x % post) / post, sag = deck - Math.max(3, H * 0.2) + (1 - (2 * u - 1) ** 2) * 1.6;
    if (x % post === 0) { for (let y = Math.round(deck - Math.max(3, H * 0.2)); y < deck; y++) r.set(x, y, dark); lamp(s, x, Math.round(deck - Math.max(3, H * 0.2)) - 1, 0xfff0c0, d.lamps); }
    else if (x % 2 === 0) { const c = bulb(x / 2); r.mix(x, Math.round(sag), blend(blend(c, dark, 0.6), c, d.lamps * ((x / 2 + Math.floor(t * 3)) % 3 ? 1 : 0.35)), 0.9); }
    r.set(x, deck, wood); r.set(x, deck + 1, dark);
    if (x % 8 < 2) for (let y = deck + 2; y < water; y++) r.set(x, y, dark);
    else if (x % 16 < 8 === (x % 8 > 4)) r.mix(x, deck + 2 + Math.floor((x % 8 - 2) / 6 * (water - deck - 2)), dark, 0.6);
  }
  waters(s, water, s.tone(0x070a1c, 0x5a6a94, 0x2a7aa8, 0x5a3a62), s.tone(0x03040c, 0x24345c, 0x0f4470, 0x1a1436), lights, 0.66);
  for (let x = 0; x < W; x++) if (x % 8 < 2) for (let y = water; y < H; y++) if ((y + Math.floor(t * 2 + x)) % 3) r.mix(x + Math.round(Math.sin(y * 1.3 + t * 2)), y, dark, 0.75 * (1 - (y - water) / (H - water) * 0.6));
  sailboat(s, W * 0.82 + Math.sin(t * 0.05) * W * 0.06, water + Math.max(2, Math.round((H - water) * 0.5)), 1, s.tone(0x10141e, 0x2a3040, 0x24303c, 0x1a1420), s.tone(0x8088a8, 0xffe8d8, 0xffffff, 0xffc8a8));
  birds(s, 5, 0.16, s.tone(0x000000, 0x2a2a3a, 0xf4f4f8, 0x1a1020), 3);
});

// Lower Manhattan from the harbour: the towers everyone can name, the statue on her island, and the orange ferry working across.
const manhattanHarbor = live(40.7, -74.01, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.62), k = Math.max(1, W / 160);
  const sky = heavens(s, water, [0x040820, 0x0e1436, 0x232a5c], DAWN, DAY, [0x1a1a4c, 0x7a3a72, 0xff9a62]);
  const lights = celestial(s, water, [0.86, 0.22]);
  clouds(s, water, 0.3, 7);
  const face = s.tone(0x10142a, 0x4a4a68, 0x4f6078, 0x2c2038), side = s.tone(0x10142a, 0xc89a8c, 0x8496ac, 0x8c4c50), glass = s.tone(0x05060e, 0xffd0b0, 0xbfdcf2, 0xff9a70);
  towers(s, sky, water, 40, -4, W, 0.1, 0.3, {face, side, glass, lamps: WARM, share: 0.5, haze: 0.35}, [5, 10]);
  towers(s, sky, water, 60, -4, W, 0.08, 0.42, {face, side, glass, lamps: WARM, share: 0.75});
  const stoneFace = s.tone(0x1a1c34, 0x9a8a94, 0xb5b1a9, 0x5a3c50), glassFace = s.tone(0x121a34, 0x7a84a8, 0x8fb4d8, 0x4a3a66);
  // One World Trade: a taper of glass that takes the colour of the sky.
  landmark(s, W * 0.2, water, H * 0.56, v => (2.5 + v * 4.5) * k, glassFace, sky(water * 0.4), 0.55, (dx, _, y, c) => blend(c, sky(y * 0.5), 0.25 * d.light * (dx < 0 ? 1 : 0.3)));
  for (let y = Math.round(water - H * 0.68); y < water - H * 0.56; y++) r.set(Math.round(W * 0.2), y, glassFace);
  beacon(s, W * 0.2, water - H * 0.68 - 1);
  // The Empire State: setbacks stepping in to a mast, floodlit at the top.
  landmark(s, W * 0.47, water, H * 0.62, v => (v < 0.1 ? 1 : v < 0.2 ? 2.5 : v < 0.36 ? 4 : v < 0.58 ? 6 : 8) * k, stoneFace, glass, 0.8, (_, v, __, c) => v < 0.2 ? blend(c, 0xffffff, 0.7 * d.lamps) : c);
  for (let y = Math.round(water - H * 0.72); y < water - H * 0.62; y++) r.set(Math.round(W * 0.47), y, stoneFace);
  beacon(s, W * 0.47, water - H * 0.72 - 1, 0.5);
  // The Chrysler: a crown of arcs tapering to a needle.
  landmark(s, W * 0.64, water, H * 0.5, v => (v < 0.3 ? 0.6 + v * 13 : 4.5) * k, stoneFace, glass, 0.75, (dx, v, y, c) => v < 0.3 ? blend(s.tone(0x3a4466, 0xe8d8d0, 0xd8e0e8, 0xe8b8a0), 0xffe9a0, d.lamps * ((y + Math.abs(dx)) % 2 ? 0.9 : 0.3)) : c);
  for (let y = Math.round(water - H * 0.58); y < water - H * 0.5; y++) r.set(Math.round(W * 0.64), y, stoneFace);
  // The Brooklyn Bridge leaving the island on the right.
  const bx = W * 0.9, deck = water - Math.max(2, H * 0.1), stone = s.tone(0x1c1826, 0x9a7a6a, 0xa8907a, 0x5c3838);
  for (let x = Math.round(W * 0.8); x < W; x++) {
    const u = Math.abs(x - bx) / (W * 0.1), cable = deck - H * 0.16 * (1 - Math.min(1, u)) ** 1.6;
    r.plot(x, cable, stone, 0.9); if (x % 3 === 0) for (let y = Math.ceil(cable) + 1; y < deck; y++) r.mix(x, y, stone, 0.35);
    r.set(x, Math.round(deck), stone); if (x % 5 === 0) lamp(s, x, Math.round(deck) - 1, 0xffe2a0, d.lamps * 0.7);
  }
  for (let dx = -2; dx <= 2; dx++) for (let y = Math.round(deck - H * 0.18); y < water; y++) if (dx !== 0 || y > deck - H * 0.06) r.set(Math.round(bx) + dx, y, dx > 0 ? blend(stone, 0x000000, 0.25) : stone);
  waters(s, water, s.tone(0x0a0e26, 0x5a6a94, 0x356e9c, 0x5a3a62), s.tone(0x04050f, 0x24345c, 0x153f68, 0x1c1840), lights, 0.66);
  // Liberty, small and far off on her island.
  const lx = Math.round(W * 0.07), ly = water + 1, copper = s.tone(0x1c4a40, 0x5aa890, 0x5fb89a, 0x3c7a70), plinth = s.tone(0x2a2c3c, 0xa8a09a, 0xbdb7ab, 0x6b5f68);
  for (let dx = -5; dx <= 5; dx++) r.set(lx + dx, ly + 1, s.tone(0x0a1410, 0x3a5a44, 0x3f6a48, 0x2a3a34));
  for (let dx = -2; dx <= 2; dx++) { r.set(lx + dx, ly, plinth); if (Math.abs(dx) < 2) r.set(lx + dx, ly - 1, plinth); }
  for (let up = 2; up < 6; up++) { r.set(lx, ly - up, copper); if (up < 5) r.set(lx - 1, ly - up, copper); }
  r.set(lx + 1, ly - 5, copper); r.set(lx + 1, ly - 6, copper); lamp(s, lx + 1, ly - 7, 0xffd98a, 0.4 + 0.6 * d.lamps);
  ferry(s, fract(t * 0.012 + 0.2) * (W + 60) - 30, water + Math.max(2, Math.round((H - water) * 0.5)), 1, 0xd9702a, s.tone(0xb0a890, 0xf2e6d8, 0xf6f2ea, 0xf0c8a8), 11);
  sailboat(s, W * 0.33 + Math.sin(t * 0.06) * W * 0.04, water + Math.max(1, Math.round((H - water) * 0.22)), 1, s.tone(0x10141e, 0x2a3040, 0x24303c, 0x1a1420), s.tone(0x8088a8, 0xffe8d8, 0xffffff, 0xffc8a8));
  birds(s, 4, 0.2, s.tone(0x000000, 0x2a2a3a, 0xf0f0f4, 0x1a1020), 5);
});

// Victoria Harbour: the Peak behind a wall of towers, neon crowns and lasers after dark, and a junk under red sails.
const hongKongHarbor = live(22.29, 114.17, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.7), k = Math.max(1, W / 160);
  const sky = heavens(s, water, [0x04061c, 0x12184a, 0x2c2a6c], [0x3c4c8c, 0xb0849c, 0xffd09c], [0x3a86cc, 0x86bce8, 0xd9e9ee], [0x2a2262, 0xa24680, 0xff9a5a]);
  const lights = celestial(s, water, [0.1, 0.2]);
  clouds(s, water, 0.38, 11);
  const peak = s.tone(0x0a0f22, 0x4a5a66, 0x3f6f52, 0x2c2c4a);
  ridge(s, water, x => H * (0.3 + 0.22 * noise(x * 0.011, 2) + 0.05 * noise(x * 0.06, 3)) * (0.7 + 0.3 * Math.sin(x / W * Math.PI)),
    (x, y, top) => d.lamps > 0.2 && hash(x, y * 3.7) > 0.93 && y > top + 2 ? blend(peak, 0xffe2a0, d.lamps * 0.7) : blend(peak, sky(y), 0.2 + 0.25 * noise(x * 0.05, y * 0.4, 5)));
  const face = s.tone(0x0b0d1c, 0x5c5a78, 0x71828f, 0x372a45), side = s.tone(0x0b0d1c, 0xdcae9c, 0xb1c1cb, 0xa25c5a), glass = s.tone(0x04050c, 0xffd4b4, 0xa5cce8, 0xff9e74);
  const neon = [0x35e8ff, 0xff3fa4, 0xffd23a, s.accent, 0x7dff5a];
  towers(s, sky, water, 71, -3, W, 0.18, 0.4, {face, side, glass, lamps: [0xffd98a, 0xbfe8ff, 0xfff0c0], share: 0.6, haze: 0.4}, [4, 8]);
  towers(s, sky, water, 97, -5, W, 0.14, 0.56, {face, side, glass, lamps: [0xffd98a, 0xbfe8ff, 0xfff0c0, 0xff9ad0], share: 0.8, crown: neon}, [5, 11]);
  const steel = s.tone(0x141a34, 0x8a90ac, 0x9dbcd6, 0x54446e);
  // Two IFC: a slim taper ending in a crown of claws.
  landmark(s, W * 0.34, water, H * 0.66, v => (2 + v * 3.2) * k, steel, sky(water * 0.3), 0.7, (dx, v, _, c) => v < 0.05 ? (Math.abs(dx) % 2 ? blend(c, 0xffffff, d.lamps) : sky(0)) : c);
  beacon(s, W * 0.34, water - H * 0.66 - 1);
  // The Bank of China: facets of glass crossed with white diagonals.
  landmark(s, W * 0.62, water, H * 0.54, v => (v < 0.25 ? 0.5 + v * 12 : 3.5 + v * 1.5) * k, s.tone(0x10162e, 0x6f7aa0, 0x7fa4cc, 0x44386a), sky(water * 0.5), 0.35,
    (dx, _, y, c) => (Math.abs(dx) + y) % 6 === 0 || (y - Math.abs(dx) + 600) % 6 === 0 ? blend(c, 0xffffff, 0.25 + 0.7 * d.lamps) : c);
  for (let y = Math.round(water - H * 0.62); y < water - H * 0.54; y++) { r.set(Math.round(W * 0.62) - 1, y, steel); r.set(Math.round(W * 0.62) + 1, y, steel); }
  // The nightly show: beams swinging off the rooftops.
  const show = smooth((d.night - 0.5) / 0.3);
  if (show > 0) for (let beam = 0; beam < 6; beam++) {
    const bx = W * (0.12 + beam * 0.155), by = water - H * (0.3 + 0.2 * hash(beam, 9)), a = Math.sin(t * 0.5 + beam * 1.3) * 0.7, tint = [0x35e8ff, 0xb0ff7a, 0xff5ad8][beam % 3]!, reach = H * 0.7;
    for (let step = 0; step < reach; step += 0.5) r.add(Math.round(bx + Math.sin(a) * step * 2), Math.round(by - Math.cos(a) * step), tint, show * 0.55 * (1 - step / reach));
  }
  waters(s, water, s.tone(0x070a1e, 0x5a6a94, 0x2f7a8c, 0x5a3a62), s.tone(0x03040c, 0x24345c, 0x124a5c, 0x1a1436), lights, 0.7);
  // The junk: three battened sails the colour of lacquer.
  const jx = Math.round(fract(t * 0.009 + 0.5) * (W + 50)) - 25, jy = water + Math.max(2, Math.round((H - water) * 0.5)), hull = s.tone(0x1a0c08, 0x4a2418, 0x5a2c1a, 0x32140e), sail = s.tone(0x6a1410, 0xd83a28, 0xd8281e, 0xc02a1c);
  for (let dx = -9; dx <= 9; dx++) { r.set(jx + dx, jy, hull); if (Math.abs(dx) > 6) r.set(jx + dx, jy - 1, hull); }
  for (const [mast, tall, wide] of [[-6, 3, 3], [0, 5, 4], [6, 4, 3]] as const) for (let up = 1; up <= tall; up++) for (let dx = -wide; dx <= wide - (up === tall ? 2 : 0); dx++) r.set(jx + mast + dx, jy - up, dx === -wide ? hull : up % 2 ? sail : blend(sail, 0x000000, 0.22));
  lamp(s, jx + 9, jy - 2, 0xffd98a, d.lamps);
  ferry(s, W - (fract(t * 0.013) * (W + 60) - 30), water + Math.max(1, Math.round((H - water) * 0.22)), -1, s.tone(0x0c2a1c, 0x1f6a44, 0x1f7a4a, 0x174a34), s.tone(0xb8b8a8, 0xf4ecdc, 0xfafaf4, 0xf0d0b0), 7);
});

// Santorini: white houses and blue domes down the rim of the caldera, a windmill turning, and the sun going into the sea.
const santorini = live(36.42, 25.43, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.74);
  const sky = heavens(s, water, NIGHT, [0x3a50a0, 0xc08aa0, 0xffd4a4], [0x1f6fd0, 0x69a9ee, 0xd8ecfa], [0x2a2a6a, 0xb0508a, 0xffa25a]);
  const lights = celestial(s, water, [0.4, 0.18], -0.34);
  clouds(s, water, 0.22, 13);
  const far = s.tone(0x0a0e22, 0x6a6488, 0x7f9cc0, 0x5a3a66);
  ridge(s, water, x => H * 0.1 * smooth(1 - x / (W * 0.32)) * (0.6 + 0.6 * noise(x * 0.03, 4)), (_, y) => blend(far, sky(y), 0.35));
  const rim = (x: number): number => H * 0.5 * clamp((x - W * 0.34) / (W * 0.26)) ** 0.6 * (0.9 + 0.14 * noise(x * 0.04, 6));
  const rockA = s.tone(0x100c14, 0x8a6258, 0x9a7460, 0x6a3a38), rockB = s.tone(0x1c1620, 0x5c4444, 0x5e4a44, 0x3c2230), ash = s.tone(0x242030, 0xc0a090, 0xcbb8a0, 0xa06a58);
  ridge(s, water, rim, (x, y, top) => { const layer = noise(x * 0.02, y * 0.9 + noise(x * 0.06, 1, 2) * 2, 9); return blend(layer > 0.62 ? ash : layer > 0.4 ? rockA : rockB, 0x000000, 0.25 * clamp((y - top) / (H * 0.5))); });
  // Houses: plain boxes stacked down the slope, lit side to the sun, a blue door or shutter each.
  const wall = s.tone(0x7c84aa, 0xffdccc, 0xffffff, 0xffc4a4), shaded = s.tone(0x3a4066, 0xc49aa4, 0xc4d2e8, 0xb0607a), blue = s.tone(0x16306a, 0x2a5ab8, 0x2a6ad8, 0x283c98);
  const homes = Array.from({length: Math.max(4, Math.round(W / 6.5))}, (_, n) => {
    const x = Math.round(W * 0.4 + hash(n, 1) * W * 0.6), down = hash(n, 2) ** 1.5;
    return {n, x, base: Math.round(water - rim(x) + down * rim(x) * 0.55) + 1, w: 5 + Math.floor(hash(n, 3) * 7), h: 2 + Math.floor(hash(n, 4) * 2.4)};
  }).sort((p, q) => p.base - q.base);
  for (const {n, x, base, w, h} of homes) {
    if (base >= water) continue;
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) {
      const sunny = dx < w * 0.62 === d.progress > 0, opening = dy === 0 && dx === 2 + (n % 3) || (h > 2 && dy === 1 && dx === w - 2);
      r.set(x + dx, base - dy, opening ? blend(blue, 0xffd98a, d.lamps * (hash(n, dx) > 0.25 ? 1 : 0)) : dy === h - 1 ? blend(wall, 0xffffff, 0.3) : sunny ? wall : shaded);
    }
    if (n % 3 === 0) r.disc(x + w / 2, base - h + 0.5, 1.6, (dist, px) => blend(blend(blue, 0x8fb4ff, px < x + w / 2 === d.progress > 0 ? 0.35 * d.light : 0), 0x000000, dist * 0.2), 1, Math.max(2, w * 0.42));
    else if (n % 7 === 1) for (let dx = -1; dx <= w; dx++) if ((dx + 99) % 2) r.mix(x + dx, base + 1, s.tone(0x401030, 0xe0508a, 0xe84a9a, 0xc03a6a), 0.9);
  }
  // The windmill on the rim.
  const mx = Math.round(W * 0.56), top = Math.round(water - rim(mx)), arm = Math.max(3, H * 0.16);
  for (let dx = -2; dx <= 2; dx++) for (let y = top - 3; y <= top; y++) r.set(mx + dx, y, dx > 0 ? shaded : wall);
  for (let dx = -2; dx <= 2; dx++) r.set(mx + dx, top - 4, s.tone(0x2a2224, 0x7a5a48, 0x8a6a50, 0x5a3a38)); r.set(mx, top - 5, s.tone(0x2a2224, 0x7a5a48, 0x8a6a50, 0x5a3a38));
  for (let blade = 0; blade < 6; blade++) { const a = t * 0.5 + blade * TAU / 6; for (let step = 0.5; step < arm * 0.8; step += 0.5) r.plot(Math.round(mx - 3 + Math.cos(a) * step * 2), top - 2.5 + Math.sin(a) * step, s.tone(0x9aa0c0, 0x6a4a48, 0x5a4a44, 0x4a2a38), 0.85); }
  waters(s, water, s.tone(0x070c24, 0x5a6ea4, 0x2a66c8, 0x5a3a72), s.tone(0x03040e, 0x243a6c, 0x123c94, 0x1a1640), lights, 0.5);
  sailboat(s, W * 0.2 + Math.sin(t * 0.06) * W * 0.06, water + Math.max(2, Math.round((H - water) * 0.5)), 2, s.tone(0x9a9aa8, 0xf0e4dc, 0xf4f4f4, 0xe8c8b8), s.tone(0x8088a8, 0xffe8d8, 0xffffff, 0xffc8a8));
  birds(s, 3, 0.14, s.tone(0x000000, 0x2a2a3a, 0xf4f4f8, 0x1a1020), 7);
});

// Istanbul across the Bosphorus: domes stepping up to the great one, pencil minarets, gulls, and the ferry.
const istanbul = live(41.01, 28.98, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.72);
  heavens(s, water, [0x05061c, 0x12143e, 0x2a2a62], DAWN, [0x3a80cc, 0x86b8e6, 0xe2e6de], [0x27205a, 0x8a3a7a, 0xff8448]);
  const lights = celestial(s, water, [0.12, 0.2], 0.3);
  clouds(s, water, 0.3, 17);
  const town = s.tone(0x100c1e, 0x6a5a70, 0x8a8478, 0x2c1c38), roof = s.tone(0x180e1c, 0x8a5a58, 0xa8685a, 0x3a1c30);
  ridge(s, water, x => H * (0.1 + 0.07 * noise(x * 0.035, 4) + 0.03 * noise(x * 0.2, 5)), (x, y, top) => d.lamps > 0.2 && hash(x, y * 2.9) > 0.86 ? blend(town, 0xffd98a, d.lamps * 0.85) : (y - Math.floor(top)) % 2 === 0 && hash(Math.floor(x / 3), y) > 0.4 ? roof : town);
  const stone = s.tone(0x1a1630, 0x8c7684, 0xa9a394, 0x2c1a36), lit = s.tone(0x2a2444, 0xffd0b8, 0xe9e5d9, 0x9a5462), lead = s.tone(0x100e24, 0x5c5874, 0x66727e, 0x1e1230);
  const dome = (cx: number, base: number, ry: number, wide: number): void => {
    for (let y = Math.floor(base - ry); y < base; y++) {
      const half = Math.sqrt(Math.max(0, 1 - ((base - y - 0.5) / ry) ** 2)) * ry * wide;
      for (let x = Math.ceil(cx - half); x <= cx + half; x++) {
        const across = (x - cx) / Math.max(1, half) * (d.progress > 0 ? 1 : -1), up = (base - y) / ry;
        const c = blend(blend(lead, lit, clamp(0.35 + across * 0.5 + up * 0.25) * d.light * 0.8), 0xffc070, d.lamps * 0.45 * (1 - up) * (1 - Math.abs(across) * 0.5));
        r.set(x, y, Math.abs(x - cx) > half - 1 ? blend(c, 0x000000, 0.25) : c);
      }
    }
  };
  const mosque = (cx: number, size: number, spires: readonly number[]): void => {
    const ry = H * 0.2 * size, body = Math.round(water - H * 0.13 * size);
    for (const at of spires) {
      const x = Math.round(cx + at * ry * 2), top = Math.round(water - H * 0.6 * size);
      for (let y = top; y < water; y++) { r.set(x, y, blend(stone, lit, 0.5 * d.light)); r.set(x + 1, y, stone); }
      for (const ring of [0.28, 0.5]) { const y = Math.round(top + (water - top) * ring); for (let dx = -1; dx <= 2; dx++) r.set(x + dx, y, blend(lit, 0xffd98a, d.lamps * 0.7)); }
      r.set(x, top - 1, lead); r.set(x, top - 2, lead); lamp(s, x, top - 3, 0xffd23a, d.lamps);
    }
    for (const [at, scale] of [[-1.3, 0.42], [1.3, 0.42], [-0.8, 0.62], [0.8, 0.62]] as const) dome(cx + at * ry * 2, body + 1, ry * scale, 2.6);
    for (let x = Math.round(cx - ry * 3.4); x <= cx + ry * 3.4; x++) for (let y = body; y < water; y++) r.set(x, y, (x + 400) % 4 === 0 && y > body ? blend(0x14101c, 0xffd98a, 0.1 + 0.9 * d.lamps) : y === body ? lit : blend(stone, lit, d.light * 0.4 * (x < cx === d.progress < 0 ? 1 : 0.2)));
    dome(cx, body, ry, 2.5);
    r.set(Math.round(cx), Math.floor(body - ry) - 1, 0xffd23a);
  };
  // Galata on its hill to the left, a second mosque far off, and the great one in the middle.
  const gx = Math.round(W * 0.1), gt = Math.round(water - H * 0.42);
  for (let dx = -2; dx <= 2; dx++) for (let y = gt; y < water - H * 0.1; y++) r.set(gx + dx, y, dx > 0 ? blend(stone, 0x000000, 0.22) : y === gt + 1 ? blend(stone, 0xffd98a, d.lamps) : stone);
  for (let up = 0; up < 3; up++) for (let dx = -2 + up; dx <= 2 - up; dx++) r.set(gx + dx, gt - 1 - up, lead);
  mosque(W * 0.82, 0.55, [-1.5, 1.5]);
  mosque(W * 0.45, 1, [-2.1, -1.6, 1.6, 2.1]);
  waters(s, water, s.tone(0x0a0c22, 0x5a6a94, 0x3a7a9c, 0x5a3a62), s.tone(0x04050e, 0x24345c, 0x184a6c, 0x1c1638), lights, 0.62);
  ferry(s, fract(t * 0.012 + 0.6) * (W + 60) - 30, water + Math.max(2, Math.round((H - water) * 0.5)), 1, s.tone(0x14141c, 0x3a3a48, 0x2c3440, 0x1c1228), s.tone(0xa8a090, 0xf2e6d8, 0xf6f2ea, 0xf0c8a8), 10);
  birds(s, 7, 0.14, s.tone(0x000000, 0x2a2a3a, 0xf4f4f8, 0x1c1228), 9);
});

// Seattle under its own weather: the Needle, the mountain when the cloud lets it through, a ferry on the Sound, and drizzle.
const seattleDrizzle = live(47.61, -122.33, s => {
  const {r, W, H, t, d} = s;
  const water = Math.round(H * 0.8), k = Math.max(1, W / 160);
  const sky = heavens(s, water, [0x080b14, 0x121a28, 0x242e3c], [0x485468, 0x7a8696, 0xbcb6b2], [0x64768c, 0x8c9cac, 0xbfc9d0], [0x364256, 0x6a667c, 0xb48c86]);
  const lights = celestial(s, water, [0.9, 0.2]);
  // The mountain: snow above, rock below, mostly lost in the grey.
  const snow = s.tone(0x4a5670, 0xf0d8d0, 0xf2f5f8, 0xe8b8a8), rock = s.tone(0x141a26, 0x5a6478, 0x64748a, 0x4a4660);
  ridge(s, water, x => H * 0.52 * Math.max(0, 1 - Math.abs(x - W * 0.78) / (W * 0.21)) ** 1.25 * (0.92 + 0.16 * noise(x * 0.07, 3)), (x, y, top) => blend(y - top < H * (0.1 + 0.08 * noise(x * 0.15, 4)) ? snow : rock, sky(y), 0.45));
  clouds(s, water, 0.6, 19, s.tone(0x1c2432, 0xc9c0c0, 0xdde3e8, 0xc0a8a8), s.tone(0x0a0e16, 0x66707e, 0x7c8896, 0x54505e));
  const firs = s.tone(0x060a0c, 0x1c2c2c, 0x1f3a30, 0x141c24);
  ridge(s, water, x => H * (0.08 + 0.04 * noise(x * 0.03, 7)) + (x % 4 < 2 ? 1 : 0) * hash(Math.floor(x / 4), 2) * 1.6, (_, y) => blend(firs, sky(y), 0.15));
  const face = s.tone(0x0e1420, 0x4a5466, 0x566474, 0x30303e), side = s.tone(0x0e1420, 0x8c8c98, 0x8e9aa6, 0x6a5a66), glass = s.tone(0x05080e, 0xb8b4b8, 0xaab8c4, 0x9a8088);
  towers(s, sky, water, 23, W * 0.38, W * 0.72, 0.14, 0.46, {face, side, glass, lamps: WARM, share: 0.7});
  landmark(s, W * 0.55, water, H * 0.58, v => (v < 0.06 ? 2 : 5) * k, s.tone(0x06080e, 0x24283a, 0x1c2230, 0x181822), glass, 0.5);
  // The Needle: a saucer on an hourglass of legs.
  const cx = Math.round(W * 0.26), top = Math.round(H * 0.1), steel = s.tone(0x8088a0, 0xf0e0d8, 0xeef0f2, 0xe0c0b8);
  for (let y = top; y < water; y++) {
    const v = (y - top) / (water - top), saucer = v > 0.1 && v < 0.2, half = v < 0.1 ? 0 : saucer ? (7 - Math.abs(v - 0.14) * 90) * k : (1 + (v - 0.38) ** 2 * 11) * k;
    for (let dx = -Math.round(half); dx <= Math.round(half); dx++) {
      if (saucer) r.set(cx + dx, y, Math.abs(v - 0.14) < 0.02 ? blend(0x2a3444, 0xffe9a0, 0.2 + 0.8 * d.lamps) : steel);
      else if (Math.abs(dx) >= Math.round(half) - 1 || dx === 0 || v < 0.1) r.set(cx + dx, y, blend(steel, 0x000000, dx > 0 ? 0.2 : 0));
    }
  }
  beacon(s, cx, top - 1);
  waters(s, water, s.tone(0x0a0e14, 0x4a5868, 0x4c6272, 0x3c3c4c), s.tone(0x04060a, 0x242e3c, 0x26363e, 0x1c1c28), lights, 0.6);
  ferry(s, fract(t * 0.01 + 0.4) * (W + 60) - 30, water + Math.max(1, Math.round((H - water) * 0.4)), 1, s.tone(0x0c2a1c, 0x1f5a44, 0x1f6a4a, 0x174034), s.tone(0xa8a8a0, 0xe8e4dc, 0xf4f4f0, 0xe0c8c0), 10);
  rainfall(s, 0.7, s.tone(0x8a96aa, 0xd0d4dc, 0xe4e8ee, 0xc8c0c8), 0.35);
});

// Chicago in the snow: the elevated train rattling round the Loop, steam from the vents, and the lake wind driving the flakes sideways.
const chicagoSnow = live(41.88, -87.63, s => {
  const {r, W, H, t, d} = s;
  const base = Math.round(H * 0.84), k = Math.max(1, W / 160);
  const sky = heavens(s, base, [0x080e1e, 0x1a2240, 0x3a4468], [0x56608a, 0xb09aa8, 0xf0d2ba], [0x8494b4, 0xb2bed2, 0xe0e6f0], [0x38386a, 0x8a5a7c, 0xe89a7c]);
  celestial(s, base, [0.88, 0.2]);
  clouds(s, base, 0.5, 23, s.tone(0x283250, 0xf0d4cc, 0xf6f8fb, 0xe0b0a8), s.tone(0x10162a, 0x8a84a0, 0xaab6ca, 0x6a5478));
  const white = s.tone(0x8a96b8, 0xfbe6dc, 0xf7f9fc, 0xf0c8c0);
  const face = s.tone(0x121828, 0x474e6c, 0x3f4c62, 0x312c46), side = s.tone(0x121828, 0xb4969a, 0x71839b, 0x855560), glass = s.tone(0x06080f, 0xf0c8b8, 0xb5cbe1, 0xe89a80);
  towers(s, sky, base, 210, -4, W, 0.3, 0.6, {face, side, glass, lamps: WARM, share: 0.5, haze: 0.48, cap: blend(white, sky(base * 0.5), 0.4)}, [6, 12]);
  towers(s, sky, base, 420, -4, W, 0.2, 0.5, {face, side, glass, lamps: WARM, share: 0.75, cap: white});
  const black = s.tone(0x080a12, 0x2c2c40, 0x262c38, 0x1c1826);
  // Willis: a bundle of black tubes stepping back, with two masts.
  landmark(s, W * 0.3, base, H * 0.66, v => (v < 0.18 ? 2 : v < 0.4 ? 4 : v < 0.6 ? 6 : 8) * k, black, glass, 0.55);
  for (const dx of [-1, 1]) { for (let y = Math.round(base - H * 0.76); y < base - H * 0.66; y++) r.set(Math.round(W * 0.3) + dx * Math.round(k), y, white); beacon(s, W * 0.3 + dx * Math.round(k), base - H * 0.76 - 1, dx * 0.25); }
  // Hancock: a dark taper laced with crossed braces.
  landmark(s, W * 0.7, base, H * 0.58, v => (3 + v * 4) * k, black, glass, 0.6, (dx, _, y, c) => (Math.abs(dx) * 0.5 + y) % 5 < 1 ? blend(c, s.tone(0x2a3044, 0x8a8a9c, 0x7a8696, 0x5a4a5c), 0.8) : c);
  for (const dx of [-1, 1]) { for (let y = Math.round(base - H * 0.68); y < base - H * 0.58; y++) r.set(Math.round(W * 0.7) + dx * Math.round(k), y, white); beacon(s, W * 0.7 + dx * Math.round(k), base - H * 0.68 - 1, 0.5 + dx * 0.25); }
  // The L: riveted steel on trestles, snow lying along the top of the girder.
  const rail = base - Math.max(3, Math.round(H * 0.2)), iron = s.tone(0x120e0c, 0x3a2c28, 0x3c302a, 0x2a1c1c);
  for (let x = 0; x < W; x++) {
    r.set(x, rail, iron); r.set(x, rail - 1, white);
    const bay = x % 32;
    if (bay < 2) for (let y = rail + 1; y < base; y++) r.set(x, y, iron);
    else if (bay < 6) r.set(x, rail + bay - 1, iron);
    else if (bay > 27) r.set(x, rail + 33 - bay, iron);
  }
  const tx = Math.round(W + 40 - (t * 30) % (W + 150));
  for (let car = 0; car < 3; car++) for (let dx = 0; dx < 26; dx++) for (let dy = 2; dy < 5; dy++) {
    const pane = dy === 3 && dx % 5 > 0 && dx % 5 < 4 && dx > 1 && dx < 24;
    r.set(tx + car * 28 + dx, rail - dy, dy === 4 ? white : pane ? blend(0x2c3848, 0xffe9a0, 0.3 + 0.7 * d.lamps) : s.tone(0x4a5060, 0xa8a6ac, 0xb9bec6, 0x8a808c));
  }
  if (Math.floor(t * 9) % 3 === 0) lamp(s, tx + 3, rail, 0x8fd0ff, 0.9);
  lamp(s, tx - 1, rail - 3, 0xfff3c0, 0.5 + 0.5 * d.lamps);
  for (let vent = 0; vent < 3; vent++) for (let puff = 0; puff < 14; puff++) {
    const age = fract(t * 0.25 + puff / 14 + vent * 0.3), x = W * (0.16 + vent * 0.33) + age * 18 + Math.sin(age * 8 + vent) * 4, y = base - 1 - age * H * 0.3;
    for (let dx = -2; dx <= 2; dx++) r.mix(Math.round(x) + dx, Math.round(y), 0xffffff, 0.45 * (1 - age) * (1 - Math.abs(dx) / 3));
  }
  const drift = s.tone(0x3a4668, 0xe8d0cc, 0xdfe7f2, 0xd8a8a8);
  for (let x = 0; x < W; x++) r.column(x, base - 0.4 - noise(x * 0.04, 3) * 1.8, H, white);
  for (let x = 0; x < W; x++) for (let y = base + 1; y < H; y++) r.mix(x, y, drift, clamp((y - base) / Math.max(1, H - base)) * 0.8 + 0.25 * noise(x * 0.05, y, 5));
  for (let post = 0; post < W / 26; post++) { const x = post * 26 + 9; for (let y = base - 4; y < base; y++) r.set(x, y, iron); lamp(s, x, base - 5, 0xffd98a, 0.2 + 0.8 * d.lamps); if (d.lamps > 0.2) for (let dx = -5; dx <= 5; dx++) r.add(x + dx, base, 0xffb060, d.lamps * 0.3 * (1 - Math.abs(dx) / 6)); }
  snowfall(s, 1, 1.2);
});

const CAMEL = ['          ## ', '   ##    ##  ', '  ####   ##  ', ' ##########  ', ' #########   ', ' ##     ##   ', ' #      #    '] as const;
// Giza: three pyramids with one face to the sun, dunes in the foreground, and a caravan crossing in front of them.
const cairo = live(29.98, 31.13, s => {
  const {r, W, H, t, d} = s;
  const ground = Math.round(H * 0.78);
  heavens(s, ground, [0x040618, 0x101440, 0x2a2a60], [0x4a4c8c, 0xd08c8c, 0xffdaa2], [0x3486d6, 0x8ac2ec, 0xf0e6c8], [0x3a2a6a, 0xc0507a, 0xffa24a]);
  const lights = celestial(s, ground, [0.84, 0.2], -0.34);
  clouds(s, ground, 0.2, 29);
  const litFace = s.tone(0x3c3654, 0xeab28a, 0xe9c98b, 0xea9c5c), shadeFace = s.tone(0x1c1a34, 0x8c6c72, 0xa98950, 0x6c3c3c);
  for (const [at, size] of [[0.9, 0.24], [0.74, 0.44], [0.5, 0.6]] as const) {
    const ax = W * at, tall = H * size;
    for (let y = Math.floor(ground - tall); y < ground + 2; y++) {
      const v = clamp((y + 0.5 - (ground - tall)) / tall), half = v * tall * 2.1, edge = ax + v * tall * 0.7;
      for (let x = Math.ceil(ax - half); x <= ax + half; x++) {
        const sunny = x < edge === lights.sunX < ax, course = y % 2 ? 0.07 : 0, cover = clamp(half - Math.abs(x - ax) + 0.5);
        r.mix(x, y, blend(blend(sunny ? litFace : shadeFace, 0x000000, course + 0.1 * noise(x * 0.3, y * 2, 3)), 0xffb060, d.lamps * 0.3 * v ** 3), cover);
      }
    }
  }
  // Sand: a far flat, then two lines of dunes with the wind's ripple on them.
  const sandA = s.tone(0x1c1830, 0xd8a078, 0xe2b565, 0xc87a44), sandB = s.tone(0x0e0c1c, 0x8c5c50, 0xa87a3a, 0x7a3c2c);
  for (let x = 0; x < W; x++) for (let y = ground; y < H; y++) r.set(x, y, blend(sandA, sandB, 0.25 + 0.2 * noise(x * 0.03, y * 0.8, 7)));
  const crest = (x: number, layer: number): number => ground + 1 + layer * (H - ground) * 0.4 - (Math.sin(x * 0.02 + layer * 2.3) + 0.6 * Math.sin(x * 0.045 + layer)) * H * 0.035;
  for (let layer = 0; layer < 2; layer++) for (let x = 0; x < W; x++) {
    const top = crest(x, layer), slope = crest(x + 3, layer) - top;
    for (let y = Math.ceil(top); y < H; y++) r.set(x, y, blend(blend(sandA, sandB, clamp(0.35 + slope * (lights.sunX < W / 2 ? -1.6 : 1.6) + (y - top) * 0.06 + layer * 0.12)), 0x000000, noise(x * 0.25 + y, y * 1.5, 8) > 0.7 ? 0.08 : 0));
    r.plot(x, top - 0.5, blend(sandA, 0xffffff, 0.25), 0.6);
  }
  const ink = s.tone(0x06050c, 0x3a2420, 0x4a3018, 0x2a1410);
  for (let camel = 0; camel < 5; camel++) {
    const x = Math.round((t * 1.6 + camel * 19) % (W + 110)) - 100 + camel * 2, y = Math.round(crest(x + 6, 0)) - 6, stride = Math.floor(t * 2.5 + camel) % 2;
    CAMEL.forEach((row, dy) => { for (let dx = 0; dx < row.length; dx++) if (row[dx] === '#') r.set(x + dx + (dy === 6 && stride ? (dx < 5 ? 1 : -1) : 0), y + dy, ink); });
  }
  // Palms round a well on the left, and a fire once the light goes.
  const frond = s.tone(0x06100c, 0x2c4a30, 0x2f6a34, 0x1c2c24);
  for (let palm = 0; palm < 3; palm++) {
    const x = Math.round(W * (0.05 + palm * 0.045)), foot = Math.round(crest(x, 1)) + 1, top = foot - Math.max(4, Math.round(H * (0.3 - palm * 0.04)));
    for (let y = top; y < foot; y++) r.set(x + Math.round(Math.sin((y - top) * 0.25) * 1.5), y, ink);
    for (let leaf = 0; leaf < 7; leaf++) { const a = Math.PI * (1.08 + leaf / 6 * 0.84) + Math.sin(t * 0.5 + palm + leaf) * 0.05; for (let step = 0; step < 5; step += 0.5) r.plot(Math.round(x + Math.cos(a) * step * 2.2), top + Math.sin(a) * step * 0.9 + (step / 5) ** 2 * 2.2, frond); }
  }
  if (d.lamps > 0.2) { const fx = Math.round(W * 0.2), fy = Math.round(crest(fx, 1)); for (let up = 0; up < 3; up++) for (let dx = -2 + up; dx <= 2 - up; dx++) r.mix(fx + dx + Math.round((noise(t * 4, up, 3) - 0.5) * 2), fy - up, up ? 0xffc94d : 0xff7a1a, d.lamps); for (let dx = -12; dx <= 12; dx++) r.add(fx + dx, fy + 1, 0xff9a3a, d.lamps * 0.35 * (1 - Math.abs(dx) / 13) * (0.7 + 0.3 * noise(t * 5, 1, 2))); }
  birds(s, 3, 0.2, ink, 11);
});

// A light on a headland that keeps the listener's own hours: a quiet sea by day, weather building through the evening, a full gale by night.
const lighthouse = live(42, 'local', s => {
  const {r, W, H, t, d} = s;
  const storm = d.morning ? smooth((2 - d.altitude) / 10) : smooth((24 - d.altitude) / 30);
  const water = Math.round(H * 0.7), slate = s.tone(0x05070e, 0x39424f, 0x47525f, 0x292a39);
  const veil = (stops: readonly [number, number, number]): [number, number, number] => [blend(stops[0], slate, storm * 0.85), blend(stops[1], slate, storm * 0.8), blend(stops[2], blend(slate, 0x8a94a4, 0.25 * d.light), storm * 0.7)];
  heavens(s, water, veil(NIGHT), veil(DAWN), veil(DAY), veil(DUSK));
  const lights = celestial(s, water, [0.8, 0.22]);
  lights.sun *= 1 - storm;
  clouds(s, water, 0.3 + 0.42 * storm, 31, blend(s.tone(0x232a44, 0xffc9b4, 0xffffff, 0xffa37a), slate, storm * 0.6), blend(s.tone(0x0c1020, 0x8f6f92, 0xb9c8dc, 0x6f4a72), 0x06080e, storm * 0.8));
  const strike = Math.floor(t / 4.3), since = t - strike * 4.3, flash = storm > 0.55 && hash(strike, 1) > 0.4 ? Math.max(0, 1 - since * 3.5) * (fract(since * 9) < 0.6 ? 1 : 0.35) * storm : 0;
  if (flash > 0) {
    for (let y = 0; y < water; y++) for (let x = 0; x < W; x++) r.add(x, y, 0xc8d4ff, flash * 0.45);
    let bx = W * (0.45 + 0.5 * hash(strike, 2));
    if (flash > 0.25) for (let y = 0; y < water; y++) { bx += (hash(strike * 7 + y, 3) - 0.5) * 5; r.set(Math.round(bx), y, 0xffffff); r.mix(Math.round(bx) + 1, y, 0xffffff, 0.5); }
  }
  // The beam: two arms of light turning through whatever is in the air.
  const lx = Math.round(W * 0.27), k = Math.max(1, W / 160), headland = (x: number): number => H * 0.2 * Math.max(0, 1 - Math.abs(x - lx) / (W * 0.27)) ** 0.7 * (0.85 + 0.3 * noise(x * 0.06, 4));
  const foot = Math.round(water - headland(lx)), tall = Math.max(4, Math.round(H * 0.44)), lampY = foot - tall - 1, sweep = t * 0.8;
  if (d.lamps > 0.05) for (let y = 0; y < water; y++) for (let x = 0; x < W; x++) {
    const dist = Math.hypot((x - lx) / 2, y - lampY), angle = Math.atan2(y - lampY, (x - lx) / 2);
    for (const arm of [0, Math.PI]) {
      const off = Math.abs(((angle - Math.sin(sweep) * 0.55 - arm + Math.PI * 5) % TAU) - Math.PI);
      if (off < 0.1 && dist > 1.5) r.add(x, y, 0xfff3b0, d.lamps * (0.3 + 0.35 * storm) * Math.abs(Math.cos(sweep)) ** 0.5 * (1 - off / 0.1) * clamp(1.3 - dist / (W * 0.4)));
    }
  }
  waters(s, water, blend(s.tone(0x0a1220, 0x5a6a94, 0x2f7aa8, 0x5a3a62), 0x1c3a52, storm * 0.7), blend(s.tone(0x04060c, 0x24345c, 0x134a74, 0x1a1436), 0x070c14, storm * 0.8), lights, 0.5, 1 + storm * 1.5);
  // Swell: long lines by day; by night they stand up, break, and run white.
  for (let y = water; y < H; y++) for (let x = 0; x < W; x++) {
    const reach = (y - water) / Math.max(1, H - water), pace = 0.6 + 1.6 * storm;
    const swell = Math.sin(x * 0.035 * (1.6 - reach) + t * pace + y * 0.9) + Math.sin(x * 0.014 - t * pace * 0.6 + y * 0.45) + (noise(x * 0.06 + t * pace, y * 0.8, 9) - 0.5) * 1.4 * storm;
    const lip = swell - (1.72 - 0.5 * storm);
    if (lip > 0) r.mix(x, y, 0xe6f0f8, clamp(lip * 5) * clamp(1.6 - lip * (3.2 - 1.6 * storm)) * (0.35 + 0.55 * storm) + flash * 0.15);
    else if (swell < -1.2) r.mix(x, y, 0x02040a, 0.25 * storm);
  }
  // The headland, the tower in its bands, the gallery and the lantern, and the keeper's house beside it.
  const rock = s.tone(0x0c0a0e, 0x5c4c4a, 0x6c645a, 0x3c2c2e), turf = blend(s.tone(0x0a100c, 0x4a6a48, 0x4f8a48, 0x2c3c2c), rock, storm * 0.5);
  for (let x = 0; x < W * 0.56; x++) { const top = water - headland(x); if (headland(x) > 0.2) for (let y = Math.floor(top); y < water + 2; y++) r.mix(x, y, y < top + 1.2 ? turf : blend(rock, 0x000000, 0.3 * noise(x * 0.2, y * 0.9, 5)), y === Math.floor(top) ? 1 - (top - Math.floor(top)) : 1); }
  const red = s.tone(0x5a1418, 0xe04a3a, 0xd8281e, 0xc0281e), paint = s.tone(0x7a80a0, 0xffe6d8, 0xf6f6f2, 0xf0c4b0);
  for (let y = foot - tall; y < foot; y++) {
    const v = (y - (foot - tall)) / tall, half = Math.round((1.6 + v * 2.4) * k);
    for (let dx = -half; dx <= half; dx++) r.set(lx + dx, y, blend(Math.floor(v * 5) % 2 ? red : paint, 0x000000, dx > half * 0.3 ? 0.3 : dx < -half * 0.5 ? 0 : 0.1));
    if (Math.floor(v * 5) === 2 && Math.floor((v * 5 % 1) * 3) === 1) r.set(lx, y, blend(0x1c2430, 0xffd98a, d.lamps));
  }
  const iron = s.tone(0x06060a, 0x1c1c26, 0x1c2028, 0x140e16), glassHalf = Math.round(1.4 * k);
  for (let dx = -Math.round(3 * k); dx <= Math.round(3 * k); dx++) r.set(lx + dx, foot - tall, iron);
  for (let dx = -glassHalf; dx <= glassHalf; dx++) { r.set(lx + dx, lampY, blend(blend(0x8ab0c8, 0x1c2430, d.night), 0xfff3b0, d.lamps)); r.set(lx + dx, lampY - 1, iron); }
  r.set(lx, lampY - 2, iron);
  if (d.lamps > 0.05) for (let dx = -6; dx <= 6; dx++) r.add(lx + dx, lampY, 0xfff3b0, d.lamps * 0.5 * (1 - Math.abs(dx) / 7));
  const hx = lx + Math.round(7 * k), hw = Math.round(9 * k), hf = Math.round(water - headland(hx + hw / 2));
  for (let dx = 0; dx < hw; dx++) {
    for (let y = hf - 2; y < hf + 1; y++) r.set(hx + dx, y, dx === 2 || dx === hw - 3 ? blend(0x1c2430, 0xffd98a, 0.15 + 0.85 * d.lamps) : paint);
    const pitch = Math.round((1 - Math.abs(dx / (hw - 1) * 2 - 1)) * 1.5);
    for (let up = 0; up <= pitch; up++) r.set(hx + dx, hf - 3 - up, blend(red, 0x000000, 0.25));
  }
  // Spray where the sea meets the rock.
  if (storm > 0.3) for (let burst = 0; burst < 3; burst++) {
    const beat = t * 0.45 + burst * 0.37, age = fract(beat), bx = W * (0.5 + 0.04 * burst + 0.02 * hash(Math.floor(beat), burst));
    for (let drop = 0; drop < 40 * storm; drop++) {
      const a = -Math.PI * (0.2 + 0.6 * hash(drop, burst)), speed = (0.5 + hash(drop, 7)) * H * 0.5 * storm, x = bx + Math.cos(a) * speed * age * 2, y = water + 1 + Math.sin(a) * speed * age + age * age * H * 0.5;
      r.mix(Math.round(x), Math.round(y), 0xffffff, (1 - age) * 0.8);
    }
  }
  if (storm > 0.25) rainfall(s, (storm - 0.25) * 1.9, s.tone(0x93a0bd, 0xc8d0dc, 0xd4dce6, 0xb9c0d0), 0.9);
  if (storm < 0.5) { birds(s, 4, 0.2, s.tone(0x000000, 0x2a2a3a, 0xf4f4f8, 0x1a1020), 13); sailboat(s, W * 0.78 + Math.sin(t * 0.05) * W * 0.06, water + Math.max(1, Math.round((H - water) * 0.3)), 1, s.tone(0x10141e, 0x2a3040, 0x24303c, 0x1a1420), s.tone(0x8088a8, 0xffe8d8, 0xffffff, 0xffc8a8)); }
});

export const liveSceneBuilders = {
  'sydney-harbor': sydneyHarbor, 'pier-lights': pierLights, 'manhattan-harbor': manhattanHarbor, 'hong-kong-harbor': hongKongHarbor,
  santorini, 'istanbul-dusk': istanbul, 'seattle-drizzle': seattleDrizzle, 'chicago-snow': chicagoSnow, cairo, lighthouse
};
