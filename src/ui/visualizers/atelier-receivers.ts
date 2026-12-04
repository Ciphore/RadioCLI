import type {ThemeName} from '../../types.js';
import {TAU, band, braille, clamp, fract, grid, hash, kick, mix, pixels, seconds, smooth, type Builder} from './cell-canvas.js';

const pad2 = (n: number): string => String(Math.floor(n)).padStart(2, '0');
const safe = (theme: ThemeName) => (hex: string): string => {
  if (theme !== 'mono') return hex;
  const [r, g, b] = [1, 3, 5].map(o => parseInt(hex.slice(o, o + 2), 16));
  const grey = Math.round(0.3 * r! + 0.59 * g! + 0.11 * b!).toString(16).padStart(2, '0');
  return `#${grey}${grey}${grey}`;
};

// 6. Exposed Swiss skeleton mechanical tourbillon watch movement: meshing phase-locked Braille gears, oscillating balance wheel & ruby jewels.
const tourbillon: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const b = braille(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#090c14'), plate = c('#131926');
  const gold = theme === 'mono' ? '#d4d4d4' : mix(c('#e0b354'), g.paint.accent, 0.28);
  const steel = c('#9aa8be'), ruby = theme === 'mono' ? '#f2f2f2' : c('#e82848'), blueHand = mix(g.paint.accent, '#ffffff', 0.35);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) g.set(x, y, ' ', steel, (x + y) % 4 === 0 ? bg : plate);
  const cx = b.dw / 2, cy = b.dh / 2, U = Math.max(4, Math.min(b.dh * 0.44, b.dw * 0.22));
  const drawGear = (gx: number, gy: number, r: number, teeth: number, angle: number, col: string, spokes: number): void => {
    const inner = r * 0.78, hub = r * 0.22;
    for (let i = 0; i < teeth * 4; i++) {
      const a = angle + i / (teeth * 4) * TAU;
      const rad = (i % 4 < 2) ? r : r * 0.87;
      const a2 = angle + (i + 1) / (teeth * 4) * TAU;
      const rad2 = ((i + 1) % 4 < 2) ? r : r * 0.87;
      b.line(gx + Math.cos(a) * rad, gy + Math.sin(a) * rad, gx + Math.cos(a2) * rad2, gy + Math.sin(a2) * rad2, col);
    }
    for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; b.dot(gx + Math.cos(a) * inner, gy + Math.sin(a) * inner, col); }
    for (let s = 0; s < spokes; s++) {
      const a = angle + s / spokes * TAU;
      b.line(gx + Math.cos(a) * hub, gy + Math.sin(a) * hub, gx + Math.cos(a) * inner, gy + Math.sin(a) * inner, col);
    }
  };
  // Four phase-locked meshing gears: central carriage, upper-left mainspring barrel, right intermediate wheel, lower seconds wheel.
  const tickStep = Math.floor(t * 4) / 4 + smooth(fract(t * 4)) * 0.25;
  const w1 = tickStep * 0.85;
  const rMain = U * 0.92, rLeft = U * 0.72, rRight = U * 0.58;
  const lx = cx - (rMain + rLeft) * 0.9, ly = cy - U * 0.22;
  const rx = cx + (rMain + rRight) * 0.92, ry = cy + U * 0.14;
  drawGear(lx, ly, rLeft, 14, -w1 * (rMain / rLeft) + 0.2, steel, 5);
  drawGear(rx, ry, rRight, 11, -w1 * (rMain / rRight) + 0.15, gold, 4);
  drawGear(cx, cy, rMain, 18, w1, gold, 3);
  // Oscillating balance wheel + breathing spiral hairspring inside the central tourbillon cage.
  const balA = Math.sin(t * 7.8) * 1.15, balR = rMain * 0.56;
  for (let i = 0; i < 56; i++) { const a = i / 56 * TAU; b.dot(cx + Math.cos(a) * balR, cy + Math.sin(a) * balR, blueHand); }
  b.line(cx - Math.cos(balA) * balR, cy - Math.sin(balA) * balR, cx + Math.cos(balA) * balR, cy + Math.sin(balA) * balR, blueHand);
  for (let i = 0; i < 40; i++) {
    const f = i / 40, a = f * TAU * 2.4 + balA * 0.5, sr = (0.1 + 0.34 * f * (1 + 0.12 * Math.sin(t * 7.8))) * balR;
    b.dot(cx + Math.cos(a) * sr, cy + Math.sin(a) * sr, mix(blueHand, '#ffffff', 0.3));
  }
  // Sweeping seconds hand on the right sub-wheel.
  const secA = tickStep * 1.2 - Math.PI / 2;
  b.line(rx, ry, rx + Math.cos(secA) * rRight * 0.85, ry + Math.sin(secA) * rRight * 0.85, blueHand);
  b.flush(plate);
  // Glowing ruby jewel bearings at every pivot.
  for (const [jx, jy] of [[cx, cy], [lx, ly], [rx, ry]]) {
    g.set(Math.round(jx! / 2), Math.round(jy! / 4), '●', ruby, plate, true);
  }
  if (g.w >= 32 && g.h >= 6) {
    g.write(2, 0, 'TOURBILLON', gold, bg);
    g.write(g.w - 11, 0, '28800 VPH', steel, bg);
    g.write(2, g.h - 1, 'SWISS MADE', mix(plate, steel, 0.5), bg);
    g.write(g.w - 11, g.h - 1, '21 JEWELS', ruby, bg);
  }
  return g.finish();
};

// 9. Gothic cathedral stained-glass rose window: 12-fold stone tracery mullions illuminated by a traversing diagonal sunbeam.
const roseWindow: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const p = pixels(g);
  const t = seconds(pulse);
  const c = safe(theme);
  const wall = c('#0b0b10'), stone = c('#181920');
  const cx = p.pw / 2, cy = p.ph / 2, R = Math.max(3, Math.min(p.ph * 0.47, p.pw * 0.38));
  const beamCenter = Math.sin(t * 0.32) * R * 1.15;
  const swell = 0.85 + 0.3 * kick(t);
  for (let y = 0; y < p.ph; y++) {
    for (let x = 0; x < p.pw; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy) / R;
      if (d > 1.04) {
        // Subtle nave dust motes catching stray light outside the rose.
        const mote = hash(x * 13 + y, Math.floor(t * 0.7)) > 0.996 ? 0.35 : 0;
        p.px(x, y, mix(wall, g.paint.accent, mote));
        continue;
      }
      if (d > 0.96) { p.px(x, y, stone); continue; }
      const ang = (Math.atan2(dy, dx) + TAU) % TAU;
      const sector = Math.floor(ang / TAU * 12), secF = fract(ang / TAU * 12);
      const petalRib = Math.abs(secF - 0.5) > 0.44 && d > 0.18;
      const ringRib = Math.abs(d - 0.2) < 0.045 || Math.abs(d - 0.58) < 0.042 || Math.abs(d - 0.82) < 0.04;
      const archRib = d > 0.58 && d < 0.82 && Math.abs((d - 0.58) / 0.24 - Math.sin(secF * Math.PI) * 0.85) < 0.08;
      if (petalRib || ringRib || archRib) { p.px(x, y, stone); continue; }
      // Jewel-toned stained glass color per ring & petal, lit dynamically by the diagonal sunbeam.
      const hueShift = d < 0.2 ? 0.0 : d < 0.58 ? (sector % 2 ? 0.75 : -0.65) : d < 0.82 ? (sector % 3 - 1) * 0.85 : (sector % 2 ? -0.85 : 0.9);
      const jewel = g.paint.fan(hueShift + Math.sin(t * 0.15) * 0.2);
      const beamDist = Math.abs((dx * 0.75 + dy * 0.65) - beamCenter);
      const sun = Math.exp(-(beamDist * beamDist) / Math.max(18, R * R * 0.28)) * swell;
      const bandBoost = band(sector * 1.8, t) * 0.28;
      const litGlass = mix(mix(wall, jewel, 0.42 + bandBoost), mix(jewel, '#ffffff', 0.48), clamp(sun));
      p.px(x, y, litGlass);
    }
  }
  p.flush();
  return g.finish();
};

// 12. Historic Grandmaster Chess Match (Paul Morphy's 1858 Opera Game) playing move-by-move with clocks & algebraic log.
const OPERA_MOVES: [number, number, number, number, string][] = [
  [6, 4, 4, 4, '1. e4'], [1, 4, 3, 4, 'e5'], [7, 6, 5, 5, '2. Nf3'], [1, 3, 2, 3, 'd6'],
  [6, 3, 4, 3, '3. d4'], [0, 2, 4, 6, 'Bg4'], [4, 3, 3, 4, '4. dxe5'], [4, 6, 5, 5, 'Bxf3'],
  [7, 3, 5, 5, '5. Qxf3'], [2, 3, 3, 4, 'dxe5'], [7, 5, 4, 2, '6. Bc4'], [0, 6, 2, 5, 'Nf6'],
  [5, 5, 5, 1, '7. Qb3'], [0, 3, 1, 4, 'Qe7'], [7, 1, 5, 2, '8. Nc3'], [1, 2, 2, 2, 'c6'],
  [7, 2, 3, 6, '9. Bg5'], [1, 1, 3, 1, 'b5'], [5, 2, 3, 1, '10. Nxb5'], [2, 2, 3, 1, 'cxb5'],
  [4, 2, 3, 1, '11. Bxb5+'], [0, 1, 1, 3, 'Nbd7'], [7, 4, 7, 2, '12. O-O-O'], [0, 0, 0, 3, 'Rd8'],
  [7, 3, 1, 3, '13. Rxd7'], [0, 3, 1, 3, 'Rxd7'], [7, 7, 7, 3, '14. Rd1'], [1, 4, 2, 4, 'Qe6'],
  [3, 1, 1, 3, '15. Bxd7+'], [2, 5, 1, 3, 'Nxd7'], [5, 1, 0, 1, '16. Qb8+'], [1, 3, 0, 1, 'Nxb8'],
  [7, 3, 0, 3, '17. Rd8#']
];
const INITIAL_BOARD = ['♜♞♝♛♚♝♞♜', '♟♟♟♟♟♟♟♟', '........', '........', '........', '........', '♙♙♙♙♙♙♙♙', '♖♘♗♕♔♗♘♖'];
const chessMatch: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const c = safe(theme);
  const bg = c('#0c0e14'), frame = c('#241d18'), litSq = theme === 'mono' ? '#a8a8a8' : mix(c('#d9c4a3'), g.paint.accent, 0.14);
  const darkSq = theme === 'mono' ? '#585858' : mix(c('#7a593f'), g.paint.accent, 0.16);
  const hiFrom = mix(darkSq, g.paint.accent, 0.45), hiTo = mix(litSq, g.paint.fan(0.9), 0.55);
  const whitePc = '#ffffff', blackPc = c('#101218'), ink = mix(bg, g.paint.accent, 0.8), dim = mix(bg, g.paint.accent, 0.42);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) g.set(x, y, ' ', ink, bg);
  // Replay Morphy's 1858 Opera Game up to the current ply.
  const ply = Math.floor(t / 1.35) % (OPERA_MOVES.length + 3);
  const board = INITIAL_BOARD.map(row => [...row]);
  let last: [number, number, number, number] | null = null;
  let captured = false;
  for (let m = 0; m < Math.min(ply, OPERA_MOVES.length); m++) {
    const [r0, c0, r1, c1] = OPERA_MOVES[m]!;
    captured = board[r1]![c1] !== '.';
    const piece = board[r0]![c0]!;
    board[r0]![c0] = '.';
    board[r1]![c1] = piece;
    // Handle white queenside castling on move 12 (ply index 22).
    if (m === 22) { board[7]![0] = '.'; board[7]![3] = '♖'; }
    last = [r0, c0, r1, c1];
  }
  const hasLog = g.w >= 42 && g.h >= 9;
  const sqW = g.w >= 24 ? 2 : 1;
  const boardW = 8 * sqW, boardH = Math.min(8, g.h);
  const bx = hasLog ? Math.max(2, Math.floor((g.w * 0.54 - boardW) / 2)) : Math.max(0, Math.floor((g.w - boardW) / 2));
  const by = Math.max(0, Math.floor((g.h - boardH) / 2));
  const rowOff = Math.max(0, 8 - boardH);
  const flashCap = captured && fract(t / 1.35) < 0.25;
  for (let r = 0; r < boardH; r++) {
    const br = r + Math.floor(rowOff / 2);
    if (bx >= 2) g.write(bx - 2, by + r, String(8 - br), dim, bg);
    for (let col = 0; col < 8; col++) {
      const isFrom = last && last[0] === br && last[1] === col;
      const isTo = last && last[2] === br && last[3] === col;
      const sqBg = isTo ? (flashCap ? g.paint.fan(0.95) : hiTo) : isFrom ? hiFrom : (br + col) % 2 === 0 ? litSq : darkSq;
      const pc = board[br]![col]!;
      const isWhite = '♔♕♖♗♘♙'.includes(pc);
      const sx = bx + col * sqW;
      g.set(sx, by + r, pc === '.' ? ' ' : pc, isWhite ? whitePc : blackPc, sqBg, isWhite);
      if (sqW === 2) g.set(sx + 1, by + r, ' ', isWhite ? whitePc : blackPc, sqBg);
    }
  }
  if (by + boardH < g.h && sqW === 2) g.write(bx, by + boardH, 'a b c d e f g h ', dim, bg);
  if (by > 0 && bx >= 1) g.write(bx, by - 1, '─'.repeat(boardW), frame, bg);
  if (hasLog) {
    const lx = bx + boardW + 4;
    const isMate = ply >= OPERA_MOVES.length;
    g.write(lx, 1, 'OPERA GAME 1858', g.paint.accent, bg);
    const wSec = Math.max(0, 300 - Math.floor(ply * 4.5)), bSec = Math.max(0, 300 - Math.floor(ply * 5.2));
    g.write(lx, 2, `♔ ${pad2(wSec / 60)}:${pad2(wSec % 60)}  ♚ ${pad2(bSec / 60)}:${pad2(bSec % 60)}`, ink, bg);
    const shown = Math.min(ply, OPERA_MOVES.length);
    const startPair = Math.max(0, Math.floor((shown - 1) / 2) - Math.max(1, g.h - 7));
    for (let row = 0; row < Math.min(g.h - 5, 8); row++) {
      const pIdx = (startPair + row) * 2;
      if (pIdx >= shown) break;
      const wMove = OPERA_MOVES[pIdx]![4], bMove = pIdx + 1 < shown ? ' ' + OPERA_MOVES[pIdx + 1]![4] : '';
      const latest = pIdx + 1 >= shown - 1;
      g.write(lx, 4 + row, (wMove + bMove).slice(0, Math.max(1, g.w - lx - 1)), latest ? '#ffffff' : dim, bg);
    }
    if (g.h >= 6) g.write(lx, g.h - 1, isMate ? '★ 1-0 CHECKMATE' : ply % 2 ? '♚ BLACK TO MOVE' : '♔ WHITE TO MOVE', isMate ? g.paint.fan(0.95) : g.paint.accent, bg);
  }
  return g.finish();
};

export const atelierReceiverBuilders = {
  tourbillon,
  'rose-window': roseWindow,
  'chess-match': chessMatch
};
