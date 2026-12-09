import type {Screen} from '../../types.js';
import {games, type AnyGame, type GameKey} from './index.js';
import type {GameInput} from './types.js';

type GameCommand = GameKey | 'confirm' | 'pause' | 'restart';
export type GameSession = {game: AnyGame; state: unknown; random: () => number; cols: number; rows: number; paused: boolean; keys: GameKey[]; failed: boolean};

/**
 * The link between the app's keyboard handling and the game on screen. Input
 * is handed over as commands; the game screen owns the clock, so a tick only
 * redraws the game and never the whole application.
 */
export type GameController = {
  current: AnyGame;
  /** A game left part-way through is kept, paused, until it is opened again. */
  session: GameSession | null;
  bests: Map<string, number>;
  send(command: GameCommand): void;
  listen(listener: (command: GameCommand) => void): () => void;
  /** Note a key going down (or auto-repeating) or coming up, at a time in milliseconds. */
  key(key: GameKey, event: 'press' | 'repeat' | 'release' | undefined, now: number): void;
  /** The keys held at a moment. */
  input(now: number): GameInput;
  /** Forget every held key: on pause, or on leaving the game. */
  letGo(): void;
};

const OPPOSITE: Partial<Record<GameKey, GameKey>> = {left: 'right', right: 'left', up: 'down', down: 'up'};
// Without key-release events a press stands for a short hold, long enough to carry over most of the pause before auto-repeat starts.
const TAP_MS = 240;

export function createGameController(): GameController {
  let active: ((command: GameCommand) => void) | null = null;
  let exact = false;
  const until = new Map<GameKey, number>(), last = new Map<GameKey, number>();
  return {
    current: games[0]!,
    session: null,
    bests: new Map(),
    send: command => active?.(command),
    listen(listener) {
      active = listener;
      return () => { if (active === listener) active = null; };
    },
    key(key, event, now) {
      // Any event type at all means the terminal speaks the kitty protocol and will report the release too.
      if (event !== undefined) exact = true;
      if (event === 'release') { until.delete(key); last.delete(key); return; }
      const other = OPPOSITE[key];
      if (other && event === undefined) until.delete(other);
      // Classic terminals often transfer auto-repeat to the second key in a chord.
      // Bridge that interruption once, only for movement that was already active.
      if (event === undefined && !until.has(key)) {
        for (const [direction, end] of until) {
          if (OPPOSITE[direction] && end > now && Number.isFinite(end)) until.set(direction, Math.max(end, now + TAP_MS));
        }
      }
      // Auto-repeat arrives every few tens of milliseconds: hold on a little longer than the gap, so the key drops soon after the repeats stop.
      const gap = now - (last.get(key) ?? -Infinity);
      until.set(key, event !== undefined ? Infinity : now + (gap < 200 ? Math.max(110, Math.min(250, gap * 2.5)) : TAP_MS));
      last.set(key, now);
    },
    input(now) {
      const held = new Set<GameKey>();
      for (const [key, end] of until) if (end > now) held.add(key); else until.delete(key);
      return {held, exact};
    },
    letGo() { until.clear(); last.clear(); exact = false; }
  };
}

type KeyFlags = {eventType?: 'press' | 'repeat' | 'release'; upArrow?: boolean; downArrow?: boolean; leftArrow?: boolean; rightArrow?: boolean; return?: boolean; escape?: boolean; ctrl?: boolean; meta?: boolean; tab?: boolean};
const LETTERS: Record<string, GameKey> = {w: 'up', a: 'left', s: 'down', d: 'right', k: 'up', h: 'left', j: 'down', l: 'right', f: 'alt', x: 'alt'};

/**
 * Keys for the two game screens. Returns true when the key was used, so the
 * app's own shortcuts (tabs on the arrow keys, pause on Space, quit on q) do
 * not also fire in the middle of a game. Volume, mute, help and commands pass through.
 */
export function handleGameInput(
  screen: Screen,
  input: string,
  key: KeyFlags,
  controller: GameController,
  selected: number,
  go: (screen: Screen) => void,
  now = Date.now()
): boolean {
  if (screen === 'games') {
    if (!key.return || key.eventType === 'release') return false;
    controller.current = games[Math.max(0, Math.min(games.length - 1, selected))]!;
    go('game');
    return true;
  }
  if (screen !== 'game' || key.ctrl || key.meta || key.tab) return false;
  const command: GameCommand | undefined = key.upArrow ? 'up' : key.downArrow ? 'down' : key.leftArrow ? 'left' : key.rightArrow ? 'right'
    : key.return ? 'confirm' : input === ' ' ? 'action' : input === 'p' ? 'pause' : input === 'r' ? 'restart' : controller.current.digits && /^[1-9]$/.test(input) ? input as GameKey : LETTERS[input.toLowerCase()];
  const held = command === 'confirm' ? 'action' : command === 'pause' || command === 'restart' ? undefined : command;
  if (held) controller.key(held, key.eventType, now);
  // A release only updates what is held; it is not a new command.
  if (key.eventType === 'release') return true;
  if (key.eventType === 'repeat' && (command === 'pause' || command === 'restart'
    || (controller.current.id === 'flap' && (held === 'action' || held === 'up')))) return true;
  if (key.escape || input === 'b') { controller.letGo(); go('games'); return true; }
  if (command) { controller.send(command); return true; }
  // A stray q beside WASD should not end the whole program.
  return input === 'q';
}
