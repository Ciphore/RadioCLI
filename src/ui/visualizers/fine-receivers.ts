import {TAU, band, clamp, fract, grid, hash, kick, noise, seconds, smooth, textPixel, tri, type Builder, type Grid, type ReceiverData} from './cell-canvas.js';
import {along, blend, raster, rgb, type Raster} from './fine-canvas.js';

// Scenes and panels redrawn on the fine raster: four pixels to a cell, half a cell wide, so widths are written at twice their height.
type Stage = {g: Grid; r: Raster; W: number; H: number; t: number; accent: number; hue(turn: number): number; data?: ReceiverData};
const fine = (draw: (s: Stage) => void, labels?: (g: Grid, t: number, mono: boolean) => void): Builder => (pulse, width, height, theme, data) => {
  const g = grid(width, height, theme), r = raster(g, theme === 'mono'), fans: number[] = [];
  const hue = (turn: number): number => fans[Math.round(clamp(turn * 0.5 + 0.5) * 32)] ??= rgb(g.paint.fan(Math.round(clamp(turn * 0.5 + 0.5) * 32) / 16 - 1));
  draw({g, r, W: r.w, H: r.h, t: seconds(pulse), accent: rgb(g.paint.accent), hue, data});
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

// A pond from above: two or three koi turning lazily under the lily pads, each a tapering body that bends along the path its head has taken.
const koiPond = fine(s => {
  const {r, W, H, t} = s;
  fill(s, (x, y) => {
    const depth = noise(x * 0.02 + t * 0.02, y * 0.09, 1) * 0.7 + noise(x * 0.06 - t * 0.04, y * 0.25 + t * 0.03, 2) * 0.3;
    // Caustics: thin bright seams where two drifting sheets of ripple cross.
    const seam = Math.abs(noise(x * 0.05 + t * 0.1, y * 0.2, 4) - noise(x * 0.04 - t * 0.08, y * 0.17 + t * 0.06, 5));
    return blend(blend(0x07242a, 0x12504c, depth), 0x6fc8b8, seam < 0.022 ? 0.22 * (1 - seam / 0.022) : 0);
  });
  // Markings are patches along the back: [base, patch, second patch] with how much of the fish each covers.
  const coats = [[0xf7f2e8, 0xe8401c, 0xe8401c, 0.5], [0xf58a1c, 0xf58a1c, 0xfbb040, 0.3], [0xf7f2e8, 0x1a1614, 0xe8401c, 0.42], [0xfdc830, 0xf58a1c, 0xfdc830, 0.3]] as const;
  const shoal = Math.max(2, Math.min(4, Math.round(W * H / 2400))), joints = 14;
  const fishes = Array.from({length: shoal}, (_, fish) => {
    const pace = 0.085 + 0.03 * hash(fish, 1), size = Math.max(1.1, H * (0.075 + 0.02 * hash(fish, 2)));
    // Each fish keeps to its own slow loop, so paths cross without the fish ever bunching.
    const at = (when: number): [number, number] => [
      W * (0.5 + 0.4 * Math.sin(when * pace + fish * 2.4) + 0.08 * Math.sin(when * pace * 2.3 + fish)),
      H * (0.5 + 0.32 * Math.sin(when * pace * 1.37 + fish * 1.9 + 0.6) + 0.06 * Math.cos(when * pace * 2.9))
    ];
    const spine: {x: number; y: number; heading: number}[] = [], gap = size * 0.6;
    let [lastX, lastY] = at(t), swum = gap;
    // Joints are spaced by distance swum, not by time, so a fish keeps its length through a slow turn.
    for (let back = 1; back < 1200 && spine.length < joints + 2; back++) {
      const [x, y] = at(t - back * 0.04);
      swum += Math.hypot((x - lastX) / 2, y - lastY);
      if (swum >= gap) {
        swum -= gap;
        const joint = spine.length, heading = Math.atan2(lastY - y, (lastX - x) / 2), wag = Math.sin(t * 2.2 + fish * 2 - joint * 0.4) * size * 0.42 * (joint / joints) ** 1.6;
        spine.push({x: x - Math.sin(heading) * wag * 2, y: y + Math.cos(heading) * wag, heading});
      }
      lastX = x; lastY = y;
    }
    return {fish, size, spine, coat: coats[fish % coats.length]!};
  }).filter(koi => koi.spine.length >= joints + 2);
  // A fin is a fan of fine rays from one root, brightest along its leading edge.
  const fin = (x: number, y: number, toward: number, spread: number, long: number, tone: number, opacity: number): void => {
    const rays = Math.max(5, Math.round(spread * long * 3));
    for (let ray = 0; ray <= rays; ray++) {
      const a = toward + (ray / rays - 0.5) * spread, reach = long * (0.75 + 0.25 * Math.sin(ray / rays * Math.PI));
      for (let step = 0.5; step < reach; step += 0.5) r.plot(Math.round(x + Math.cos(a) * step * 2), y + Math.sin(a) * step, tone, opacity * (1 - step / reach * 0.6) * (ray % 2 ? 0.7 : 1));
    }
  };
  for (const {size, spine} of fishes) for (let joint = joints; joint >= 0; joint -= 2) r.disc(spine[joint]!.x + size * 2.2, spine[joint]!.y + size, size * (1 - joint / joints * 0.7), () => 0x021014, 0.28);
  for (const {fish, size, spine, coat} of fishes) {
    const pale = blend(coat[0], 0xffffff, 0.35), tail = spine[joints]!, sweep = Math.sin(t * 2.2 + fish * 2 - joints * 0.4) * 0.5;
    fin(tail.x, tail.y, tail.heading + Math.PI + sweep, 0.95, size * 1.9, pale, 0.5);
    for (const side of [-1, 1]) { const root = spine[4]!; fin(root.x - Math.sin(root.heading) * size * 1.5 * side, root.y + Math.cos(root.heading) * size * 0.75 * side, root.heading + Math.PI + side * (1.25 + 0.15 * Math.sin(t * 1.7 + fish)), 0.9, size * 1.5, pale, 0.5); }
    for (let joint = joints; joint >= 0; joint--) {
      const u = joint / joints, girth = size * (u < 0.22 ? 0.66 + 1.55 * u : 1 - ((u - 0.22) / 0.78) ** 1.3 * 0.8), p = spine[joint]!;
      const mark = noise(u * 3.6 + fish * 7.7, fish * 3.1, 7), tint = u < 0.12 && fish % 2 === 0 ? coat[1] : mark < coat[3] ? coat[1] : mark > 0.8 ? coat[2] : coat[0];
      // Flat colour with a darker rim and a lighter ridge along the back keeps the body crisp.
      r.disc(p.x, p.y, Math.max(0.6, girth), dist => dist > 0.72 ? blend(tint, 0x0a1a1c, 0.38) : dist < 0.3 ? blend(tint, 0xffffff, 0.18) : tint);
    }
    const head = spine[0]!;
    for (const side of [-1, 1]) r.set(Math.round(head.x - Math.sin(head.heading) * size * 1.15 * side + Math.cos(head.heading) * size * 0.5), Math.round(head.y + Math.cos(head.heading) * size * 0.58 * side + Math.sin(head.heading) * size * 0.25), 0x14110f);
  }
  for (let pad = 0; pad < Math.max(2, Math.round(W / 34)); pad++) {
    const x = (0.08 + 0.84 * hash(pad, 5)) * W + Math.sin(t * 0.1 + pad) * 3, y = (pad % 2 ? 0.78 : 0.2) * H + (hash(pad, 6) - 0.5) * H * 0.2 + Math.cos(t * 0.08 + pad * 2) * 0.6, ry = Math.max(1.6, H * (0.08 + 0.04 * hash(pad, 7))), notch = hash(pad, 8) * TAU;
    r.disc(x + 2, y + 1, ry, () => 0x021014, 0.3);
    r.disc(x, y, ry, (dist, px, py) => {
      const a = Math.atan2(py + 0.5 - y, (px + 0.5 - x) / 2), gap = Math.abs(((a - notch + Math.PI * 3) % TAU) - Math.PI);
      if (gap < 0.22 && dist > 0.15) return r.get(px, py);
      const vein = Math.abs(((a - notch) * 7 / TAU % 1 + 1) % 1 - 0.5) < 0.08 && dist > 0.2;
      return blend(blend(0x3a9a48, 0x1c5c2c, dist), 0x8fd87a, vein ? 0.35 : dist > 0.86 ? 0.3 : 0);
    });
    if (hash(pad, 9) > 0.45) { for (let petal = 0; petal < 6; petal++) { const a = petal / 6 * TAU + pad; r.disc(x + Math.cos(a) * ry * 0.7, y + Math.sin(a) * ry * 0.35, Math.max(0.7, ry * 0.3), dist => blend(0xfff0f6, 0xff7ab0, dist)); } r.disc(x, y, Math.max(0.5, ry * 0.2), () => 0xffd23a); }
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

// Drawn a pixel at a time, twice as fine across as down: hat with its bobble, brows, cheeks, moustache and a full beard over the collar.
const SANTA = [
  '....................rrrrrrrr',
  '.................rrrrrrrrrrrrrr',
  '...............rrrrrrrrrrrrrrrrrr',
  '.............rrrrrrrrrrrrrrrrRRrrrr',
  '............rrrrrrrrrrrrrrrrrrRRRrrrr',
  '...........rrrrrrrrrrrrrrrrrrrrRRRrrrr..ww',
  '..........rrrrrrrrrrrrrrrrrrrrrrRRRRrrrwwww',
  '..........rrrrrrrrrrrrrrrrrrrrrrrrRRRrwwwwww',
  '........wwwwwwwwwwwwwwwwwwwwwwwwwwww..swwwws',
  '.......wwwwwwwwwwwwwwwwwwwwwwwwwwwwww..ssss',
  '........sswwwwwwwwwwwwwwwwwwwwwwwwss',
  '.........FffffffffffffffffffffffffF',
  '.........FfwwwwwfffffffffffwwwwwfF',
  '.........FfffeeffffffffffffffeefffF',
  '.........FfffeeffffffnnffffffeefffF',
  '........FfppppfffffnnnnnnfffffppppfF',
  '........FffppwwwwwwfnnnnfwwwwwwppffF',
  '.......swwwwwwwwwwwwwwwwwwwwwwwwwwwws',
  '.......wwwwwwwwwwwwmmmmmmwwwwwwwwwwww',
  '.......wwwwswwwwwwwwmmmmwwwwwwwwswwww',
  '.......swwwwwwwswwwwwwwwwwwwswwwwwwws',
  '........wwwwwwwwwwwwwwwwwwwwwwwwwwww',
  '....rrrrrswwwwwwwwswwwwwwswwwwwwwwsrrrrr',
  '..rrrrrrrrrrswwwwwwwwwwwwwwwwwwsrrrrrrrrrr',
  'rrrrrrrrrrrrrrrswwwwwwwwwwwwsrrrrrrrrrrrrrrr',
  'RrrrrrrrrrrrrrrrrrrswwwwsrrrrrrrrrrrrrrrrrrR'
] as const;
// The man himself: a twinkle, a wink now and then, and the laugh written out beside him.
const santaClaus = fine(s => {
  const {r, W, H, t} = s;
  fill(s, (_, y) => blend(0x3a0d14, 0x160609, y / H));
  const flakes = (count: number, tone: number, pace: number): void => { for (let flake = 0; flake < count; flake++) { const x = ((hash(flake, 1) * W + Math.sin(t * 0.6 * pace + flake) * 5) % W + W) % W; r.set(Math.floor(x), Math.floor(fract(hash(flake, 2) + t * pace * (0.035 + 0.05 * hash(flake, 3))) * H), tone); } };
  flakes(Math.round(W * H / 120), 0xbb8888, 0.6);
  const scale = Math.max(1, Math.floor(H / SANTA.length)), wide = 44 * scale, laugh = kick(t) > 0.5, wink = fract(t / 4.5) < 0.07;
  const left = Math.round(W * (W > 150 ? 0.3 : 0.5) - wide / 2), top = Math.round((H - SANTA.length * scale) / 2 + Math.max(0, (H - SANTA.length * scale) / 2 > 1 ? Math.sin(t * Math.PI * 2) * 0.6 : 0));
  const tones: Record<string, number> = {r: 0xd8283c, R: 0x9c1828, w: 0xf2f6fb, s: 0xc3ccdc, f: 0xf2c6a0, F: 0xd9a57e, e: 0x14100e, n: 0xe8897a, p: 0xf09a8c, m: 0xa8323e};
  SANTA.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      let key = row[x]!;
      if (key === '.') continue;
      if (key === 'm' && !laugh) key = y === 18 ? 'w' : 's';
      // A wink closes the far eye to a line; a laugh creases both.
      if (key === 'e' && ((wink && x > 22) || laugh) && y === 13) key = 'f';
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) r.set(left + x * scale + dx, top + y * scale + dy, tones[key]!);
    }
  });
  // HO HO HO: one word per beat, each landing bright and settling to gold.
  if (W > 150) for (let word = 0; word < 3; word++) {
    const since = (t * 2 - word + 300) % 4;
    if (since > 3.2) continue;
    const size = Math.max(1, Math.floor(H / 18)), x = W * (0.58 + word * 0.13), y = H * (0.2 + 0.2 * word) - (since < 0.25 ? 1 : 0);
    letters(s, 'HO', x + 2, y + 1, size, () => 0x2a060c);
    letters(s, 'HO', x, y, size, (_, row) => blend(blend(0xfff0b0, 0xf6c453, row / (5 * size)), 0xffffff, since < 0.25 ? 0.6 : 0));
  }
  flakes(Math.round(W * H / 180), 0xf2f6fb, 1);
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

// A mirror ball turning over a lit floor, throwing hard beams of colour out across the room.
const disco = fine(s => {
  const {r, W, H, t, hue} = s;
  const beat = Math.floor(t * 2), thump = 0.45 + 0.55 * kick(t), floor = Math.round(H * 0.62), bx = W / 2, br = Math.max(2, Math.min(H * 0.21, W * 0.08)), by = br + Math.max(1, H * 0.07);
  fill(s, (x, y) => {
    if (y < floor) return blend(0x04040a, hue(0), 0.04 + 0.1 * (y / floor) ** 2);
    // The floor: big square tiles running back to the wall, each lit or dark for the length of a beat.
    const near = (y - floor + 0.5) / (H - floor), depth = 1 / (near * 0.85 + 0.18), wx = (x - bx) / W * depth * 5.2, wz = depth * 1.5;
    const ix = Math.floor(wx), iz = Math.floor(wz), fx = wx - ix, fz = wz - iz;
    if (fx < 0.05 || fz < 0.09) return 0x020206;
    const on = hash(ix * 3.1 + iz * 17.3, beat) > 0.5, tint = hue(hash(ix + 0.5, iz + 0.25) * 2 - 1);
    return blend(0x05050c, tint, (on ? 0.4 + 0.6 * thump : 0.12) * (0.35 + 0.65 * near));
  });
  // Beams: each leaves the ball along its own bearing and swings with it, ending in a pool of light where it lands.
  for (let beam = 0; beam < 12; beam++) {
    const a = beam / 12 * TAU + t * 0.3, lift = 0.22 + 0.5 * hash(beam, 1), tint = hue(beam / 12 * 2 - 1), dx = Math.cos(a), dy = Math.abs(Math.sin(a)) * 0.55 + lift * 0.5;
    const reach = Math.min(W * 0.55, H * 2.2), power = 0.55 + 0.45 * tri(t * 0.5 + beam * 0.37);
    let ex = bx, ey = by;
    for (let step = br * 1.1; step < reach; step += 0.5) {
      ex = bx + dx * step * 2; ey = by + dy * step;
      if (ey >= H - 1 || ex < 0 || ex >= W) break;
      r.add(Math.round(ex), Math.round(ey), tint, power * 0.75 * (1 - step / reach * 0.6));
      r.add(Math.round(ex), Math.round(ey) + 1, tint, power * 0.22);
    }
    if (ey > floor) for (let py = -1; py <= 1; py++) for (let px = -6; px <= 6; px++) r.add(Math.round(ex) + px, Math.round(ey) + py, tint, power * 0.7 * Math.max(0, 1 - Math.hypot(px / 6, py / 1.6)));
  }
  for (let y = 0; y < by - br; y++) { r.set(Math.round(bx), y, 0x9aa0b0); r.set(Math.round(bx) - 1, y, 0x4a5060); }
  // The ball: square mirrors in rings, each a flat facet that flashes as it turns to face the light.
  r.disc(bx, by, br + 0.6, () => 0x0c0e16);
  r.disc(bx, by, br, (_, x, y) => {
    const nx = (x + 0.5 - bx) / (br * 2), ny = (y + 0.5 - by) / br, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const rings = Math.max(4, Math.round(br * 1.1)), lat = Math.asin(clamp(ny, -1, 1)) / Math.PI * rings, lon = (Math.atan2(nx, nz) + t * 0.6) / Math.PI * rings * 1.5;
    const fi = Math.floor(lon), fj = Math.floor(lat), flash = hash(fi * 7.7 + fj * 3.1, Math.floor(t * 3 + hash(fi, fj) * 3));
    const facet = blend(0x232838, blend(0xcfd8ec, hue(hash(fi, fj) * 2 - 1), 0.4), (0.18 + 0.82 * flash ** 2) * (0.3 + 0.7 * nz));
    return flash > 0.9 ? 0xffffff : facet;
  });
  for (let glint = 0; glint < 4; glint++) {
    const a = t * 0.6 + glint * 1.7, gx = bx + Math.sin(a) * br * 1.5 * Math.cos(glint * 1.1), gy = by + Math.sin(glint * 2.3 + 1) * br * 0.6, power = tri(t * 1.1 + glint * 0.31) ** 5;
    for (let arm = -3; arm <= 3; arm++) { r.add(Math.round(gx) + arm * 2, Math.round(gy), 0xffffff, power * (1 - Math.abs(arm) / 4)); r.add(Math.round(gx), Math.round(gy) + arm, 0xffffff, power * (1 - Math.abs(arm) / 4)); }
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

/** Rows per unit of the engine's own drawing: as large as the panel allows, so the train fills most of its height. */
const trainScale = (W: number, H: number): number => Math.max(0.3, Math.min(H / 17, W / 95));
// A locomotive at speed. It pulls out of the station once, then runs for as long as the music does: the engine holds its place in the
// frame while the country, the poles and its own smoke stream past.
const steamTrain = fine(s => {
  const {r, W, H, t, accent} = s;
  const cruise = 46, away = 9, x = Math.min(1, t / away), run = cruise * (away * (x ** 3 - x ** 4 / 2) + Math.max(0, t - away)), pace = t < away ? smooth(x) : 1;
  const u = trainScale(W, H), rail = H - Math.max(1, Math.round(1.2 * u)), horizon = Math.round(rail - Math.min(9 * u, H * 0.42));
  const sky = [0x1c2a66, 0x5a4a8c, 0xd8706a, 0xffc078] as const;
  fill(s, (_, y) => y < rail ? along(sky, (y / Math.max(1, horizon)) ** 1.2) : 0x241c18);
  const sx = W * 0.2, sy = horizon - 2 * u;
  for (let y = 0; y < rail; y++) for (let px = 0; px < W; px++) { const dist = Math.hypot((px - sx) / 2, y - sy) / (H * 0.8); if (dist < 1) r.add(px, y, 0xff9a50, 0.4 * (1 - dist) ** 2); }
  r.disc(sx, sy, Math.max(1.3, 2.4 * u), dist => blend(0xfff6d8, 0xffc060, dist));
  // Country: two ranges of hills, a line of trees, then the fence and poles that flick past beside the track.
  for (const [far, tall, tone, seed] of [[0.012, 7, 0x4a3c74, 3], [0.03, 4.5, 0x2c2850, 5]] as const) for (let px = 0; px < W; px++) {
    const top = horizon + 1.5 * u - tall * u * (0.25 + 0.75 * noise((px + run * far * 40) * 0.012, seed));
    r.column(px, top, rail, blend(tone, along(sky, 0.8), seed === 3 ? 0.3 : 0));
  }
  for (let px = 0; px < W; px++) {
    const wx = px + run * 0.9, tree = Math.floor(wx / (12 * u + 4)), within = wx / (12 * u + 4) - tree, tallness = hash(tree, 9) > 0.35 ? (3 + 3 * hash(tree, 8)) * u : 0;
    r.column(px, rail - 1.2 * u - tallness * Math.max(0, 1 - Math.abs(within - 0.5) * (2.2 + hash(tree, 7))) ** 0.7, rail, 0x14182c);
  }
  for (let px = 0; px < W; px++) {
    const wx = px + run * 2, post = ((wx % (40 * u + 16)) + 40 * u + 16) % (40 * u + 16);
    if (post < 2) for (let y = Math.round(rail - 8.5 * u); y < rail; y++) r.set(px, y, 0x0e0c14);
    else r.plot(px, rail - 8 * u + 1.2 * u * (1 - (2 * post / (40 * u + 16) - 1) ** 2), 0x0e0c14, 0.7);
    if (post < 6 && post >= 2) r.set(px, Math.round(rail - 7.6 * u), 0x0e0c14);
  }
  // The platform it leaves behind: canopy, lamps and a sign, sliding off to the left in the first seconds.
  const station = W * 0.98 - run * 2;
  if (station > -W) for (let px = Math.max(0, Math.round(station - W * 1.1)); px < Math.min(W, station); px++) {
    const along2 = station - px;
    for (let y = Math.round(rail - 1.5 * u); y < rail; y++) r.set(px, y, 0x6a5a52);
    for (let y = Math.round(rail - 10.5 * u); y < Math.round(rail - 9.4 * u) + 1; y++) r.set(px, y, 0x3a1c1c);
    if (along2 % Math.round(22 * u + 6) < 2) for (let y = Math.round(rail - 9.4 * u); y < rail - 1.5 * u; y++) r.set(px, y, 0x1c1418);
    if (along2 % Math.round(22 * u + 6) === Math.round(11 * u + 3)) { r.set(px, Math.round(rail - 8.6 * u), 0xfff0c0); for (let glow = -4; glow <= 4; glow++) r.add(px + glow, Math.round(rail - 8.6 * u), 0xffc878, 0.45 * (1 - Math.abs(glow) / 5)); }
  }
  // Ballast, sleepers and the rail itself.
  for (let px = 0; px < W; px++) {
    const tie = (((px + run * 2) % (5 * u + 3)) + 5 * u + 3) % (5 * u + 3) < 2;
    for (let y = rail; y < H; y++) r.set(px, y, y === rail ? 0xb0b4c0 : tie ? 0x16100c : blend(0x3a302a, 0x241c18, noise(px + run * 2, y, 4)));
  }
  // Everything on the engine is placed in its own units: x from the back of the cab, y up from the rail.
  const front = Math.round(W * 0.88), ox = front - 31 * u * 2;
  const X = (v: number): number => Math.round(ox + v * u * 2), Y = (v: number): number => Math.round(rail - v * u);
  const box = (x0: number, y0: number, x1: number, y1: number, paint: number | ((px: number, y: number) => number)): void => { for (let y = Y(y1); y < Math.max(Y(y1) + 1, Y(y0)); y++) for (let px = X(x0); px < Math.max(X(x0) + 1, X(x1)); px++) r.set(px, y, typeof paint === 'number' ? paint : paint(px, y)); };
  const black = 0x14161c, iron = 0x2a2e38, brass = 0xe8b040, trim = blend(accent, 0x101018, 0.15), lit = 0xffd98a;
  const wheel = (cx: number, radius: number, spokes: number, tone: number): void => {
    const turn = run / (radius * u), ry = Math.max(0.8, radius * u);
    r.disc(X(cx), Y(radius), ry, (dist, px, y) => {
      const a = Math.atan2(y + 0.5 - Y(radius), (px + 0.5 - X(cx)) / 2) - turn;
      return dist > 0.74 ? tone : dist < 0.26 ? brass : Math.abs(((a * spokes / TAU % 1) + 1) % 1 - 0.5) > 0.3 ? blend(tone, 0xffffff, 0.12) : 0x0a0a0e;
    });
  };
  // Coaches and tender trail off the left edge.
  for (let coach = 1; coach <= 3; coach++) {
    const x0 = -15 - coach * 29;
    if (X(x0 + 28) < 0) break;
    box(x0, 2.4, x0 + 28, 8.4, (px, y) => y === Y(8.4) ? blend(trim, 0xffffff, 0.25) : y < Y(7.6) + 1 ? trim : (px - X(x0)) % Math.max(4, Math.round(8 * u)) < Math.max(2, Math.round(5 * u)) && y < Y(4.4) && y > Y(7.4) && px > X(x0 + 1.5) && px < X(x0 + 26.5) ? blend(lit, 0xffffff, 0.2 * noise(px * 0.2, coach, 3)) : blend(trim, 0x000000, y > Y(3.4) ? 0.45 : 0.2));
    box(x0 - 0.5, 8.4, x0 + 28.5, 9.2, 0x1c1e26);
    box(x0 + 28, 3, x0 + 29, 4, black);
    for (const at of [4, 8, 20, 24]) wheel(x0 + at, 1.25, 4, iron);
  }
  box(-14, 2.4, -1, 7.2, (_, y) => y === Y(7.2) ? brass : blend(black, trim, 0.35));
  for (let px = X(-13.5); px < X(-1.5); px++) r.column(px, rail - (7.2 + 1.3 * noise(px * 0.3, 2, 6)) * u, Y(7.2), 0x0a0a0c);
  box(-1, 2.8, 1, 3.6, black);
  for (const at of [-11.5, -7.5, -3.5]) wheel(at, 1.3, 4, iron);
  // The engine: cab, boiler in its bands, domes, chimney, smokebox and pilot.
  box(1, 2.6, 30, 3.3, iron);
  box(1.5, 3.3, 9, 10.2, (px, y) => px >= X(3.6) && px < X(7.4) && y >= Y(9.2) && y < Y(6.2) ? (px === X(5.4) ? black : blend(lit, 0xff9a40, 0.3 + 0.3 * noise(t * 3, y, 2))) : y > Y(4.4) ? blend(trim, 0x000000, 0.3) : trim);
  box(0.6, 10.2, 10, 11, 0x1c1e26);
  box(9, 3.6, 26, 8, (px, y) => { const up = (rail - y) / u, round = Math.abs(up - 5.8) / 2.2, band = (px - X(9)) % Math.max(5, Math.round(9 * u)) === 0; return band ? brass : blend(blend(black, 0x4a5262, clamp(1 - round) ** 0.6 * 0.7), 0x8a94a8, up > 6.6 && up < 7.3 ? 0.3 : 0); });
  box(26, 3.4, 28.6, 8.2, (_, y) => blend(0x0a0a0e, 0x2a2e38, clamp(1 - Math.abs((rail - y) / u - 5.8) / 2.4)));
  r.disc(X(28.6), Y(5.8), 2.4 * u, dist => blend(0x1c1e26, 0x08080c, dist), 1, Math.max(1, 1.2 * u));
  r.disc(X(18), Y(8), 1.5 * u, dist => blend(0xffe0a0, brass, dist), 1, 2.6 * u); box(16.7, 7.4, 19.3, 8, brass);
  r.disc(X(12.5), Y(8), 1.1 * u, () => iron, 1, 2.2 * u);
  box(24, 8, 26, 10.6, black); box(23.5, 10.6, 26.5, 11.4, (_, y) => y === Y(11.4) ? brass : black);
  box(28.4, 7.2, 29.6, 8.4, black); r.set(X(29.6), Y(7.9), 0xfff6d0);
  for (let beam = 1; beam < 14 * u; beam++) for (let spread = -Math.floor(beam / 9); spread <= beam / 9; spread++) r.add(X(29.6) + beam, Y(7.9) + spread, 0xffe9a0, 0.2 * (1 - beam / (14 * u)));
  for (let step = 0; step <= 3 * u * 2; step++) r.column(X(28.6) + step, rail - (2.8 - step / (3 * u * 2) * 2.4) * u, rail, step % 2 ? trim : blend(trim, 0x000000, 0.4));
  box(21.6, 1.4, 25.6, 3.2, (_, y) => y === Y(3.2) ? brass : iron);
  wheel(4.5, 1.4, 4, iron); wheel(27.2, 1.15, 4, iron); wheel(24.2, 1.15, 4, iron);
  const drivers = [10.2, 15, 19.8], crank = run / (2.25 * u);
  for (const at of drivers) wheel(at, 2.25, 8, 0x8a1c20);
  // Side rods: one bar joining the three cranks, and the main rod running back from the crosshead.
  const pin = (at: number): [number, number] => [X(at) + Math.cos(crank) * 1.25 * u * 2, Y(2.25) + Math.sin(crank) * 1.25 * u];
  const rod = (x0: number, y0: number, x1: number, y1: number, tone: number): void => { const steps = Math.ceil(Math.abs(x1 - x0)) || 1; for (let step = 0; step <= steps; step++) r.plot(Math.round(x0 + (x1 - x0) * step / steps), y0 + (y1 - y0) * step / steps, tone); };
  const [ax, ay] = pin(drivers[0]!), [bx2, by2] = pin(drivers[2]!), [mx, my] = pin(drivers[1]!);
  rod(ax, ay, bx2, by2, 0xd8dce6); rod(mx, my, X(22) + Math.cos(crank) * u, Y(2.3), 0xb0b6c4);
  for (const at of drivers) { const [px, py] = pin(at); r.set(Math.round(px), Math.round(py), brass); }
  // Smoke: a chuff for every turn of the wheels, each one left behind in the air as the engine runs on.
  const chimney = X(25), lip = Y(11.4), beat = 0.9 + pace * 5.6;
  for (let puff = Math.floor(t * beat); puff > Math.floor(t * beat) - 46; puff--) {
    const born = puff / beat, age = t - born;
    if (born < 0 || age < 0) continue;
    const bornX = Math.min(1, born / away), left = cruise * (away * (bornX ** 3 - bornX ** 4 / 2) + Math.max(0, born - away));
    const back = (run - left) * 1.6 * (1 - Math.exp(-age * 1.6)) + age * 3, px = chimney - back * u + Math.sin(puff * 1.7 + age) * age * 2 * u;
    const py = lip - (2.2 * (1 - Math.exp(-age * 1.1)) * 5 + age * 0.5 + hash(puff, 3)) * u, size = (0.9 + age * 1.5 + hash(puff, 2) * 0.6) * u, fade = clamp(1 - age / 6.5);
    if (px < -size * 2 || fade <= 0) continue;
    r.disc(px, py, size, (dist, _, y) => blend(blend(0xfff0e4, 0xc8a8b8, clamp((y - py) / size * 0.5 + 0.5)), 0x5a5068, clamp(age / 7 + dist * 0.2)), fade * (0.82 - 0.3 * hash(puff, 4)));
  }
  for (let hiss = 0; hiss < 14; hiss++) { const age = fract(t * 1.3 + hiss / 14), px = X(23.6) + age * 9 * u + Math.sin(hiss) * 2, py = Y(1.6) - age * 2.4 * u * (hiss % 3); r.mix(Math.round(px), Math.round(py), 0xffffff, 0.5 * (1 - age) * (1.2 - pace)); }
}, (g, _, mono) => {
  // The line's name on the tender, wherever there is room to letter it.
  const u = trainScale(g.w * 2, g.h * 2);
  if (u < 0.9) return;
  const front = Math.round(g.w * 2 * 0.88), x = Math.round((front - 31 * u * 2 - 10.5 * u * 2) / 2), y = Math.floor((g.h * 2 - Math.max(1, Math.round(1.2 * u)) - 4.8 * u) / 2);
  if (x >= 0) g.write(x, y, 'RADIO', mono ? '#e0e0e0' : '#e8b040');
});

const NUMERALS = [[14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 2, 4, 8, 31], [31, 2, 4, 2, 1, 17, 14], [2, 6, 10, 18, 31, 2, 2], [31, 16, 30, 1, 1, 17, 14], [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 8, 8], [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 2, 12]];
// A mileage counter for minutes listened: the last wheel never stops, and each wheel to its left only turns while the one beside it passes nine.
const odometer = fine(s => {
  const {r, W, H, t, accent, data} = s;
  const value = data?.listeningSeconds === undefined ? 123456 + t * 4.3 : Math.floor(data.listeningSeconds / 60);
  // Numerals are seven dots tall. Pick the largest that fits six wheels; narrow panels use half-width dots before dropping wheels.
  const tall = Math.floor((H - 2) / 9), size = Math.max(1, Math.min(tall, Math.floor(W / (6 * 14)))), dot = Math.floor(W / (6 * 14)) >= 1 ? size * 2 : 1;
  const wheels = Math.max(2, Math.min(6, Math.floor(W / (7 * dot)))), cellW = 7 * dot, cellH = Math.min(H, 9 * size), left = Math.floor((W - wheels * cellW) / 2), top = Math.floor((H - cellH) / 2);
  const drum = blend(0x0c0e14, accent, 0.1), ink = 0xf4f1e8, last = blend(accent, 0xffffff, 0.08), lastInk = 0x0a0b10;
  fill(s, () => 0x05060a);
  for (let wheel = 0; wheel < wheels; wheel++) {
    const place = wheels - 1 - wheel, turns = value / 10 ** place, digit = Math.floor(turns) % 10;
    // A wheel shows its whole digit until the wheel to its right is in the last tenth of a turn, then rolls with it.
    const roll = place === 0 ? fract(turns) : smooth(clamp(fract(turns) * 10 - 9)), paper = place === 0 ? last : drum, mark = place === 0 ? lastInk : ink;
    for (let y = 0; y < cellH; y++) for (let x = 0; x < cellW; x++) {
      const fy = y + roll * cellH, which = fy >= cellH ? (digit + 1) % 10 : digit, gy = Math.floor((fy % cellH) / size) - 1, gx = Math.floor(x / dot) - 1;
      const on = gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && (NUMERALS[which]![gy]! >> (4 - gx) & 1) === 1, curve = Math.abs(y / Math.max(1, cellH - 1) - 0.5) * 2;
      r.set(left + wheel * cellW + x, top + y, x === cellW - 1 && wheel < wheels - 1 ? 0x05060a : blend(on ? mark : paper, 0x000000, on ? curve ** 3 * 0.35 : curve ** 2 * 0.6));
    }
  }
  const rule = blend(0x05060a, accent, 0.6);
  for (let x = left - 2; x < left + wheels * cellW + 2; x++) { if (top > 0) r.set(x, top - 1, rule); if (top + cellH < H) r.set(x, top + cellH, rule); }
}, (g, _, mono) => {
  const tall = Math.floor((g.h * 2 - 2) / 9), size = Math.max(1, Math.min(tall, Math.floor(g.w * 2 / (6 * 14)))), below = Math.ceil((g.h * 2 + Math.min(g.h * 2, 9 * size)) / 4) + 1;
  const label = g.w >= 22 ? 'MINUTES LISTENED' : 'MIN';
  if (below < g.h) g.write(Math.floor((g.w - label.length) / 2), below, label, mono ? '#9a9a9a' : g.paint.ink(0.6));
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
  'steam-train': steamTrain,
  odometer,
  'musical-colors': musicalColors,
  'xplod-ring': xplodRing
};
