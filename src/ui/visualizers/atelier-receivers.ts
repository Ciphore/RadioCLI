import type {ThemeName} from '../../types.js';
import {fract, grid, mix, seconds, type Builder} from './cell-canvas.js';

const pad2 = (n: number): string => String(Math.floor(n)).padStart(2, '0');
const safe = (theme: ThemeName) => (hex: string): string => {
  if (theme !== 'mono') return hex;
  const [r, g, b] = [1, 3, 5].map(o => parseInt(hex.slice(o, o + 2), 16));
  const grey = Math.round(0.3 * r! + 0.59 * g! + 0.11 * b!).toString(16).padStart(2, '0');
  return `#${grey}${grey}${grey}`;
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
  'chess-match': chessMatch
};
