import {TAU, band, clamp, fract, grid, hash, kick, noise, seconds, smooth, textPixel, tri, type Builder, type Grid} from './cell-canvas.js';
import {along, blend, glowOn, raster, rgb, type Raster} from './fine-canvas.js';

// Scenes and panels redrawn on the fine raster: four pixels to a cell, half a cell wide, so widths are written at twice their height.
type Stage = {g: Grid; r: Raster; W: number; H: number; t: number; accent: number; hue(turn: number): number};
const fine = (draw: (s: Stage) => void, labels?: (g: Grid, t: number, mono: boolean) => void): Builder => (pulse, width, height, theme) => {
  const g = grid(width, height, theme), r = raster(g, theme === 'mono'), fans: number[] = [];
  const hue = (turn: number): number => fans[Math.round(clamp(turn * 0.5 + 0.5) * 32)] ??= rgb(g.paint.fan(Math.round(clamp(turn * 0.5 + 0.5) * 32) / 16 - 1));
  draw({g, r, W: r.w, H: r.h, t: seconds(pulse), accent: rgb(g.paint.accent), hue});
  r.flush();
  labels?.(g, seconds(pulse), theme === 'mono');
  return g.finish();
};
const fill = (s: Stage, paint: (x: number, y: number) => number): void => { for (let y = 0; y < s.H; y++) for (let x = 0; x < s.W; x++) s.r.set(x, y, paint(x, y)); };
/** Block lettering; each font pixel is `size` rows tall and `wide` pixels across (twice `size` for square letters). */
const letters = (s: Stage, text: string, left: number, top: number, size: number, paint: (x: number, y: number) => number | undefined, wide = size * 2): void => {
  for (let y = 0; y < 5 * size; y++) for (let x = 0; x < (text.length * 6 - 1) * wide; x++) {
    if (!textPixel(text, Math.floor(x / wide), Math.floor(y / size))) continue;
    const c = paint(x, y);
    if (c !== undefined) s.r.set(Math.round(left) + x, Math.round(top) + y, c);
  }
};
const BLACK = 0x05060a;

// A pond from above: koi turning lazily under the lily pads, each a tapering body that bends along the path its head has taken.
const koiPond = fine(s => {
  const {r, W, H, t} = s;
  fill(s, (x, y) => {
    const depth = noise(x * 0.025 + t * 0.03, y * 0.1, 1) * 0.7 + noise(x * 0.07 - t * 0.05, y * 0.3 + t * 0.04, 2) * 0.3;
    // Caustics: thin bright seams where two drifting sheets of ripple cross.
    const seam = Math.abs(noise(x * 0.06 + t * 0.12, y * 0.24, 4) - noise(x * 0.05 - t * 0.1, y * 0.2 + t * 0.07, 5));
    return blend(blend(0x08262c, 0x145450, depth), 0x7fd8c8, seam < 0.03 ? 0.28 * (1 - seam / 0.03) : 0);
  });
  for (let pebble = 0; pebble < W * H / 160; pebble++) r.mix(Math.floor(hash(pebble, 21) * W), Math.floor(hash(pebble, 22) * H), hash(pebble, 23) > 0.5 ? 0x2a4a44 : 0x06181c, 0.5);
  const coats = [[0xf6f1e7, 0xff6a1a, 0xf6f1e7], [0xff7a1a, 0xf6f1e7, 0xff7a1a], [0xf6f1e7, 0x16130f, 0xe0281e], [0xffc22a, 0xff7a1a, 0xffc22a], [0xf6f1e7, 0xe0281e, 0xf6f1e7], [0x1c1a18, 0xff8a1a, 0xf6f1e7]] as const;
  const shoal = Math.max(3, Math.round(W * H / 900)), joints = 15;
  for (let pass = 0; pass < 2; pass++) for (let fish = 0; fish < shoal; fish++) {
    const pace = 0.1 + 0.07 * hash(fish, 1), size = Math.max(1, H * (0.06 + 0.035 * hash(fish, 2))), coat = coats[fish % coats.length]!;
    const at = (when: number): [number, number] => [
      W * (0.5 + 0.46 * Math.sin(when * pace + fish * 2.1) * Math.cos(when * pace * 0.37 + fish)),
      H * (0.5 + 0.4 * Math.sin(when * pace * 1.31 + fish * 1.3))
    ];
    // Joints are spaced by distance swum, not by time, so a fish keeps its length through a slow turn.
    const spine: {x: number; y: number; heading: number}[] = [], gap = size * 0.62;
    let [lastX, lastY] = at(t), swum = gap;
    for (let back = 1; back < 900 && spine.length < joints + 6; back++) {
      const [x, y] = at(t - back * 0.04), step = Math.hypot((x - lastX) / 2, y - lastY);
      swum += step;
      if (swum >= gap) {
        swum -= gap;
        const joint = spine.length, heading = Math.atan2(lastY - y, (lastX - x) / 2), wag = Math.sin(t * 2.6 + fish - joint * 0.36) * size * 0.45 * (joint / joints) ** 1.5;
        spine.push({x: x - Math.sin(heading) * wag * 2, y: y + Math.cos(heading) * wag, heading});
      }
      lastX = x; lastY = y;
    }
    if (spine.length < joints + 6) continue;
    if (pass === 0) { for (let joint = joints; joint >= 0; joint -= 2) r.disc(spine[joint]!.x + size * 2, spine[joint]!.y + size * 0.9, size * (joint < 6 ? 0.9 : 1 - joint / joints * 0.75), () => 0x021014, 0.3); continue; }
    // Tail and fins first: thin, pale, and see-through.
    for (let ray = 0; ray < 5; ray++) { const p = spine[joints + ray]!, spread = (ray + 0.5) * size * 0.26; for (const side of [-1, 0, 1]) r.disc(p.x - Math.sin(p.heading) * spread * 2 * side, p.y + Math.cos(p.heading) * spread * side, Math.max(0.6, size * 0.32), () => blend(coat[0], 0xffffff, 0.3), 0.4 - ray * 0.05); }
    for (const side of [-1, 1]) { const p = spine[5]!, sweep = 1.25 + 0.15 * Math.sin(t * 2 + fish); r.disc(p.x - Math.sin(p.heading) * size * sweep * 2 * side, p.y + Math.cos(p.heading) * size * sweep * side, Math.max(0.6, size * 0.38), () => blend(coat[0], 0xffffff, 0.3), 0.4); }
    for (let joint = joints; joint >= 0; joint--) {
      const u = joint / joints, girth = size * (u < 0.2 ? 0.72 + 1.4 * u : 1 - ((u - 0.2) / 0.8) ** 1.4 * 0.82), p = spine[joint]!;
      const patch = noise(u * 4.5 + fish * 9.1, fish * 3.3, 7), tint = patch > 0.62 ? coat[1] : patch < 0.3 ? coat[2] : coat[0];
      r.disc(p.x, p.y, Math.max(0.55, girth), dist => blend(blend(tint, 0xffffff, 0.22 * (1 - dist)), 0x000000, 0.28 * dist * dist));
    }
    const head = spine[0]!;
    for (const side of [-1, 1]) r.set(Math.round(head.x - Math.sin(head.heading) * size * 1.1 * side), Math.round(head.y + Math.cos(head.heading) * size * 0.55 * side), 0x16130f);
  }
  for (let ring = 0; ring < 3; ring++) {
    const beat = t * 0.16 + ring * 0.37, age = fract(beat), cx = hash(Math.floor(beat), ring + 30) * W, cy = hash(Math.floor(beat), ring + 40) * H, rad = age * H * 0.3;
    for (let i = 0; i < 240; i++) { const a = i / 240 * TAU; r.plot(Math.round(cx + Math.cos(a) * rad * 2), cy + Math.sin(a) * rad, 0xbff0e6, 0.22 * (1 - age) ** 1.5); }
  }
  for (let pad = 0; pad < Math.max(3, Math.round(W / 26)); pad++) {
    const x = hash(pad, 5) * W + Math.sin(t * 0.1 + pad) * 3, y = hash(pad, 6) * H + Math.cos(t * 0.08 + pad * 2) * 0.6, ry = Math.max(1.6, H * (0.07 + 0.05 * hash(pad, 7))), notch = hash(pad, 8) * TAU;
    r.disc(x + 2, y + 1, ry, () => 0x021014, 0.3);
    r.disc(x, y, ry, (dist, px, py) => {
      const a = Math.atan2(py + 0.5 - y, (px + 0.5 - x) / 2), gap = Math.abs(((a - notch + Math.PI * 3) % TAU) - Math.PI);
      if (gap < 0.22 && dist > 0.15) return r.get(px, py);
      const vein = Math.abs(((a - notch) * 7 / TAU % 1 + 1) % 1 - 0.5) < 0.08 && dist > 0.2;
      return blend(blend(0x3a9a48, 0x1c5c2c, dist), 0x8fd87a, vein ? 0.35 : dist > 0.86 ? 0.3 : 0);
    });
    if (hash(pad, 9) > 0.5) { for (let petal = 0; petal < 6; petal++) { const a = petal / 6 * TAU + pad; r.disc(x + Math.cos(a) * ry * 0.7, y + Math.sin(a) * ry * 0.35, Math.max(0.7, ry * 0.3), dist => blend(0xfff0f6, 0xff7ab0, dist)); } r.disc(x, y, Math.max(0.5, ry * 0.2), () => 0xffd23a); }
  }
});

// Driving at night: the road unrolling out of the dark, lamps and oncoming lights swelling past, a town glowing where the road meets the sky.
const nightDrive = fine(s => {
  const {r, W, H, t} = s;
  const horizon = Math.round(H * 0.38), bottom = H, bend = Math.sin(t * 0.17) * 0.5 + Math.sin(t * 0.071 + 1) * 0.3, speed = 9;
  const sky = [0x02030c, 0x0a1030, 0x2a1c52, 0x7a2c5c] as const;
  for (let y = 0; y < horizon; y++) { const c = along(sky, (y / horizon) ** 1.5); for (let x = 0; x < W; x++) r.set(x, y, c); }
  for (let star = 0; star < W * horizon / 60; star++) { const y = Math.floor(hash(star, 2) ** 1.6 * horizon * 0.85); r.mix(Math.floor(((hash(star, 1) * W - bend * 30) % W + W) % W), y, 0xffffff, (0.25 + 0.6 * tri(t * 0.2 * (0.5 + hash(star, 3)) + hash(star, 4))) * (1 - y / horizon)); }
  const mx = ((W * 0.78 - bend * 30) % W + W) % W, mr = Math.max(1.2, H * 0.05);
  for (let y = 0; y < horizon; y++) for (let x = Math.floor(mx - mr * 10); x <= mx + mr * 10; x++) { const dist = Math.hypot((x - mx) / 2, y - horizon * 0.3) / (mr * 5); if (dist < 1) r.add(x, y, 0x8fa0d8, 0.3 * (1 - dist) ** 2); }
  r.disc(mx, horizon * 0.3, mr, (dist, x, y) => blend(0xfdf6d8, 0xb8b49c, clamp(dist * 0.6 + 0.6 * noise(x * 0.4, y * 0.9, 3) - 0.25)));
  // Where the road is going: the glow of a town, then two ranges of hills sliding past each other as the road bends.
  const vanish = W / 2 + bend * W * 0.3;
  for (let y = Math.floor(horizon * 0.5); y < horizon; y++) for (let x = 0; x < W; x++) r.add(x, y, 0xff8a4a, 0.6 * ((y - horizon * 0.5) / (horizon * 0.5)) ** 2 * Math.exp(-(((x - vanish) / (W * 0.3)) ** 2)));
  for (const [far, tone, tall, seed] of [[0.35, 0x221f52, 0.34, 3], [0.7, 0x0c0e26, 0.2, 9]] as const) for (let x = 0; x < W; x++) {
    const wx = x + bend * W * far, top = horizon - H * tall * (0.3 + 0.7 * noise(wx * 0.016, seed)) * (0.35 + 0.65 * smooth(Math.abs(x - vanish) / (W * 0.3)));
    r.column(x, top, horizon, tone);
    if (far > 0.5 && hash(Math.floor(wx), seed) > 0.93) r.mix(x, horizon - 1 - Math.floor(hash(Math.floor(wx), 5) * 2), 0xffd98a, 0.8);
  }
  // The ground plane. Distance ahead runs from far at the horizon to nothing at the bonnet.
  const centre = (p: number): number => vanish - bend * W * 0.3 * p * p - bend * W * 0.08 * p;
  for (let y = horizon; y < bottom; y++) {
    const p = (y - horizon + 0.5) / (bottom - horizon), dist = (1 / p - 1) * 2.2, half = p * W * 0.56, cx = centre(p), travel = dist + t * speed;
    const reach = clamp(1.5 - dist * 0.16) * (0.35 + 0.65 * p ** 0.3);
    for (let x = 0; x < W; x++) {
      const across = (x - cx) / half, beam = reach * Math.exp(-((across * 0.75) ** 2)), off = Math.abs(across);
      let c: number;
      if (off > 1.12) c = blend(0x05080c, blend(0x12241a, 0x1e3424, noise(x * 0.05 + cx * 0.02, travel * 0.8, 6)), 0.5 + beam * 0.5);
      else if (off > 1) c = blend(0x08090d, 0x4a4438, beam * 0.7);
      else {
        const tar = blend(0x06070b, blend(0x2c2e38, 0x3a3c46, noise(x * 0.3, travel * 3, 8)), 0.12 + beam * 0.75);
        const edge = Math.abs(off - 0.93) < 0.028, dash = off < 0.025 && fract(travel * 0.3) < 0.5, stud = Math.abs(off - 0.5) < 0.012 && fract(travel * 0.6) < 0.12;
        c = edge ? blend(tar, 0xf0ead8, 0.2 + 0.8 * beam) : dash ? blend(tar, 0xffd870, 0.25 + 0.75 * beam) : stud ? blend(tar, 0xffffff, beam) : tar;
      }
      r.set(x, y, c);
    }
  }
  const place = (dist: number, lane: number): [number, number, number] => { const p = 1 / (1 + dist / 2.2); return [centre(p) + lane * p * W * 0.56, horizon + p * (bottom - horizon), p]; };
  const flare = (x: number, y: number, c: number, size: number, power: number): void => {
    for (let dy = -Math.ceil(size * 2); dy <= size * 2; dy++) for (let dx = -Math.ceil(size * 6); dx <= size * 6; dx++) { const dist = Math.hypot(dx / 3, dy) / (size * 2); if (dist < 1) r.add(Math.round(x) + dx, Math.round(y) + dy, c, power * (1 - dist) ** 2.2); }
    r.disc(x, y, Math.max(0.5, size * 0.45), () => blend(c, 0xffffff, 0.7), Math.min(1, power * 1.6));
  };
  // Roadside: reflector posts, then lamp standards leaning out over the carriageway with a pool of light under each.
  const things: {dist: number; draw: () => void}[] = [];
  for (let n = 0; n < 12; n++) { const dist = 36 * fract(n / 12 - t * speed / 36); for (const side of [-1, 1]) things.push({dist, draw: () => { const [x, y, p] = place(dist, side * 1.06), tall = Math.max(1, p * H * 0.09); if (p < 0.12) return; for (let up = 0; up < tall; up++) r.set(Math.round(x), Math.round(y) - up, 0x2a2c34); r.mix(Math.round(x), Math.round(y - tall), side > 0 ? 0xff5a4a : 0xf0f0f0, clamp(p * 5)); }}); }
  // Firs standing back from the verge, black against the sky.
  for (let n = 0; n < 16; n++) {
    const dist = 60 * fract(n / 16 + hash(n, 3) * 0.04 - t * speed / 60), side = n % 2 ? 1 : -1, lane = side * (1.7 + 1.6 * hash(n, 4));
    things.push({dist: dist + 0.01, draw: () => {
      const [x, y, p] = place(dist, lane), tall = p * H * (1 + 0.6 * hash(n, 5)), half = tall * 0.5;
      if (p < 0.06) return;
      for (let up = 0; up < tall; up++) { const wide = half * (1 - up / tall) * (0.7 + 0.3 * ((up * 3 / Math.max(1, tall) * 2) % 1)); for (let dx = -Math.round(wide); dx <= wide; dx++) r.set(Math.round(x) + dx, Math.round(y) - up, dx < -wide * 0.3 === side > 0 ? 0x16302a : 0x040a0c); }
    }});
  }
  for (let n = 0; n < 5; n++) {
    const dist = 70 * fract(n / 5 - t * speed / 70), side = n % 2 ? 1 : -1;
    things.push({dist, draw: () => {
      const [x, y, p] = place(dist, side * 1.25), tall = p * H * 1.25, [ax] = place(dist, side * 0.8), show = clamp((p - 0.07) * 10);
      if (show <= 0) return;
      for (let up = 0; up < tall; up++) r.set(Math.round(x), Math.round(y - up), 0x1c1f2a);
      for (let step = 0; step <= 10; step++) r.set(Math.round(x + (ax - x) * step / 10), Math.round(y - tall), 0x1c1f2a);
      const [gx, gy] = place(dist, side * 0.55);
      for (let dy = -Math.ceil(p * 4); dy <= p * 4; dy++) for (let dx = -Math.ceil(p * W * 0.3); dx <= p * W * 0.3; dx++) { const fall = Math.hypot(dx / (p * W * 0.3 + 1), dy / (p * 4 + 0.5)); if (fall < 1 && gy + dy >= horizon) r.add(Math.round(gx) + dx, Math.round(gy) + dy, 0xffb060, 0.3 * (1 - fall) * show); }
      flare(ax, y - tall + 0.5, 0xffc878, 0.3 + p * 3, show * clamp(0.3 + p * 2));
    }});
  }
  {
    const dist = 70 * (1 - fract(t * 0.05 + 0.1)) ** 1.6;
    things.push({dist, draw: () => { const [, y, p] = place(dist, 0), show = clamp((p - 0.05) * 14); if (show > 0) for (const lane of [-0.62, -0.3]) { const [x] = place(dist, lane); flare(x, y - p * H * 0.1, 0xeef4ff, 0.3 + p * 2.4, show * clamp(0.4 + p * 2)); } }});
  }
  things.sort((a, b) => b.dist - a.dist).forEach(thing => thing.draw());
  // The bonnet: a dark curve across the bottom that carries a smear of whatever light is passing.
  if (H >= 16) for (let x = 0; x < W; x++) {
    const u = (x / W - 0.5) * 2, top = H - H * 0.1 * (1 - u * u * 0.7);
    r.column(x, top, H, 0x04050a);
    r.plot(x, top, blend(0x1a1d2a, s.accent, 0.35), 0.8);
    r.add(x, Math.ceil(top) + 1, 0xffc878, 0.2 * tri(u * 1.5 + t * 0.6) ** 6);
  }
});

// Curtains of light over a dark ridge and a still lake: sharp along their lower hem, fading upward, and folded by the wind.
const aurora = fine(s => {
  const {r, W, H, t, accent} = s;
  const green = [0x3d, 0xff, 0x9a], crown = [(accent >> 16) * 0.5 + 0x60, (accent >> 8 & 255) * 0.5 + 0x25, (accent & 255) * 0.5 + 0x7f], hem = [0xd8, 0xff, 0xe9];
  const shore = Math.round(H * 0.74);
  const ridgeAt = (x: number): number => shore - H * (0.06 + 0.09 * noise(x * 0.022, 3) + 0.05 * noise(x * 0.08, 7));
  const fir = (x: number): number => { const tree = Math.floor(x / 5), lean = Math.abs(x % 5 - 2); return hash(tree, 9) > 0.45 ? Math.max(0, (1.6 + 2.2 * hash(tree, 8)) * H / 28 - lean * (1 + hash(tree, 8))) : 0; };
  const skyTone = (y: number): number => blend(0x02040c, 0x0a1830, y / shore);
  const curtain = (x: number, y: number): [number, number, number] => {
    // Three curtains at different heights; each is a row of fine rays, every one with its own brightness.
    let red = 0, grn = 0, blu = 0;
    for (let sheet = 0; sheet < 3; sheet++) {
      const fold = noise(x * 0.0175 + sheet * 9, t * 0.11 + sheet) + 0.35 * Math.sin(x * 0.045 + t * 0.5 + sheet * 2);
      const above = H * (0.3 + sheet * 0.12) + (fold - 0.6) * H * 0.34 - y;
      if (above < -1.5) continue;
      const ray = 0.25 + 0.75 * noise(x * 0.42 + sheet * 31 + fold * 6, t * 0.9 + sheet * 5) ** 1.4;
      const strength = (above < 0 ? 1 + above / 1.5 : Math.exp(-above / (H * (0.16 + 0.2 * ray)))) * ray * (0.5 + 0.5 * noise(x * 0.01 + sheet, t * 0.2 + 40)) * (0.95 - sheet * 0.2);
      const high = clamp(above / (H * 0.3)), low = clamp(1 - above / 1.6) * 0.6;
      red += ((green[0]! * (1 - high) + crown[0]! * high) * (1 - low) + hem[0]! * low) * strength;
      grn += ((green[1]! * (1 - high) + crown[1]! * high) * (1 - low) + hem[1]! * low) * strength;
      blu += ((green[2]! * (1 - high) + crown[2]! * high) * (1 - low) + hem[2]! * low) * strength;
    }
    return [red, grn, blu];
  };
  for (let x = 0; x < W; x++) {
    const land = ridgeAt(x) - fir(x);
    for (let y = 0; y < H; y++) {
      if (y >= land && y < shore) { r.set(x, y, y < ridgeAt(x) ? 0x020507 : 0x04080c); continue; }
      // The lake repeats the sky upside down, squeezed, and broken by ripples.
      const mirrored = y >= shore, sy = mirrored ? shore - (y - shore) * 2.2 - 2 : y, sx = mirrored ? x + Math.sin(y * 1.7 + t * 2) * 3 + Math.sin(y * 4.1 - t * 1.3) : x;
      if (mirrored && sy >= ridgeAt(sx) - fir(Math.round(sx))) { r.set(x, y, 0x040810); continue; }
      const [red, grn, blu] = curtain(sx, sy), dim = mirrored ? 0.55 : 1, most = Math.max(red, grn, blu);
      const star = !mirrored && hash(x, y * 3.3) > 0.99 ? blend(skyTone(y), 0xffffff, 0.3 + 0.5 * tri(t * 0.3 + hash(y, x))) : mirrored ? 0x050b18 : skyTone(y);
      r.set(x, y, most < 4 ? star : blend(star, Math.min(255, red) << 16 | Math.min(255, grn) << 8 | Math.min(255, blu), clamp(most / 150) * dim));
    }
    if (hash(x, 77) > 0.985) r.mix(x, shore - 1, 0xffd98a, 0.9);
  }
});

// A balloon festival at first light: striped envelopes hanging in the still air over the mesas, a burner flaring here and there.
const balloonFiesta = fine(s => {
  const {r, W, H, t} = s;
  const stops = [0x34489a, 0x8a6aa8, 0xf09a7a, 0xffe0a0] as const, sky = (y: number): number => along(stops, y / (H * 0.9));
  fill(s, (_, y) => sky(y));
  const sx = W * 0.72, sy = H * 0.8;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dist = Math.hypot((x - sx) / 2, y - sy) / (H * 0.7); if (dist < 1) r.add(x, y, 0xffc070, 0.45 * (1 - dist) ** 2); }
  r.disc(sx, sy, Math.max(1.5, H * 0.07), dist => blend(0xffffff, 0xffe9a0, dist));
  for (let y = 0; y < H * 0.6; y++) for (let x = 0; x < W; x++) { const n = noise(x * 0.012 + t * 0.01, y * 0.3, 4) * 0.65 + noise(x * 0.04, y * 0.7, 5) * 0.35; if (n > 0.6) r.mix(x, y, blend(0xffd0c0, 0xb07a9a, clamp((y / H) * 1.2)), smooth((n - 0.6) / 0.12) * 0.6); }
  for (const [tone, tall, at, seed] of [[0x8a6088, 0.2, 0.84, 2], [0x5a3a5c, 0.13, 0.9, 6], [0x2e2036, 0.07, 0.96, 8]] as const) for (let x = 0; x < W; x++) {
    // Mesas: flat tops with stepped shoulders rather than rolling hills.
    const top = H * at - H * tall * Math.round(noise(x * 0.012, seed) ** 1.5 * 4) / 4 - noise(x * 0.1, seed + 1) * 0.6;
    r.column(x, top, H, blend(tone, sky(top), seed === 2 ? 0.35 : 0));
  }
  const liveries = [[0xe8382e, 0xffd23a], [0x2f6fd8, 0xf4f4f4], [0x8a2a8a, 0xffb0d0], [0x2fa85a, 0xffe9a0], [0xff7a1a, 0x2a2a6a], [0xe8382e, 0x2f6fd8], [0x18b0b0, 0xffd23a]] as const;
  const fleet = Array.from({length: Math.max(3, Math.round(W / 22))}, (_, i) => ({i, near: hash(i, 1)})).sort((a, b) => a.near - b.near);
  for (const {i, near} of fleet) {
    const ry = Math.max(1.5, H * (0.06 + 0.15 * near)), span = W + ry * 8, x = ((hash(i, 2) * span + t * (0.5 + near * 1.3)) % span) - ry * 4, y = H * (0.18 + 0.48 * hash(i, 3)) + Math.sin(t * 0.3 + i) * (0.6 + near * 1.6);
    const [first, second] = liveries[i % liveries.length]!, style = i % 3, haze = (1 - near) * 0.45;
    const burn = hash(i, Math.floor(t / 1.7 + hash(i, 4) * 9)) > 0.7 ? smooth(1 - Math.abs(fract(t / 1.7 + hash(i, 4) * 9) - 0.5) * 2) : 0;
    // The envelope: a ball drawn out to a point underneath, shaded as a solid and painted round its girth.
    for (let dy = -ry; dy <= ry * 1.45; dy++) {
      const half = (dy < 0 ? Math.sqrt(1 - (dy / ry) ** 2) : (1 - dy / (ry * 1.45)) ** 0.75) * ry * 2.3;
      for (let dx = -Math.ceil(half); dx <= half; dx++) {
        const round = Math.asin(clamp(dx / (half + 0.01), -1, 1)) / Math.PI + 0.5, up = (dy + ry) / (ry * 2.45);
        const mark = style === 0 ? Math.floor(round * 8) % 2 : style === 1 ? Math.floor(up * 7) % 2 : Math.floor(round * 8 + up * 6) % 2;
        const lit = clamp(0.35 + (round - 0.3) * 0.9 + (dy > 0 ? 0.25 : 0) * burn);
        const tone = blend(blend(mark ? first : second, 0x1a1030, 0.45 * (1 - lit)), 0xffe9a0, burn * 0.3 * clamp(up));
        r.mix(Math.round(x + dx), Math.round(y + dy), blend(tone, sky(y + dy), haze), clamp(half - Math.abs(dx) + 0.5));
      }
    }
    const foot = y + ry * 1.45, basket = Math.max(1, Math.round(ry * 0.3));
    if (ry > 2.5) for (const rope of [-1, 1]) for (let step = 0; step < basket + 1; step++) r.mix(Math.round(x + rope * ry * 0.3), Math.round(foot + step), 0x2a1c14, 0.7);
    for (let dy = 0; dy < basket; dy++) for (let dx = -Math.round(ry * 0.35) - 1; dx <= ry * 0.35 + 1; dx++) r.set(Math.round(x) + dx, Math.round(foot + basket + dy), blend(dy ? 0x5a3a22 : 0x7a5230, sky(foot), haze));
    if (burn > 0.1) { r.set(Math.round(x), Math.round(foot), 0xfff3a0); r.add(Math.round(x) - 1, Math.round(foot), 0xff9a2a, burn); r.add(Math.round(x) + 1, Math.round(foot), 0xff9a2a, burn); r.add(Math.round(x), Math.round(foot) - 1, 0xffc94d, burn); }
  }
  for (let y = Math.floor(H * 0.82); y < H; y++) for (let x = 0; x < W; x++) r.mix(x, y, 0xffe6c8, 0.3 * noise(x * 0.015 + t * 0.02, y * 0.5, 12) * ((y - H * 0.82) / (H * 0.18)));
});

// The man himself: a twinkle, a wink now and then, and the laugh written out beside him.
const santaClaus = fine(s => {
  const {r, W, H, t} = s;
  fill(s, (x, y) => blend(blend(0x3a0d14, 0x140508, y / H), 0x5a1a22, 0.5 * Math.exp(-(((x / W - (W > 140 ? 0.3 : 0.5)) * 2.6) ** 2) - ((y / H - 0.5) * 1.8) ** 2)));
  const flakes = (count: number, tone: number, pace: number): void => { for (let flake = 0; flake < count; flake++) { const x = ((hash(flake, 1) * W + Math.sin(t * 0.6 * pace + flake) * 5) % W + W) % W; r.mix(Math.floor(x), Math.floor(fract(hash(flake, 2) + t * pace * (0.035 + 0.05 * hash(flake, 3))) * H), tone, 0.9); } };
  flakes(Math.round(W * H / 120), 0x9a6a70, 0.6);
  const u = Math.max(0.4, H / 25), cx = W * (W > 140 ? 0.3 : 0.5), cy = H * 0.52 + Math.sin(t * Math.PI) * 0.3 * u, laugh = kick(t);
  const RED = 0xd8283c, DEEP = 0x7c1220, FUR = 0xffffff, SHADE = 0xaab6cc, SKIN = 0xf6c9a4, INK = 0x24120e;
  /** A solid with a firm edge: flat inside, one step darker round the rim, so shapes stay distinct at this size. */
  const ball = (x: number, y: number, ry: number, rx: number, tone: number, rim: number, texture = 0): void => r.disc(cx + x * u * 2, cy + y * u, Math.max(0.5, ry * u), (dist, px, py) =>
    ry * u > 2.4 && dist > 1 - 0.8 / (ry * u) ? rim : texture && noise(px * 0.35, py * 0.8 - t * 0.1, 5) > 0.62 ? blend(tone, rim, texture) : tone, 1, Math.max(0.6, rx * u * 2));
  // The coat and its collar, then the beard over them.
  ball(0, 14.5, 7, 14, RED, DEEP);
  ball(0, 8.6, 2, 9.5, FUR, SHADE, 0.3);
  // The beard: a full fall of white with a scalloped lower edge and a few curls picked out in it.
  for (let tuft = 0; tuft < 7; tuft++) { const a = Math.PI * (0.1 + 0.8 * tuft / 6); ball(Math.cos(a) * 6.4, 2.6 + Math.sin(a) * 6, 2, 2.2, FUR, SHADE); }
  ball(0, 3.4, 5.6, 6.6, FUR, FUR);
  for (let curl = 0; curl < 9; curl++) { const bx = (hash(curl, 1) - 0.5) * 9, by = 3.4 + hash(curl, 2) * 4.2; for (let step = 0; step < 4; step++) r.plot(Math.round(cx + (bx + step * 0.4) * u * 2), cy + (by + Math.sin(step * 0.9) * 0.5) * u, SHADE, 0.8); }
  // Face: cheeks, nose, eyes that crease when he laughs.
  ball(0, -1.4, 3.6, 5.4, SKIN, 0xd9966e);
  for (const side of [-1, 1]) ball(side * 3.3, 0.1, 1.2, 1.5, 0xf0867a, 0xf0a08e);
  const wink = fract(t / 4.5) < 0.07;
  for (const side of [-1, 1]) {
    const ex = Math.round(cx + side * 2.3 * u * 2), ey = Math.round(cy - 2.2 * u), shut = (wink && side > 0) || laugh > 0.55;
    if (shut) for (let dx = -2; dx <= 1; dx++) r.set(ex + dx, ey + (dx === -2 || dx === 1 ? 1 : 0), INK);
    else for (let dx = -1; dx <= 0; dx++) for (let dy = 0; dy < Math.max(2, Math.round(u * 1.4)); dy++) r.set(ex + dx, ey + dy, INK);
  }
  ball(0, 0, 1.15, 1.35, 0xe8806c, 0xcf6654);
  r.set(Math.round(cx) - 1, Math.round(cy - 0.4 * u), 0xffc8b8);
  for (const side of [-1, 1]) ball(side * 2.5, 1.9, 1.3, 3.1, FUR, SHADE);
  if (laugh > 0.25) ball(0, 2.9, 0.45 + laugh * 0.5, 1.3, 0x6a1420, 0x6a1420);
  // The hat: fur band, a cone that flops over to one side, and the bobble on the end of it.
  const sway = Math.sin(t * Math.PI) * 0.5;
  for (let step = 0; step <= 28; step++) {
    const v = step / 28, bx = 2 * (1 - v) * v * 2.5 + v * v * (8.5 + sway), by = (1 - v) ** 2 * -8.4 + 2 * (1 - v) * v * -15 + v * v * (-7.5 + sway);
    ball(bx, by, 3.9 * (1 - v) + 0.9, 5.4 * (1 - v) + 1, step % 7 === 6 ? blend(RED, DEEP, 0.35) : RED, DEEP);
  }
  ball(8.8 + sway, -6.6 + sway, 1.6, 1.7, FUR, SHADE);
  ball(0, -5.3, 1.4, 6.4, FUR, SHADE, 0.3);
  // HO HO HO: one word per beat, each landing a little bigger than it stays.
  if (W > 140) for (let word = 0; word < 3; word++) {
    const since = (t * 2 - word + 300) % 4;
    if (since > 3.2) continue;
    const size = Math.max(1, Math.floor(H / 18)), left = W * (0.55 + word * 0.14), top = H * (0.2 + 0.2 * word) - (since < 0.25 ? 2 : 0);
    letters(s, 'HO', left + 2, top + 1, size, () => 0x2a060c);
    letters(s, 'HO', left, top, size, (_, y) => blend(blend(0xfff0b0, 0xf6c453, y / (5 * size)), 0xffffff, since < 0.25 ? 0.6 : 0));
  }
  flakes(Math.round(W * H / 180), 0xf6f8fc, 1);
});

const SHOUT = ['WOW!', 'POP!', 'ZING', 'OH!', 'BANG', 'YEAH'];
/** Ben-Day dots at this scale: one square dot (two pixels by one row) in every four, or every two when `dense`. */
const stipple = (x: number, y: number, dense = false): boolean => dense ? ((x >> 1) + y) % 2 === 0 : (x >> 1) % 2 === 0 && y % 2 === 0;
// A comic page: panels of Ben-Day dots in flat primaries, each with its own burst and its own shout, taking turns to jump.
const popPanels = fine(s => {
  const {r, W, H, t, accent} = s;
  const cols = W >= 140 ? 4 : 2, rows = H >= 44 && cols === 2 ? 2 : 1, w = W / cols, h = H / rows, flats = [0xffd800, 0xe8102a, 0x1a4fd8, 0xffffff, accent], ink = 0x0a0a10;
  for (let n = 0; n < cols * rows; n++) {
    const x0 = Math.round((n % cols) * w), y0 = Math.round(Math.floor(n / cols) * h), cx = x0 + w / 2, cy = y0 + h / 2, turn = n === Math.floor(t) % (cols * rows);
    const jump = turn ? 1 + 0.22 * kick(t) : 1, word = SHOUT[(n + Math.floor(t / 4)) % SHOUT.length]!, back = flats[(n + 2) % 4]!, dot = flats[(n + 3) % 4]!, burst = flats[n % 4 === 3 ? 0 : n % 4]!;
    const spikes = 9 + n % 3 * 2;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const edge = x - x0 < 2 || y - y0 < 1 || x0 + w - x <= 2 || y0 + h - y <= 1, dx = (x + 0.5 - cx) / (w * 0.44 * jump), dy = (y + 0.5 - cy) / (h * 0.46 * jump);
      const rad = Math.hypot(dx, dy) / (0.7 + 0.3 * tri(Math.atan2(dy, dx) / TAU * spikes + n * 0.3));
      r.set(x, y, edge ? ink : rad < 0.9 ? (rad > 0.66 && stipple(x - x0, y - y0, true) ? blend(burst, ink, 0.2) : burst) : rad < 1.04 ? ink : stipple(x - x0, y - y0) ? dot : back);
    }
    const wide = Math.max(1, Math.floor(w * 0.62 / (word.length * 6))), size = Math.max(1, Math.round(wide / 2)), span = (word.length * 6 - 1) * wide, left = Math.round(cx - span / 2), top = Math.round(cy - size * 2.5 - (turn ? kick(t) : 0));
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1], [2, 1]] as const) letters(s, word, left + ox, top + oy, size, () => ink, wide);
    letters(s, word, left, top, size, () => n % 4 === 3 ? 0xe8102a : 0xffffff, wide);
  }
});

// The city as a comic panel: flat primaries, heavy outlines, a dotted sky, and a sun with rays like a punch.
const popCity = fine(s => {
  const {r, W, H, t, accent} = s;
  const base = Math.round(H * 0.82), flats = [0xffd800, 0xe8102a, 0x1a4fd8, accent, 0x18b890], ink = 0x0a0a10, paper = 0xf6f2e4;
  fill(s, (x, y) => y < base && stipple(x, y, y < base * 0.45) ? 0x1a4fd8 : paper);
  const sx = W * 0.74, sy = H * 0.27, sr = H * (0.16 + 0.015 * kick(t));
  for (let ray = 0; ray < 14; ray++) { const a = ray / 14 * TAU + t * 0.15; for (let step = sr * 1.25; step < sr * (ray % 2 ? 1.75 : 2.1); step += 0.25) for (let wide = -1; wide <= 1; wide++) r.set(Math.round(sx + Math.cos(a) * step * 2 - Math.sin(a) * wide), Math.round(sy + Math.sin(a) * step), ink); }
  r.disc(sx, sy, sr + 0.6, () => ink); r.disc(sx, sy, sr - 0.4, (dist, x, y) => stipple(x, y, true) && dist > 0.45 && x > sx ? 0xff9a00 : 0xffd800);
  for (let x = -6, n = 0; x < W; n++) {
    const w = 10 + Math.floor(hash(321 + n, 1) * 14), top = base - Math.round(H * (0.2 + 0.46 * hash(321 + n, 2) ** 1.4)), flat = flats[n % flats.length]!, roof = Math.floor(hash(n, 9) * 3);
    for (let dx = 0; dx < w; dx++) for (let y = Math.max(0, top - (roof === 1 && dx > w * 0.3 && dx < w * 0.7 ? 2 : 0)); y < base; y++) {
      const outline = dx < 2 || dx >= w - 2 || y <= top || (roof === 1 && y < top && (dx < w * 0.3 + 2 || dx > w * 0.7 - 2));
      const pane = dx % 4 >= 2 && dx > 2 && dx < w - 3 && (base - y) % 3 !== 0 && y > top + 1 && y < base - 1;
      const shade = dx > w * 0.6 && stipple(dx, y, true);
      r.set(x + dx, y, outline ? ink : pane ? (hash(n * 5 + Math.floor(dx / 4), Math.floor((base - y) / 3) + Math.floor(t * 0.7 + hash(n, dx) * 3)) > 0.45 ? 0xffffff : ink) : shade ? blend(flat, ink, 0.3) : flat);
    }
    if (roof === 2) for (let up = 1; up < 5; up++) { r.set(x + Math.floor(w / 2), top - up, ink); r.set(x + Math.floor(w / 2) + 1, top - up, ink); }
    x += w + (hash(321 + n, 3) > 0.6 ? 2 : -2);
  }
  for (let y = base; y < H; y++) for (let x = 0; x < W; x++) r.set(x, y, y === base ? ink : (x + Math.floor(t * 40)) % 24 < 12 && y === base + Math.floor((H - base) / 2) ? 0xffffff : 0x34343e);
  for (let car = 0; car < 2; car++) { const way = car ? -1 : 1, x = Math.round(((t * 22 * way + car * 90) % (W + 40) + W + 40) % (W + 40)) - 20, y = base + 1 + car * Math.max(1, Math.floor((H - base) / 2)); for (let dx = 0; dx < 12; dx++) { r.set(x + dx, y, dx < 1 || dx > 10 ? ink : flats[car + 1]!); if (dx > 2 && dx < 9) r.set(x + dx, y - 1, dx === 3 || dx === 8 ? ink : 0xffffff); } }
});

// A mirror ball turning over a floor of tiles that change on the beat, throwing its spots round the room.
const disco = fine(s => {
  const {r, W, H, t, hue} = s;
  const beat = Math.floor(t * 2), thump = 0.5 + 0.5 * kick(t), floor = Math.round(H * 0.56), bx = W / 2, by = H * 0.29, br = Math.max(2, Math.min(H * 0.25, W * 0.09));
  fill(s, (x, y) => {
    if (y < floor) return blend(BLACK, hue(0), 0.05 + 0.07 * (y / floor));
    // The floor: square tiles running to a vanishing point, each lit or dark for the length of a beat.
    const near = (y - floor + 0.5) / (H - floor), depth = 1 / (near + 0.05), wx = (x - bx) / W * depth * 8, wz = depth * 2.6 + t * 0.35;
    const ix = Math.floor(wx), iz = Math.floor(wz), fx = wx - ix, fz = wz - iz, grout = fx < 0.06 || fz < 0.12;
    const on = hash(ix * 3.1 + iz * 17.3, beat) > 0.56, level = (on ? 0.35 + 0.65 * thump : 0.1) * clamp(near * 1.5 + 0.2);
    return grout ? BLACK : blend(blend(BLACK, hue(hash(ix + 0.5, iz + 0.25) * 2 - 1), level), 0xffffff, on ? 0.25 * thump * (1 - Math.hypot(fx - 0.5, fz - 0.5) * 1.6) : 0);
  });
  // Spots thrown by the ball: each facet's reflection crawling over walls and floor.
  for (let spot = 0; spot < 46; spot++) {
    const a = spot * 2.399 + t * 0.5, tilt = hash(spot, 1) * 1.3 - 0.35, reach = 0.25 + 0.75 * hash(spot, 2), x = bx + Math.cos(a) * W * 0.55 * reach, y = by + Math.sin(a) * H * 0.2 * reach + tilt * H * 0.42;
    const tint = hue(hash(spot, 3) * 2 - 1), size = 0.6 + reach;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -3; dx <= 3; dx++) { const fall = Math.hypot(dx / 2, dy) / (size * 0.9 + 0.3); if (fall < 1) r.add(Math.round(x) + dx, Math.round(y) + dy, tint, (1 - fall) * 0.9); }
  }
  for (let y = 0; y < by - br; y++) r.set(Math.round(bx), y, 0x8a8f9c);
  r.disc(bx, by, br, (dist, x, y) => {
    const nx = (x + 0.5 - bx) / (br * 2), ny = (y + 0.5 - by) / br, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const fi = Math.floor((Math.atan2(nx, nz) + t * 0.7) * 4.5), fj = Math.floor(Math.asin(clamp(ny, -1, 1)) * 5), glint = hash(fi * 7.7 + fj, Math.floor(t * 4 + hash(fi, fj) * 4)) ** 3;
    return glowOn(blend(0x1c2030, blend(0xd8e0f0, hue(hash(fi, fj) * 2 - 1), 0.45), (0.12 + 0.88 * hash(fi * 3.3, fj * 5.1 + Math.floor(t * 2 + hash(fi, fj) * 2))) * (0.3 + 0.7 * nz) * (1 - dist * 0.25)), 0xffffff, glint > 0.6 ? 0.5 : 0);
  });
  for (let star = 0; star < 5; star++) {
    const a = t * 0.7 + star * 1.9, sx = bx + Math.cos(a) * br * 1.3 * Math.sin(star * 2.3), sy = by + Math.sin(star * 1.7) * br * 0.6, twinkle = tri(t * 1.3 + star * 0.37) ** 4;
    for (let arm = -3; arm <= 3; arm++) { r.add(Math.round(sx) + arm * 2, Math.round(sy), 0xffffff, twinkle * (1 - Math.abs(arm) / 4)); r.add(Math.round(sx), Math.round(sy) + arm, 0xffffff, twinkle * (1 - Math.abs(arm) / 4)); }
  }
});

// Flat slabs of colour marching out of the centre, one polygon per bar of music, each ruled off from the next.
const musicalColors = fine(s => {
  const {W, H, t, hue} = s;
  const sector = TAU / (3 + Math.floor(t / 6) % 4), rotation = t * 0.15 + Math.sin(t * 0.5) * 0.3, wide = clamp(W / H / 3.2, 1, 2);
  fill(s, (x, y) => {
    const u = (x + 0.5 - W / 2) / (H * wide), v = (y + 0.5 - H / 2) / (H / 2), a = Math.atan2(v, u) + rotation, folded = a - Math.floor(a / sector) * sector - sector / 2;
    const phase = Math.hypot(u, v) * Math.cos(folded) * 3.4 - t * 1.1, ring = Math.floor(phase), f = phase - ring;
    if (f > 0.9) return BLACK;
    const level = 0.35 + 0.65 * band(((ring % 9) + 9) % 9 * 2.1, t), tint = hue(hash(ring, 7) * 2 - 1);
    // Each slab: a flat body shaded toward its corners, with a bright leading edge.
    return f > 0.76 ? blend(tint, 0xffffff, 0.2 + 0.5 * level) : blend(BLACK, tint, level * (0.5 + 0.35 * f) * (1 - 0.35 * Math.abs(folded) / (sector / 2)));
  });
});

// Early-2000s Sony Xplod / Alpine concentric rotary dial head unit with radial spectrum wedges and wing meters.
const xplodRing = fine(s => {
  const {r, W, H, t, accent, hue} = s;
  const bg = 0x060812, bezel = 0x181c28, lit = blend(accent, 0xffffff, 0.36), hot = hue(0.95), dim = blend(bg, accent, 0.2);
  fill(s, (_, y) => y < 2 || y >= H - 2 ? bezel : (y % 2 ? blend(bg, accent, 0.03) : bg));
  const cx = W / 2, cy = H / 2, maxR = Math.max(3, Math.min(H * 0.44, W * 0.13)), innerR = maxR * 0.4, midR = maxR * 0.6, sectors = 24;
  for (let y = Math.floor(cy - maxR - 1); y <= cy + maxR + 1; y++) for (let x = Math.floor(cx - maxR * 2 - 2); x <= cx + maxR * 2 + 2; x++) {
    const dx = (x + 0.5 - cx) / 2, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    if (d > maxR + 0.5) continue;
    const angle = (Math.atan2(dy, dx) + TAU) % TAU, turned = (angle - t * 0.45 + TAU * 4) % TAU, sector = Math.floor(turned / TAU * sectors), within = fract(turned / TAU * sectors);
    if (d >= midR + 0.6) {
      if (within < 0.12 || within > 0.88) continue;
      const level = band((sector % 12) * 1.9, t), reach = midR + (maxR - midR) * clamp(0.16 + level * 0.92), step = Math.floor((d - midR) / (maxR - midR) * 7);
      r.set(x, y, d <= reach ? (step >= 5 ? hot : blend(accent, lit, step / 5)) : dim);
    } else if (d >= midR - 0.5) r.set(x, y, blend(bezel, accent, 0.35));
    else if (d >= innerR) {
      const sweep = fract((angle - t * 1.4) / TAU), tick = fract(angle / TAU * 48) < 0.5;
      r.set(x, y, sweep < 0.28 + 0.4 * kick(t) ? (tick ? lit : blend(accent, bg, 0.3)) : tick ? dim : bg);
    } else if (d > innerR - 0.9) r.set(x, y, blend(bezel, accent, 0.5));
    else r.set(x, y, blend(bg, accent, 0.07 + 0.1 * kick(t) + 0.1 * (1 - d / innerR)));
  }
  // Left and right wing level meters: slanted ladders that rise away from the dial.
  if (W >= 92) {
    const bars = Math.floor((W / 2 - maxR * 2 - 8) / 4);
    for (const side of [-1, 1]) for (let bar = 0; bar < bars; bar++) {
      const level = band(bar * 1.8 + (side > 0 ? 5 : 0), t), tall = Math.max(1, Math.round(level * H * 0.34)), x = Math.round(cx + side * (maxR * 2 + 6 + bar * 4)), most = Math.round(H * 0.34);
      for (let dy = -most; dy <= most; dy++) for (let wide = 0; wide < 3; wide++) r.set(x + wide * side, Math.round(cy + dy), Math.abs(dy) > tall ? (dy % 2 ? bg : blend(bg, accent, 0.1)) : dy % 2 === 0 && most > 5 ? blend(bg, accent, 0.25) : Math.abs(dy) > H * 0.24 ? hot : blend(accent, lit, Math.abs(dy) / most));
    }
  }
}, (g, t, mono) => {
  if (g.w < 26 || g.h < 5) return;
  const accent = g.paint.accent, lit = mono ? '#ffffff' : g.paint.ink(1), dim = mono ? '#5a5a5a' : g.paint.ink(0.3), bezel = mono ? '#1b1b1b' : '#181c28', glass = mono ? '#080808' : '#060812';
  g.write(2, 0, 'XPLOD  EQ3', lit, bezel);
  g.write(g.w - 11, 0, 'BBE  LOUD', dim, bezel);
  g.write(Math.floor(g.w / 2) - 2, Math.floor(g.h / 2), '101.9', kick(t) > 0.5 ? lit : accent, glass);
  g.write(2, g.h - 1, 'FM1  STEREO', accent, bezel);
  g.write(g.w - 10, g.h - 1, '4x52W DSP', dim, bezel);
});

export const fineReceiverBuilders = {
  'koi-pond': koiPond,
  'night-drive': nightDrive,
  aurora,
  'balloon-fiesta': balloonFiesta,
  'santa-claus': santaClaus,
  'pop-panels': popPanels,
  'pop-city': popCity,
  disco,
  'musical-colors': musicalColors,
  'xplod-ring': xplodRing
};
