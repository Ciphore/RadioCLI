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
  // A terminal may send enhanced arrows alongside ordinary printable keys.
  // A timed Space must not cut a jump short just because Right reported a press.
  let exactJump: boolean | undefined, exactRun: boolean | undefined;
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
      if (event !== undefined) exact = true;
      if (key === 'left' || key === 'right') exactRun = event !== undefined;
      if (key === 'up' || key === 'action') exactJump = event !== undefined;
      if (event === 'release') { until.delete(key); last.delete(key); return; }
      const other = OPPOSITE[key];
      if (other && event === undefined) { until.delete(other); last.delete(other); }
      // During the initial repeat delay, Space/Up can take over the terminal's
      // single repeat stream. Carry a recent run into takeoff, once per chord.
      if (this.current.id === 'coin-runner' && (key === 'action' || key === 'up') && (until.get(key) ?? 0) <= now) {
        for (const direction of ['left', 'right'] as const) {
          if (until.get(direction) !== Infinity && now - (last.get(direction) ?? -Infinity) <= 340) {
            until.set(direction, now + 360);
          }
        }
      }
      // Classic terminals often transfer auto-repeat to the second key in a chord.
      // Bridge that interruption once, only for movement that was already active.
      if (event === undefined && !until.has(key)) {
        for (const [direction, end] of until) {
          if (OPPOSITE[direction] && end > now && Number.isFinite(end)) until.set(direction, Math.max(end, now + TAP_MS));
        }
      }
      // Auto-repeat arrives every few tens of milliseconds: hold on a little longer than the gap, so the key drops soon after the repeats stop.
      const gap = now - (last.get(key) ?? -Infinity);
      // Bridge the initial keyboard repeat delay for crouching. Once repeats
      // arrive, use the short timeout again so the dinosaur stands up promptly.
      const initialHold = this.current.id === 'dino-run' && key === 'down' ? 650 : TAP_MS;
      const duration = gap < 200 ? Math.max(110, Math.min(250, gap * 2.5)) : initialHold;
      until.set(key, event !== undefined ? Infinity : now + duration);
      last.set(key, now);
    },
    input(now) {
      const held = new Set<GameKey>();
      for (const [key, end] of until) if (end > now) held.add(key); else until.delete(key);
      return {held, exact: exactRun ?? exact, exactJump: exactJump ?? exact};
    },
    letGo() { until.clear(); last.clear(); exactRun = exactJump = undefined; exact = false; }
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
  // Ink can deliver simultaneous printable keys as a single text chunk.
  // Only unpack movement and action keys, never a string of app shortcuts.
  if (input.length > 1 && input.length <= 32 && /^[wasdhjklfx ]+$/i.test(input) && key.eventType === undefined) {
    for (const character of input) handleGameInput(screen, character, {}, controller, selected, go, now);
    return true;
  }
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
