import type {ThemeName} from '../../types.js';
import {TAU, band, braille, clamp, fract, grid, hash, kick, mix, pixels, seconds, smooth, stroke, type Builder, type Pixels} from './cell-canvas.js';
const safe = (theme: ThemeName) => (hex: string): string => {
  if (theme !== 'mono') return hex;
  const [r, g, b] = [1, 3, 5].map(o => parseInt(hex.slice(o, o + 2), 16));
  const grey = Math.round(0.3 * r! + 0.59 * g! + 0.11 * b!).toString(16).padStart(2, '0');
  return `#${grey}${grey}${grey}`;
};
const oelGlass = (p: Pixels, accent: string, bg: string): void => {
  const rowA = mix(bg, accent, 0.04), rowB = mix(bg, accent, 0.08);
  for (let y = 0; y < p.ph; y++) {
    const tone = y % 2 ? rowA : rowB;
    for (let x = 0; x < p.pw; x++) p.px(x, y, tone);
  }
};
const discPx = (p: Pixels, cx: number, cy: number, rx: number, ry: number, color: string): void => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / Math.max(0.5, rx), dy = (y + 0.5 - cy) / Math.max(0.5, ry);
      if (dx * dx + dy * dy <= 1) p.px(x, y, color);
    }
  }
};

// Pioneer OEL midnight boulevard cruise: parallax dot-matrix skyline, streetlights, and cowl equalizer.
const oelCityCruise: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#040710'), lit = mix(g.paint.accent, '#ffffff', 0.35), mid = g.paint.accent, dim = mix(bg, mid, 0.25), dark = mix(bg, mid, 0.12);
  oelGlass(p, mid, bg);
  const roadY = Math.max(2, Math.floor(p.ph * 0.74));
  // Far slow skyline silhouettes.
  for (let x = 0; x < p.pw; x++) {
    const wx = Math.floor((x + t * 4) / 7);
    const bh = Math.floor((0.2 + 0.45 * hash(wx, 21)) * roadY);
    for (let y = roadY - bh; y < roadY; y++) {
      const win = (x + Math.floor(t * 4)) % 2 === 0 && y % 2 === 0 && hash(wx * 13 + y, 22) > 0.48;
      p.px(x, y, win ? dim : dark);
    }
  }
  // Midground faster towers + lit billboards + rooftop beacons.
  for (let x = 0; x < p.pw; x++) {
    const sx = x + Math.floor(t * 11), bx = Math.floor(sx / 10);
    if (hash(bx, 31) < 0.32) continue;
    const bh = Math.floor((0.22 + 0.5 * hash(bx, 32)) * roadY);
    const top = roadY - bh;
    for (let y = top; y < roadY; y++) {
      const edge = sx % 10 === 0 || sx % 10 === 9 || y === top;
      const win = sx % 2 === 1 && y % 2 === 1 && hash(bx * 7 + y, 33) > 0.42;
      p.px(x, y, edge ? mid : win ? lit : mix(bg, mid, 0.16));
    }
    if (sx % 10 === 5 && top > 2 && fract(t * 1.5 + hash(bx, 34)) < 0.5) p.px(x, top - 1, g.paint.fan(0.95));
  }
  // Foreground passing streetlights & boulevard reflections.
  const lampGap = 18, shift = Math.floor(t * 24);
  for (let x = 0; x < p.pw; x++) {
    const mod = ((x + shift) % lampGap + lampGap) % lampGap;
    if (mod === 0) {
      for (let y = Math.floor(roadY * 0.48); y < roadY; y++) p.px(x, y, mid);
      p.px(x, Math.floor(roadY * 0.48), lit);
      p.px(x + 1, Math.floor(roadY * 0.48), lit);
    }
    // Boulevard asphalt and passing dashed lane line.
    for (let y = roadY; y < p.ph; y++) {
      const dash = y === roadY + Math.max(1, Math.floor((p.ph - roadY) * 0.4)) && ((x + shift * 2) % 10) < 5;
      p.px(x, y, y === roadY ? mid : dash ? lit : bg);
    }
  }
  p.flush();
  if (g.w >= 26 && g.h >= 5) g.write(1, 0, 'NIGHT CRUISE  FM 99.5', dim, bg);
  return g.finish();
};

// Classic 2001 car-stereo dot-matrix silhouette groovers on a perspective checker floor with side EQ towers.
const oelDancers: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#05060f'), lit = mix(g.paint.accent, '#ffffff', 0.35), mid = g.paint.accent, hot = g.paint.fan(0.92), dim = mix(bg, mid, 0.24);
  oelGlass(p, mid, bg);
  const floorY = Math.max(2, Math.floor(p.ph * 0.72));
  // Perspective dance floor tiles pulsing on the beat.
  for (let y = floorY; y < p.ph; y++) {
    const near = (y - floorY + 1) / Math.max(1, p.ph - floorY);
    const depth = 1 / (near + 0.12);
    for (let x = 0; x < p.pw; x++) {
      const wx = Math.floor((x - p.pw / 2) * depth * 0.14), wz = Math.floor(depth * 1.8 - t * 2.2);
      const checker = (wx + wz) & 1;
      p.px(x, y, y === floorY ? mid : checker ? mix(bg, mid, 0.2 + 0.25 * kick(t) * near) : bg);
    }
  }
  // Articulated pixel groovers dancing in sync with the 120 BPM kick.
  const count = p.pw >= 52 ? 3 : p.pw >= 26 ? 2 : 1;
  const hScale = Math.max(0.4, Math.min(1.15, (floorY - 2) / 14));
  for (let i = 0; i < count; i++) {
    const cx = p.pw * ((i + 1) / (count + 1));
    const phase = t * Math.PI * 2 + i * 1.4;
    const bounce = Math.abs(Math.sin(phase)) * 2.1 * hScale;
    const sway = Math.sin(phase * 0.5) * 2.5 * hScale;
    const hipY = floorY - 5.2 * hScale - bounce, shoulderY = hipY - 4.6 * hScale, headY = shoulderY - 2.6 * hScale;
    const tone = i === Math.floor(count / 2) ? lit : mid;
    discPx(p, cx + sway * 0.6, headY, 1.5 * hScale, 1.5 * hScale, lit);
    stroke(p, cx + sway * 0.4, shoulderY, cx + sway * 0.15, hipY, Math.max(0.6, 1.15 * hScale), tone);
    // Arms pumping on alternate beats.
    const lArmY = shoulderY + Math.sin(phase) * 3.8 * hScale - 1.2 * hScale;
    const rArmY = shoulderY - Math.sin(phase) * 3.8 * hScale - 1.2 * hScale;
    stroke(p, cx + sway * 0.4, shoulderY + 0.5, cx + sway * 0.4 - 4.2 * hScale, lArmY, Math.max(0.5, 0.75 * hScale), lit);
    stroke(p, cx + sway * 0.4, shoulderY + 0.5, cx + sway * 0.4 + 4.2 * hScale, rArmY, Math.max(0.5, 0.75 * hScale), lit);
    // Stepping legs & knees.
    const step = Math.sin(phase) * 2.4 * hScale;
    stroke(p, cx + sway * 0.15, hipY, cx - 2.3 * hScale + step * 0.5, floorY - 0.8, Math.max(0.5, 0.85 * hScale), tone);
    stroke(p, cx + sway * 0.15, hipY, cx + 2.3 * hScale - step * 0.5, floorY - 0.8, Math.max(0.5, 0.85 * hScale), tone);
  }
  // Flanking left & right segmented equalizer towers.
  if (p.pw >= 22) {
    const towerH = Math.max(2, floorY - 3);
    for (const side of [0, 1]) {
      for (let col = 0; col < 2; col++) {
        const bx = side ? p.pw - 2 - col * 3 : 1 + col * 3;
        const lv = Math.round(band(side * 6 + col * 3, t) * towerH / 2);
        for (let seg = 0; seg < towerH / 2; seg++) {
          const on = seg <= lv;
          const colTone = on ? (seg > towerH * 0.36 ? hot : lit) : dim;
          p.px(bx, floorY - 2 - seg * 2, colTone);
          p.px(bx + 1, floorY - 2 - seg * 2, colTone);
        }
      }
    }
  }
  p.flush();
  if (g.w >= 28 && g.h >= 5) {
    g.write(Math.floor(g.w / 2) - 5, 0, 'DEMO  GROOVE', dim, bg);
  }
  return g.finish();
};

// Nighttime twin analog-digital car dashboard cluster: braille RPM tachometer + speed/boost gauge & gear indicator.
const carTachometer: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#07090e'), lit = mix(g.paint.accent, '#ffffff', 0.3), mid = g.paint.accent, red = c('#ff3b30'), dim = mix(bg, mid, 0.25);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) g.set(x, y, ' ', mid, bg);
  const dual = g.w >= 38;
  const dials = dual ? [0.27, 0.73] : [0.5];
  const r = Math.max(4, Math.min(b.dh * 0.44, b.dw * (dual ? 0.21 : 0.42)));
  const cy = b.dh * 0.54;
  // Engine cycle revs smoothly through gears with crisp shift drops.
  const cycle = fract(t * 0.28);
  const rpm = clamp(0.22 + (cycle < 0.78 ? cycle / 0.78 * 0.68 : 0.9 - (cycle - 0.78) * 3.1) + 0.08 * band(2, t) + 0.06 * kick(t));
  const mph = clamp(0.28 + 0.45 * smooth(0.5 + 0.5 * Math.sin(t * 0.45)) + 0.2 * band(7, t));
  dials.forEach((pos, idx) => {
    const cx = b.dw * pos;
    const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
    for (let i = 0; i <= 96; i++) {
      const f = i / 96, a = start + f * sweep;
      const col = idx === 0 && f > 0.78 ? red : dim;
      b.dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, col);
      if (idx === 0 && f > 0.78) b.dot(cx + Math.cos(a) * (r - 1.5), cy + Math.sin(a) * (r - 1.5), red);
    }
    const ticks = 8;
    for (let k = 0; k <= ticks; k++) {
      const f = k / ticks, a = start + f * sweep;
      b.line(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a) * (r - 3.5), cy + Math.sin(a) * (r - 3.5), idx === 0 && f > 0.74 ? red : mid);
    }
    const val = idx === 0 ? rpm : mph;
    const na = start + val * sweep;
    b.line(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18, cx + Math.cos(na) * (r - 2), cy + Math.sin(na) * (r - 2), idx === 0 && val > 0.78 ? red : lit);
    b.dot(cx, cy, lit);
  });
  b.flush(bg);
  if (g.h >= 5 && g.w >= 16) {
    const gx = Math.floor(g.w * dials[0]!);
    g.write(gx - 1, Math.min(g.h - 1, Math.floor(g.h * 0.78)), 'RPM', dim, bg);
    if (dual) {
      g.write(Math.floor(g.w * dials[1]!) - 1, Math.min(g.h - 1, Math.floor(g.h * 0.78)), 'MPH', dim, bg);
      const midX = Math.floor(g.w / 2);
      const gear = 1 + Math.floor(cycle * 5);
      g.write(midX - 2, Math.max(0, Math.floor(g.h * 0.35)), `[ ${gear} ]`, lit, bg);
      g.write(midX - 3, Math.min(g.h - 1, Math.floor(g.h * 0.62)), String(84210 + Math.floor(t * 3)).padStart(6, '0'), mid, bg);
      g.write(midX - 4, g.h - 1, 'FM ST DSP', kick(t) > 0.4 ? lit : dim, bg);
    }
  }
  return g.finish();
};

// Early-2000s Sony Xplod / Alpine concentric rotary dial head unit with radial spectrum wedges and wing meters.
const xplodRing: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#060812'), bezel = c('#181c28'), lit = mix(g.paint.accent, '#ffffff', 0.36), mid = g.paint.accent, hot = g.paint.fan(0.95), dim = mix(bg, mid, 0.22);
  for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) p.px(x, y, y < 2 || y >= p.ph - 2 ? bezel : bg);
  const cx = p.pw / 2, cy = p.ph / 2;
  const maxR = Math.max(3, Math.min(p.ph * 0.44, p.pw * 0.26));
  const innerR = maxR * 0.42, midR = maxR * 0.62;
  const sectors = 24;
  for (let y = Math.floor(cy - maxR - 1); y <= Math.ceil(cy + maxR + 1); y++) {
    for (let x = Math.floor(cx - maxR - 1); x <= Math.ceil(cx + maxR + 1); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d > maxR + 0.5) continue;
      const ang = (Math.atan2(dy, dx) + TAU) % TAU;
      const rotAng = (ang - t * 0.45 + TAU * 4) % TAU;
      const sec = Math.floor(rotAng / TAU * sectors);
      const secFrac = fract(rotAng / TAU * sectors);
      if (d >= midR) {
        if (secFrac < 0.14 || secFrac > 0.86) continue;
        const lv = band((sec % 12) * 1.9, t);
        const reach = midR + (maxR - midR) * clamp(0.18 + lv * 0.92);
        p.px(x, y, d <= reach ? (d > midR + (maxR - midR) * 0.72 ? hot : mix(mid, lit, (d - midR) / Math.max(1, maxR - midR))) : dim);
      } else if (d >= innerR) {
        const sweep = fract((ang - t * 1.4) / TAU);
        p.px(x, y, sweep < 0.28 + 0.4 * kick(t) ? lit : dim);
      } else if (d < innerR * 0.85) {
        p.px(x, y, mix(bg, mid, 0.08 + 0.12 * kick(t)));
      }
    }
  }
  // Left & right slanted wing level meters on wider viewports.
  if (p.pw >= 46) {
    const wingW = Math.floor((p.pw / 2 - maxR - 4) / 2);
    for (const side of [-1, 1]) {
      for (let seg = 0; seg < wingW; seg++) {
        const lv = band(seg * 1.8 + (side > 0 ? 5 : 0), t);
        const tall = Math.max(1, Math.round(lv * p.ph * 0.32));
        const x = Math.round(cx + side * (maxR + 3 + seg * 2));
        for (let dy = -tall; dy <= tall; dy++) p.px(x, Math.round(cy + dy), Math.abs(dy) > p.ph * 0.22 ? hot : mid);
      }
    }
  }
  p.flush();
  if (g.w >= 26 && g.h >= 5) {
    g.write(2, 0, 'XPLOD  EQ3', lit, bezel);
    g.write(g.w - 11, 0, 'BBE  LOUD', dim, bezel);
    g.write(Math.floor(g.w / 2) - 2, Math.floor(g.h / 2), '101.9', lit, bg);
    g.write(2, g.h - 1, 'FM1  STEREO', mid, bezel);
    g.write(g.w - 10, g.h - 1, '4x52W DSP', dim, bezel);
  }
  return g.finish();
};

// Open-reel studio tape deck: twin machined 3-spoke aluminum reels, routed magnetic tape, head block & twin VU strips.
const reelToReel: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const plate = c('#272b34'), lower = c('#12151c'), metal = c('#c8ceda'), tape = c('#3d2518'), lit = g.paint.accent, hot = g.paint.fan(0.95);
  const split = Math.floor(p.ph * 0.72);
  for (let y = 0; y < p.ph; y++) for (let x = 0; x < p.pw; x++) p.px(x, y, y < split ? mix(plate, '#000000', y / Math.max(1, p.ph) * 0.25) : lower);
  const reelR = Math.max(2.5, Math.min(split * 0.44, p.pw * 0.2));
  const cy = Math.max(reelR + 1, split * 0.5);
  const lx = p.pw * 0.29, rx = p.pw * 0.71;
  const progress = fract(t / 70);
  const packL = reelR * (0.45 + 0.48 * (1 - progress)), packR = reelR * (0.45 + 0.48 * progress);
  // Routed magnetic tape around tension rollers and across the center play head block.
  const headY = Math.min(p.ph - 3, split + Math.max(1, Math.floor((p.ph - split) * 0.38)));
  const rollL = lx - reelR * 0.55, rollR = rx + reelR * 0.55;
  stroke(p, lx - packL * 0.75, cy + packL * 0.65, rollL, headY, 0.5, tape);
  stroke(p, rollL, headY, rollR, headY, 0.5, tape);
  stroke(p, rollR, headY, rx + packR * 0.75, cy + packR * 0.65, 0.5, tape);
  discPx(p, rollL, headY, 1.1, 1.1, metal);
  discPx(p, rollR, headY, 1.1, 1.1, metal);
  // Center head block housing.
  const hbW = Math.max(4, Math.floor(p.pw * 0.14));
  for (let y = headY - 2; y <= headY + 1; y++) for (let x = Math.floor(p.pw / 2 - hbW / 2); x <= Math.floor(p.pw / 2 + hbW / 2); x++) p.px(x, y, c('#434958'));
  p.px(Math.floor(p.pw / 2), headY - 1, fract(t * 2) < 0.5 ? hot : lit);
  // Two rotating 3-spoke NAB aluminum reels.
  [[lx, packL, t * 2.2], [rx, packR, t * (2.2 * (packL / Math.max(1, packR)))]].forEach(([cx, pack, spin]) => {
    for (let y = Math.floor(cy - reelR); y <= Math.ceil(cy + reelR); y++) {
      for (let x = Math.floor(cx! - reelR); x <= Math.ceil(cx! + reelR); x++) {
        const dx = x + 0.5 - cx!, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
        if (d > reelR) continue;
        const a = Math.atan2(dy, dx) + spin!;
        const cutout = d > reelR * 0.34 && d < reelR * 0.84 && Math.cos(a * 3) > 0.25;
        if (d < reelR * 0.22) p.px(x, y, c('#14161c'));
        else if (d < reelR * 0.34) p.px(x, y, lit);
        else if (cutout) p.px(x, y, d < pack! ? tape : lower);
        else p.px(x, y, d > reelR * 0.9 ? mix(metal, '#ffffff', 0.25) : metal);
      }
    }
  });
  p.flush();
  if (g.h >= 6 && g.w >= 26) {
    const barW = Math.max(4, Math.min(18, Math.floor((g.w - 16) / 2)));
    const lLv = Math.round(band(2, t) * barW), rLv = Math.round(band(6, t) * barW);
    g.write(2, g.h - 1, 'L ' + '▮'.repeat(lLv) + '▯'.repeat(barW - lLv), lLv > barW * 0.78 ? hot : lit, lower);
    g.write(g.w - barW - 4, g.h - 1, 'R ' + '▮'.repeat(rLv) + '▯'.repeat(barW - rLv), rLv > barW * 0.78 ? hot : lit, lower);
    g.write(Math.floor(g.w / 2) - 2, g.h - 1, String(Math.floor(t * 4) % 10000).padStart(4, '0'), metal, lower);
  }
  return g.finish();
};

export const oelReceiverBuilders = {
  'oel-city-cruise': oelCityCruise,
  'oel-dancers': oelDancers,
  'car-tachometer': carTachometer,
  'xplod-ring': xplodRing,
  'reel-to-reel': reelToReel,
};
