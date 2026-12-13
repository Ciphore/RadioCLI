import type {Grid} from '../visualizers/cell-canvas.js';

export type GameDirection = 'up' | 'down' | 'left' | 'right';
/** `alt` is the second button (f or x): planting a flag, for one. Digits reach only a game that sets `digits`. */
export type GameKey = GameDirection | 'action' | 'alt' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
/**
 * Keys held down. Terminals with the kitty keyboard protocol report releases, so `exact` is true and `held` is the
 * truth. Elsewhere a key counts as held briefly after each press or repeat. Mixed terminals may report
 * releases for movement but not Space, so a platformer can check `exactJump` separately.
 */
export type GameInput = {held: ReadonlySet<GameKey>; exact: boolean; exactJump?: boolean; inputOnly?: boolean};
type GameStatus = {
  score: number;
  over: boolean;
  won?: boolean;
  lives?: number;
  level?: number;
  /** A short line for the header: whose move it is, speed, and so on. */
  note?: string;
};
/** How a game may draw: ASCII-only terminals get plain characters, colours pass through the mono filter, and a terminal with no colour at all needs shapes that differ. */
export type GameLook = {ascii: boolean; colour: boolean; tone(hex: string): string};

/**
 * A game is a plain state machine: it is created for a playing area measured in
 * terminal cells, advanced one tick at a time with the keys pressed since the
 * last tick, and drawn as text. Nothing here touches the terminal, timers or
 * the clock, so every game runs the same wherever the interface does.
 */
export type Game<State> = {
  id: string;
  name: string;
  blurb: string;
  /** Control hint for the footer. */
  keys: string;
  tickMs: number;
  /** Discrete movement may borrow the next tick. Continuous physics uses the fixed clock. */
  earlyInput?: boolean;
  /** Accept each press between ticks without advancing clocks or computer turns. */
  immediateInput?: boolean;
  /** The game takes the number keys 1-9 (to write a figure, say). */
  digits?: boolean;
  minCols: number;
  minRows: number;
  create(cols: number, rows: number, random: () => number): State;
  /** Can a game in progress carry on in an area of this size? Without it, a resize starts a new game. */
  fits?(state: State, cols: number, rows: number): boolean;
  /**
   * `keys` are the presses since the last tick. `input.held` are the keys down right now, for movement that should
   * last exactly as long as the key does; a game treats a key in either as pressed, so it also plays from `keys` alone.
   */
  step(state: State, keys: readonly GameKey[], random: () => number, input?: GameInput): void;
  draw(state: State, g: Grid, look: GameLook): void;
  status(state: State): GameStatus;
};
