import {mulberry} from '../visualizers/cell-canvas.js';
import {fill, paint, picture} from './draw.js';
import type {Game} from './types.js';

// Pieces are 1..6 (pawn, knight, bishop, rook, queen, king), positive for White and negative for Black. Square 0 is a8, 63 is h1.
type Move = {from: number; to: number; promote?: number; castle?: number; passant?: number; double?: boolean};
type Position = {board: Int8Array; white: boolean; castling: number; passant: number};
type State = Position & {
  cursor: number; picked: number; targets: Move[]; last?: Move; think?: Think; seen: Map<string, number>;
  log: string[]; taken: number[]; result: '' | 'checkmate' | 'stalemate' | 'draw'; winner: number; quiet: number;
};
const START = [-4, -2, -3, -5, -6, -3, -2, -4, -1, -1, -1, -1, -1, -1, -1, -1, ...new Array<number>(32).fill(0), 1, 1, 1, 1, 1, 1, 1, 1, 4, 2, 3, 5, 6, 3, 2, 4];
const VALUE = [0, 100, 320, 330, 500, 900, 20000];
const KNIGHT_DX = Int8Array.from([1, 2, 2, 1, -1, -2, -2, -1]);
const KNIGHT_DY = Int8Array.from([2, 1, -1, -2, -2, -1, 1, 2]);
const LINE_DX = Int8Array.from([1, -1, 0, 0, 1, 1, -1, -1]);
const LINE_DY = Int8Array.from([0, 0, 1, -1, 1, -1, 1, -1]);
const LETTERS = ' PNBRQK', FIGURES = ' ♟♞♝♜♛♚';
// Each piece as an eight-by-eight picture, for boards large enough to show one.
const PIECES = [[],
  ['........', '...XX...', '..XXXX..', '...XX...', '...XX...', '..XXXX..', '.XXXXXX.', '........'],
  ['........', '..XXX...', '.XXXXX..', 'XXX.XXX.', '....XXX.', '...XXX..', '.XXXXXX.', '........'],
  ['...XX...', '..XXXX..', '..XX.X..', '..XXXX..', '...XX...', '..XXXX..', '.XXXXXX.', '........'],
  ['........', '.X.XX.X.', '.XXXXXX.', '..XXXX..', '..XXXX..', '..XXXX..', '.XXXXXX.', '........'],
  ['X..XX..X', 'X.XXXX.X', '.XXXXXX.', '.XXXXXX.', '..XXXX..', '..XXXX..', '.XXXXXX.', '........'],
  ['...XX...', '.XXXXXX.', '...XX...', '..XXXX..', '.XXXXXX.', '..XXXX..', '.XXXXXX.', '........']
];
// The same six pieces six pixels square, for squares three rows high.
const SMALL = [[],
  ['......', '..XX..', '..XX..', '.XXXX.', '..XX..', '.XXXX.'],
  ['......', '..XXX.', '.XXXXX', 'XXX.XX', '..XXX.', '.XXXX.'],
  ['......', '..XX..', '.XX.X.', '.XXXX.', '..XX..', '.XXXX.'],
  ['......', 'X.XX.X', 'XXXXXX', '.XXXX.', '.XXXX.', '.XXXX.'],
  ['X.XX.X', 'X.XX.X', 'XXXXXX', '.XXXX.', '..XX..', '.XXXX.'],
  ['..XX..', '.XXXX.', '..XX..', 'XXXXXX', '.XXXX.', '.XXXX.']
];
// Four pixel rows fit a typical 80-column terminal after the radio header and footer.
const SHORT = [[],
  ['..XX..', '..XX..', '..XX..', '.XXXX.'],
  ['..XXX.', 'XXX.XX', '...XX.', '.XXXXX'],
  ['...X..', '..X.X.', '..XX..', '.XXXX.'],
  ['X.XX.X', 'XXXXXX', '.XXXX.', 'XXXXXX'],
  ['X.XX.X', '.XXXX.', '..XX..', 'XXXXXX'],
  ['..XX..', '.XXXX.', '..XX..', 'XXXXXX']
];
// Castling rights as bits: White king side, White queen side, Black king side, Black queen side.
const RIGHTS: Record<number, number> = {60: 3, 63: 1, 56: 2, 4: 12, 7: 4, 0: 8};

/** Is a square attacked by the given side? */
const attacked = (board: Int8Array, square: number, byWhite: boolean): boolean => {
  const x = square & 7, y = square >> 3, side = byWhite ? 1 : -1;
  const py = y + side;
  if (py >= 0 && py < 8) {
    const row = py << 3;
    if (x > 0 && board[row + x - 1] === side) return true;
    if (x < 7 && board[row + x + 1] === side) return true;
  }
  const knight = side * 2;
  for (let i = 0; i < 8; i++) {
    const nx = x + KNIGHT_DX[i]!, ny = y + KNIGHT_DY[i]!;
    if ((nx | ny) >= 0 && nx < 8 && ny < 8 && board[(ny << 3) + nx] === knight) return true;
  }
  for (let line = 0; line < 8; line++) {
    const dx = LINE_DX[line]!, dy = LINE_DY[line]!, slider = line < 4 ? 4 : 3;
    for (let nx = x + dx, ny = y + dy, far = 1; (nx | ny) >= 0 && nx < 8 && ny < 8; nx += dx, ny += dy, far++) {
      const piece = board[(ny << 3) + nx]!;
      if (piece === 0) continue;
      if (piece * side > 0) { const kind = piece < 0 ? -piece : piece; if (kind === 5 || kind === slider || (kind === 6 && far === 1)) return true; }
      break;
    }
  }
  return false;
};
const kingOf = (board: Int8Array, white: boolean): number => board.indexOf(white ? 6 : -6);
export const inCheck = (position: Position): boolean => attacked(position.board, kingOf(position.board, position.white), !position.white);

/** Moves that obey how the pieces move, without yet asking whether they leave the king in check. */
const candidates = (position: Position, onlyNoisy = false): Move[] => {
  const {board, white, passant} = position, side = white ? 1 : -1, moves: Move[] = [];
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!;
    if (piece * side <= 0) continue;
    const x = from & 7, y = from >> 3, kind = piece < 0 ? -piece : piece;
    if (kind === 1) {
      const ny = y - side;
      if (ny < 0 || ny > 7) continue;
      const promote = ny === 0 || ny === 7;
      const row = ny << 3;
      if ((!onlyNoisy || promote) && board[row + x] === 0) {
        moves.push(promote ? {from, to: row + x, promote: 5} : {from, to: row + x});
        if (!onlyNoisy && y === (white ? 6 : 1) && board[((ny - side) << 3) + x] === 0) {
          moves.push({from, to: ((ny - side) << 3) + x, double: true});
        }
      }
      if (x > 0) {
        const to = row + x - 1;
        if (board[to]! * side < 0) moves.push(promote ? {from, to, promote: 5} : {from, to});
        else if (to === passant) moves.push(promote ? {from, to, promote: 5, passant: (y << 3) + x - 1} : {from, to, passant: (y << 3) + x - 1});
      }
      if (x < 7) {
        const to = row + x + 1;
        if (board[to]! * side < 0) moves.push(promote ? {from, to, promote: 5} : {from, to});
        else if (to === passant) moves.push(promote ? {from, to, promote: 5, passant: (y << 3) + x + 1} : {from, to, passant: (y << 3) + x + 1});
      }
    } else if (kind === 2 || kind === 6) {
      const dxs = kind === 2 ? KNIGHT_DX : LINE_DX, dys = kind === 2 ? KNIGHT_DY : LINE_DY;
      for (let i = 0; i < 8; i++) {
        const nx = x + dxs[i]!, ny = y + dys[i]!;
        if ((nx | ny) >= 0 && nx < 8 && ny < 8) {
          const to = (ny << 3) + nx, target = board[to]!;
          if (onlyNoisy ? target * side < 0 : target * side <= 0) moves.push({from, to});
        }
      }
      if (!onlyNoisy && kind === 6 && from === (white ? 60 : 4) && !attacked(board, from, !white)) {
        const rights = position.castling >> (white ? 0 : 2);
        if (rights & 1 && board[from + 1] === 0 && board[from + 2] === 0 && board[from + 3] === side * 4 && !attacked(board, from + 1, !white)) moves.push({from, to: from + 2, castle: from + 3});
        if (rights & 2 && board[from - 1] === 0 && board[from - 2] === 0 && board[from - 3] === 0 && board[from - 4] === side * 4 && !attacked(board, from - 1, !white)) moves.push({from, to: from - 2, castle: from - 4});
      }
    } else {
      const endLine = kind === 4 ? 4 : 8;
      for (let line = kind === 3 ? 4 : 0; line < endLine; line++) {
        const dx = LINE_DX[line]!, dy = LINE_DY[line]!;
        for (let nx = x + dx, ny = y + dy; (nx | ny) >= 0 && nx < 8 && ny < 8; nx += dx, ny += dy) {
          const to = (ny << 3) + nx, target = board[to]!;
          if (target * side > 0) break;
          if (!onlyNoisy || target !== 0) moves.push({from, to});
          if (target !== 0) break;
        }
      }
    }
  }
  return moves;
};
const play = (position: Position, move: Move): Position => {
  const board = position.board.slice(), piece = board[move.from]!;
  board[move.to] = move.promote ? Math.sign(piece) * move.promote : piece;
  board[move.from] = 0;
  if (move.passant !== undefined) board[move.passant] = 0;
  if (move.castle !== undefined) { board[(move.from + move.to) / 2] = board[move.castle]!; board[move.castle] = 0; }
  return {board, white: !position.white, castling: position.castling & ~((RIGHTS[move.from] ?? 0) | (RIGHTS[move.to] ?? 0)), passant: move.double ? (move.from + move.to) / 2 : -1};
};
export const legalMoves = (position: Position): Move[] => candidates(position).filter(move => {
  const after = play(position, move);
  return !attacked(after.board, kingOf(after.board, position.white), !position.white);
});
/** Count the positions reachable in a number of moves: the standard check that the rules are right. */
export const perft = (position: Position, depth: number): number => depth === 0 ? 1 : legalMoves(position).reduce((total, move) => total + perft(play(position, move), depth - 1), 0);
export const startPosition = (): Position => ({board: Int8Array.from(START), white: true, castling: 15, passant: -1});

// Where each piece likes to stand, from White's side with a8 first; Black reads the same tables upside down.
const PLACES: readonly (readonly number[])[] = [[],
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  // The king's table once the queens are off or little is left: it comes to the middle.
  [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]
];
const worth = (board: Int8Array): number => {
  let total = 0, heavy = 0, pairs = 0;
  for (let square = 0; square < 64; square++) { const kind = Math.abs(board[square]!); if (kind > 1 && kind < 6) heavy += VALUE[kind]!; }
  const late = heavy <= 2600;
  for (let square = 0; square < 64; square++) {
    const piece = board[square]!;
    if (piece === 0) continue;
    const kind = Math.abs(piece), at = piece > 0 ? square : (7 - (square >> 3)) * 8 + (square & 7);
    total += Math.sign(piece) * (VALUE[kind]! + PLACES[kind === 6 && late ? 7 : kind]![at]!);
    if (kind === 3) pairs += Math.sign(piece);
  }
  // Two bishops together are worth a little more than their sum.
  return total + (Math.abs(pairs) === 2 ? pairs * 15 : 0);
};

const MATE = 900000, BUDGET = 420000, SLICE = 6000, DEEPEST = 12;
/** A position already searched: how deep, what it was worth (exactly, at least, or at most), and its best move. */
type Seen = {depth: number; score: number; bound: 0 | 1 | 2; move?: Move};
/** What one search remembers as it goes: how much it has looked at, which quiet moves refuted others, and the positions it has met. */
type Brain = {nodes: number; limit: number; stopped: boolean; killers: (Move | undefined)[]; history: Int32Array; table: Map<number, Seen>};
// A fixed table of random numbers gives every position a number of its own, so one reached by two routes is searched once.
const SALT = (() => { const random = mulberry(0x5eed), make = (): number => Math.floor(random() * 67108864); return Array.from({length: 13 * 64 + 16 + 65 + 1}, () => [make(), make()] as const); })();
const keyOf = (position: Position): number => {
  let a = 0, b = 0;
  const mix = (index: number): void => { a ^= SALT[index]![0]; b ^= SALT[index]![1]; };
  for (let square = 0; square < 64; square++) if (position.board[square]) mix((position.board[square]! + 6) * 64 + square);
  mix(832 + position.castling); mix(848 + position.passant + 1);
  if (position.white) mix(913);
  return a * 67108864 + b;
};
const noisy = (position: Position, move: Move): boolean => position.board[move.to] !== 0 || move.passant !== undefined || move.promote !== undefined;
const rankScores = new Float64Array(256);
/** Likeliest first: a suggested move, then captures of the biggest piece by the smallest, then moves that have cut searches short before. */
const ranked = (position: Position, moves: Move[], brain: Brain, ply: number, first?: Move): Move[] => {
  const n = moves.length;
  if (n <= 1) return moves;
  const board = position.board, killer = brain.killers[ply], history = brain.history;
  const firstFrom = first ? first.from : -1, firstTo = first ? first.to : -1;
  const killerFrom = killer ? killer.from : -1, killerTo = killer ? killer.to : -1;
  for (let i = 0; i < n; i++) {
    const move = moves[i]!;
    const from = move.from, to = move.to;
    let score: number;
    if (from === firstFrom && to === firstTo) score = 1e9;
    else if (board[to] !== 0 || move.passant !== undefined || move.promote !== undefined) {
      const cap = board[to]!, capKind = cap < 0 ? -cap : cap;
      const att = board[from]!, attKind = att < 0 ? -att : att;
      score = 1e7 + VALUE[capKind || 1]! * 16 - VALUE[attKind]! / 16 + (move.promote ? 9000 : 0);
    } else if (from === killerFrom && to === killerTo) score = 1e6;
    else score = history[(from << 6) + to]!;
    rankScores[i] = score;
    let j = i - 1;
    while (j >= 0 && rankScores[j]! < score) {
      rankScores[j + 1] = rankScores[j]!;
      moves[j + 1] = moves[j]!;
      j--;
    }
    rankScores[j + 1] = score;
    moves[j + 1] = move;
  }
  return moves;
};
/** Play out the captures before judging a position, so a piece about to be taken is not counted as safe. */
const settle = (position: Position, low: number, high: number, brain: Brain): number => {
  brain.nodes++;
  const stand = worth(position.board) * (position.white ? 1 : -1);
  if (stand >= high) return stand;
  let best = stand;
  for (const move of ranked(position, candidates(position, true), brain, 63)) {
    const after = play(position, move);
    if (attacked(after.board, kingOf(after.board, position.white), !position.white)) continue;
    const score = -settle(after, -high, -Math.max(low, best), brain);
    if (score > best) best = score;
    if (best >= high) break;
  }
  return best;
};
const search = (position: Position, depth: number, low: number, high: number, ply: number, brain: Brain): number => {
  if (brain.nodes >= brain.limit) { brain.stopped = true; return 0; }
  const check = inCheck(position);
  // A check is answered before the count of moves ahead runs out, so a forced line is seen to its end.
  if (check && ply < 24) depth++;
  if (depth <= 0) return settle(position, low, high, brain);
  brain.nodes++;
  const key = keyOf(position), met = brain.table.get(key), floor = low;
  if (met && met.depth >= depth && (met.bound === 0 || (met.bound === 1 ? met.score >= high : met.score <= low))) return met.score;
  let best = -Infinity, any = false, top: Move | undefined;
  for (const move of ranked(position, candidates(position), brain, ply, met?.move)) {
    const after = play(position, move);
    if (attacked(after.board, kingOf(after.board, position.white), !position.white)) continue;
    any = true;
    const score = -search(after, depth - 1, -high, -Math.max(low, best), ply + 1, brain);
    if (brain.stopped) return 0;
    if (score > best) { best = score; top = move; }
    if (best >= high) {
      if (!noisy(position, move)) { brain.killers[ply] = move; brain.history[move.from * 64 + move.to]! += depth * depth; }
      break;
    }
  }
  // No move at all is mate if in check, and a draw if not; a nearer mate is worth more than a distant one.
  if (!any) return check ? -MATE + ply : 0;
  // Mate scores depend on how far from the start they were found, so they are not kept.
  if (Math.abs(best) < MATE - 1000) brain.table.set(key, {depth, score: best, bound: best >= high ? 1 : best <= floor ? 2 : 0, move: top});
  return best;
};
/**
 * The computer's turn, thought about a slice at a time so the screen never stalls: look one move ahead, then two,
 * then three, each time trying the best move so far first, until the allowance of positions is spent.
 */
type Think = {depth: number; at: number; moves: Move[]; best: number; score: number; done?: Move; spent: number; wait: number; killers: (Move | undefined)[]; history: Int32Array; table: Map<number, Seen>};
const ponder = (position: Position, think: Think): Move | undefined => {
  // A slice that runs out part-way through a move is not wasted: what it learned is in the table for the next one.
  const brain: Brain = {nodes: 0, limit: Math.min(BUDGET - think.spent, SLICE * 2), stopped: false, killers: think.killers, history: think.history, table: think.table};
  let decided = think.moves.length <= 1;
  while (!decided && brain.nodes < SLICE) {
    const score = -search(play(position, think.moves[think.at]!), think.depth - 1, -Infinity, -think.score, 1, brain);
    if (brain.stopped) break;
    if (score > think.score) { think.score = score; think.best = think.at; }
    if (++think.at < think.moves.length) continue;
    // A depth is finished: its best move leads the next, deeper pass.
    think.done = think.moves[think.best]!;
    think.moves.splice(think.best, 1); think.moves.unshift(think.done);
    decided = ++think.depth > DEEPEST || Math.abs(think.score) > MATE - 200;
    think.at = 0; think.best = -1; think.score = -Infinity;
  }
  think.spent += brain.nodes;
  if (!decided && think.spent < BUDGET) return undefined;
  // A pass cut short still counts if it got as far as improving on the move it started with.
  return (think.at > 0 && think.best >= 0 ? think.moves[think.best] : think.done) ?? think.moves[0];
};

const name = (square: number): string => 'abcdefgh'[square & 7]! + (8 - (square >> 3));
const record = (state: State, move: Move): void => {
  const piece = Math.abs(state.board[move.from]!), capture = state.board[move.to] !== 0 || move.passant !== undefined;
  const taken = move.passant !== undefined ? state.board[move.passant]! : state.board[move.to]!;
  if (taken) state.taken.push(taken);
  state.quiet = piece === 1 || capture ? 0 : state.quiet + 1;
  const text = move.castle !== undefined ? (move.to > move.from ? 'O-O' : 'O-O-O') : (piece === 1 ? (capture ? name(move.from)[0] : '') : LETTERS[piece]) + (capture ? 'x' : '') + name(move.to) + (move.promote ? '=Q' : '');
  Object.assign(state, play(state, move));
  state.last = move;
  const check = inCheck(state), none = legalMoves(state).length === 0;
  state.log.push(text + (none && check ? '#' : check ? '+' : ''));
  if (none) { state.result = check ? 'checkmate' : 'stalemate'; state.winner = check ? (state.white ? -1 : 1) : 0; }
  else {
    // Drawn by fifty quiet moves, by the same position three times, or when neither side has the pieces to mate.
    const key = `${state.board.join()}${state.white}${state.castling}${state.passant}`, times = (state.seen.get(key) ?? 0) + 1, left = [...state.board].filter(square => square !== 0 && Math.abs(square) !== 6).map(Math.abs);
    state.seen.set(key, times);
    if (state.quiet >= 100 || times >= 3 || left.length === 0 || (left.length === 1 && (left[0] === 2 || left[0] === 3))) state.result = 'draw';
  }
};

export const chess: Game<State> = {
  id: 'chess',
  name: 'Chess',
  blurb: 'A full game against a computer that thinks several moves ahead; you have White',
  keys: 'Arrows move · Space or Enter pick up and place',
  immediateInput: true,
  tickMs: 40,
  minCols: 24,
  minRows: 8,
  fits: () => true,
  create() {
    return {...startPosition(), cursor: 52, picked: -1, targets: [], seen: new Map(), log: [], taken: [], result: '', winner: 0, quiet: 0};
  },
  step(state, keys, random, input) {
    if (state.result) return;
    if (!state.white) {
      if (input?.inputOnly) return;
      if (!state.think) {
        // Equal moves are tried in a different order each game, so the computer does not always open the same way.
        const moves = legalMoves(state).map(move => [random(), move] as const).sort((a, b) => a[0] - b[0]).map(([, move]) => move);
        state.think = {depth: 1, at: 0, moves, best: -1, score: -Infinity, spent: 0, wait: 5, killers: [], history: new Int32Array(4096), table: new Map()};
        return;
      }
      // A beat before thinking starts, so the player sees their own move land first.
      if (state.think.wait > 0) { state.think.wait--; return; }
      const move = ponder(state, state.think);
      if (!move) return;
      state.think = undefined;
      record(state, move);
      return;
    }
    for (const key of keys) {
      const x = state.cursor & 7, y = state.cursor >> 3;
      if (key === 'left') state.cursor = y * 8 + (x + 7) % 8;
      else if (key === 'right') state.cursor = y * 8 + (x + 1) % 8;
      else if (key === 'up') state.cursor = ((y + 7) % 8) * 8 + x;
      else if (key === 'down') state.cursor = ((y + 1) % 8) * 8 + x;
      else if (key === 'action') {
        const move = state.targets.find(target => target.to === state.cursor);
        if (move) { state.picked = -1; state.targets = []; record(state, move); return; }
        const own = state.board[state.cursor]! > 0 && state.cursor !== state.picked;
        state.picked = own ? state.cursor : -1;
        state.targets = own ? legalMoves(state).filter(candidate => candidate.from === state.cursor) : [];
      }
    }
  },
  draw(state, g, look) {
    // Squares are an odd number of columns wide so a piece sits dead centre, and grow until the board fills the terminal.
    const size = (labels: boolean): number => Math.max(1, Math.min(
      Math.floor((g.h - Number(labels)) / 8), Math.floor(((g.w - (labels ? 2 : 0)) / 8 - 1) / 2)
    ));
    const labels = g.w >= 28 && g.h >= 9 && size(true) === size(false), tall = size(labels);
    const baseWidth = 2 * tall + 1, margin = labels ? 2 : 0;
    const side = g.w >= 8 * baseWidth + margin + 18;
    const wide = tall === 1 ? baseWidth : Math.min(baseWidth + 2, Math.floor((g.w - margin - (side ? 18 : 0)) / 8));
    const left = Math.max(margin, Math.floor((g.w - 8 * wide - (side ? 18 : 0)) / 2));
    const top = Math.max(0, Math.floor((g.h - 8 * tall - Number(labels)) / 2)), mid = Math.floor((tall - 1) / 2);
    const light = look.tone('#c9b184'), dark = look.tone('#7a6040'), cursor = g.paint.accent, check = inCheck(state) ? kingOf(state.board, state.white) : -1;
    // Without colour the board still has to read: letters for pieces, capitals for White, and brackets for the cursor.
    const plain = look.ascii || !look.colour;
    for (let square = 0; square < 64; square++) {
      const x = square & 7, y = square >> 3, piece = state.board[square]!, kind = Math.abs(piece), shaded = (x + y) % 2 === 1, px = left + x * wide, py = top + y * tall;
      const target = state.targets.some(move => move.to === square), recent = state.last && (state.last.from === square || state.last.to === square);
      const ground = square === check ? look.tone('#c0392b') : square === state.picked ? look.tone('#4f8f4a') : recent ? look.tone(shaded ? '#8a7a3a' : '#cfc070') : shaded ? dark : light;
      const here = square === state.cursor, ink = kind === 0 ? look.tone('#2c4a2a') : piece > 0 ? look.tone('#ffffff') : look.tone('#101014'), mark = here ? cursor : look.tone('#2c4a2a');
      fill(g, px, py, wide, tall, plain && shaded && tall > 1 ? '.' : ' ', look.tone('#2c4a2a'), ground);
      if (kind && tall >= 2) {
        const letter = piece > 0 ? LETTERS[kind]! : LETTERS[kind]!.toLowerCase();
        const art = (tall === 2 ? SHORT : tall === 3 ? SMALL : PIECES)[kind]!;
        paint(g, look, px, py, wide, tall, picture(art, {X: ink}), letter, ground);
        if (plain) g.set(px + Math.floor(wide / 2), py + mid, letter, ink, ground, true);
      } else g.set(px + Math.floor(wide / 2), py + mid, kind === 0 ? (target ? (look.ascii ? '*' : '•') : plain && shaded ? '.' : ' ') : plain ? (piece > 0 ? LETTERS[kind]! : LETTERS[kind]!.toLowerCase()) : FIGURES[kind]!, ink, ground, true);
      if (kind && tall >= 2 && target) { g.set(px, py, '(', mark, ground, true); g.set(px + wide - 1, py, ')', mark, ground, true); }
      for (let row = 0; row < tall; row++) if (here || (target && kind && tall === 1 && row === mid)) {
        g.set(px, py + row, here ? '[' : '(', mark, ground, true);
        g.set(px + wide - 1, py + row, here ? ']' : ')', mark, ground, true);
      }
    }
    if (labels) {
      for (let y = 0; y < 8; y++) g.write(left - 2, top + y * tall + mid, String(8 - y), g.paint.ink(0.45));
      for (let x = 0; x < 8; x++) g.write(left + x * wide + Math.floor(wide / 2), top + 8 * tall, 'abcdefgh'[x]!, g.paint.ink(0.45));
    }
    if (side) {
      const px = left + 8 * wide + 3, turn = state.result ? '' : state.white ? 'Your move' : 'Thinking...';
      g.write(px, top, state.result === 'checkmate' ? 'Checkmate' : state.result === 'stalemate' ? 'Stalemate' : state.result === 'draw' ? 'Draw' : turn, g.paint.ink(1));
      if (check >= 0 && !state.result) g.write(px, top + 1, 'Check', look.tone('#ff5d73'));
      // The last few moves, a pair to a line as on a scoresheet.
      const pairs = Math.ceil(state.log.length / 2), shown = Math.min(pairs, Math.max(1, Math.min(g.h - top, 8 * tall) - 3));
      for (let row = 0; row < shown; row++) {
        const pair = pairs - shown + row;
        g.write(px, top + 2 + row, `${String(pair + 1).padStart(2)}. ${(state.log[pair * 2] ?? '').padEnd(7)}${state.log[pair * 2 + 1] ?? ''}`.slice(0, g.w - px), g.paint.ink(row === shown - 1 ? 0.9 : 0.5));
      }
    }
  },
  status: state => {
    const material = state.taken.reduce((sum, piece) => sum + (piece < 0 ? VALUE[-piece]! : -VALUE[piece]!), 0) / 100;
    return {score: Math.round(material), over: state.result !== '', won: state.winner > 0, note: state.result === 'checkmate' ? (state.winner > 0 ? 'checkmate, you win' : 'checkmate') : state.result || (state.white ? 'your move' : 'thinking')};
  }
};
