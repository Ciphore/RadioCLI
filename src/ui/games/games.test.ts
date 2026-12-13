import {describe, expect, it} from 'vitest';
import {displayWidth} from '../format.js';
import {grid, mulberry, sceneColors} from '../visualizers/cell-canvas.js';
import {chess, inCheck, legalMoves, perft, startPosition} from './chess.js';
import {createGameController, handleGameInput} from './controller.js';
import {fallingBlocks} from './falling-blocks.js';
import {games, type AnyGame, type GameKey} from './index.js';
import {mazeChase} from './maze-chase.js';
import {nightRacer} from './night-racer.js';
import {paddleBall} from './paddle-ball.js';
import {roadCrossing} from './road-crossing.js';
import {snake} from './snake.js';
import {coinRunner} from './coin-runner.js';
import {dinoRun} from './dino-run.js';
import {flap} from './flap.js';
import {fourInARow} from './four-in-a-row.js';
import {spaceRocks} from './space-rocks.js';
import {sudoku} from './sudoku.js';
import {invaders} from './invaders.js';
import {mines} from './mines.js';
import {noughts} from './noughts.js';
import {paddleDuel} from './paddle-duel.js';
import {twentyFortyEight} from './twenty-forty-eight.js';

const look = {ascii: false, colour: true, tone: (hex: string) => hex};
const frame = (game: AnyGame, state: unknown, cols: number, rows: number, ascii = false): string[] => {
  const g = grid(cols, rows, 'violet');
  game.draw(state, g, {...look, ascii});
  return g.finish().map(row => row.text);
};
const keys: GameKey[] = ['up', 'down', 'left', 'right', 'action', 'alt'];

describe('games', () => {
  it('lists eighteen games, each with its own name and controls', () => {
    expect(games.map(game => game.id)).toEqual(['snake', 'falling-blocks', 'maze-chase', 'coin-runner', 'invaders', 'paddle-ball', 'paddle-duel', 'flap', 'dino-run', 'space-rocks', 'road-crossing', 'night-racer', '2048', 'mines', 'sudoku', 'four-in-a-row', 'tic-tac-toe', 'chess']);
    expect(new Set(games.map(game => game.name)).size).toBe(18);
    for (const game of games) { expect(game.keys.length).toBeGreaterThan(5); expect(game.blurb.length).toBeGreaterThan(10); }
  });

  it('plays every game from the same seed to the same result, at every size it claims to fit', {timeout: 30000}, () => {
    for (const game of games) {
      for (const [cols, rows] of [[game.minCols, game.minRows], [game.minCols + 1, game.minRows + 1], [33, 9], [48, 13], [58, 11], [79, 21], [98, 22], [98, 25], [131, 37], [200, 60], [300, 9], [game.minCols, 70]] as const) {
        const play = (): string => {
          const random = mulberry(11), state = game.create(cols, rows, random);
          for (let tick = 0; tick < 220 && !game.status(state).over; tick++) game.step(state, random() < 0.35 ? [keys[Math.floor(random() * keys.length)]!] : [], random);
          const lines = frame(game, state, cols, rows);
          expect(lines, game.id).toHaveLength(rows);
          for (const line of lines) expect(displayWidth(line), `${game.id} ${cols}x${rows}`).toBe(cols);
          return JSON.stringify([lines, game.status(state)]);
        };
        expect(play(), game.id).toBe(play());
      }
    }
  });

  it('survives a long run of every key at once and of no keys at all', {timeout: 30000}, () => {
    for (const game of games) {
      for (const press of [() => keys, () => [] as GameKey[], (tick: number) => [keys[tick % keys.length]!]]) {
        const random = mulberry(23), state = game.create(98, 24, random);
        for (let tick = 0; tick < 1500; tick++) {
          if (game.status(state).over) break;
          game.step(state, press(tick), random);
          if (tick % 97 === 0) frame(game, state, 98, 24);
        }
        const status = game.status(state);
        expect(Number.isFinite(status.score), game.id).toBe(true);
        expect(frame(game, state, 98, 24), game.id).toHaveLength(24);
      }
    }
  });

  it('fills the terminal it is given rather than a fixed-size corner of it', () => {
    for (const game of games) {
      for (const [cols, rows] of [[98, 24], [160, 45]] as const) {
        const random = mulberry(3), state = game.create(cols, rows, random);
        for (let tick = 0; tick < 12; tick++) game.step(state, [], random);
        const g = grid(cols, rows, 'violet');
        game.draw(state, g, look);
        const rowsDrawn = g.finish().map(row => row.segments.some(cell => cell.backgroundColor || cell.text.trim()));
        const first = rowsDrawn.indexOf(true), last = rowsDrawn.lastIndexOf(true);
        // Every game reaches most of the way from top to bottom; none sits in a 20-row box inside a 45-row window.
        expect(last - first + 1, `${game.id} ${cols}x${rows}`).toBeGreaterThanOrEqual(Math.floor(rows * 0.8));
      }
    }
  });

  it('draws in plain ASCII when the terminal has nothing else, and in shapes alone when it has no colour', () => {
    for (const game of games) {
      for (const [cols, rows] of [[70, 18], [game.minCols, game.minRows], [120, 40]] as const) {
        const random = mulberry(5), state = game.create(cols, rows, random);
        for (let tick = 0; tick < 60; tick++) game.step(state, tick % 7 === 0 ? ['right'] : [], random);
        for (const line of frame(game, state, cols, rows, true)) expect(line, game.id).toMatch(/^[\x20-\x7e]*$/);
        // With no colour, backgrounds vanish: something must still be drawn in characters.
        const plain = grid(cols, rows, 'violet');
        game.draw(state, plain, {ascii: false, colour: false, tone: hex => hex});
        expect(plain.finish().map(row => row.text).join('').trim().length, game.id).toBeGreaterThan(4);
      }
    }
  });

  it('stays grey on the mono theme', () => {
    for (const game of games) {
      const random = mulberry(5), state = game.create(98, 24, random);
      for (let tick = 0; tick < 80; tick++) game.step(state, tick % 5 === 0 ? [keys[tick % keys.length]!] : [], random);
      const g = grid(98, 24, 'mono');
      game.draw(state, g, {ascii: false, colour: true, tone: sceneColors('mono')});
      for (const row of g.finish()) for (const cell of row.segments) for (const hex of [cell.color, cell.backgroundColor]) {
        // Theme inks are mixed with the faintly blue panel colour, so allow a few levels of tint and no more.
        if (hex) { const channels = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)); expect(Math.max(...channels) - Math.min(...channels), `${game.id} ${hex}`).toBeLessThanOrEqual(12); }
      }
    }
  });

  it('carries a game through a resize when it can still be drawn', () => {
    for (const game of games.filter(game => game.fits)) {
      const random = mulberry(2), state = game.create(98, 24, random);
      for (let tick = 0; tick < 20; tick++) game.step(state, [], random);
      for (const [cols, rows] of [[160, 50], [98, 24], [70, 30], [game.minCols, game.minRows]] as const) {
        if (!game.fits!(state, cols, rows)) continue;
        const lines = frame(game, state, cols, rows);
        expect(lines, game.id).toHaveLength(rows);
        for (const line of lines) expect(displayWidth(line), game.id).toBe(cols);
      }
      expect(game.fits!(state, 160, 50), game.id).toBe(true);
    }
  });

  it('clears full rows in Falling Blocks and ends when the well is full', () => {
    const random = mulberry(3), state = fallingBlocks.create(40, 21, random);
    // Fill the bottom row but for the two columns the first piece can be dropped into.
    state.cells.fill(1, (state.h - 1) * state.w, state.h * state.w);
    state.cells.fill(0, (state.h - 1) * state.w + 4, (state.h - 1) * state.w + 8);
    state.piece = {shape: 0, turn: 0, x: 4, y: 0};
    fallingBlocks.step(state, ['action'], random);
    expect(state.lines).toBe(1);
    expect(state.score).toBeGreaterThanOrEqual(100);
    expect(state.cells.slice((state.h - 1) * state.w).every(cell => cell === 0)).toBe(true);
    for (let drop = 0; drop < 40 && !state.over; drop++) fallingBlocks.step(state, ['action'], random);
    expect(fallingBlocks.status(state).over).toBe(true);
  });

  it('grows the snake by one square when it eats and ends the game at a wall', () => {
    const random = mulberry(1), state = snake.create(40, 12, random);
    state.food = state.body[0]! + 1;
    snake.step(state, [], random);
    expect(state.score).toBe(10);
    for (let tick = 0; tick < 3; tick++) snake.step(state, [], random);
    expect(state.body).toHaveLength(4);
    // A reversal is ignored rather than fatal.
    snake.step(state, ['left'], random);
    expect(state.over).toBe(false);
    for (let tick = 0; tick < 60; tick++) snake.step(state, [], random);
    expect(snake.status(state)).toMatchObject({over: true, won: false});
  });

  it('breaks bricks, returns the ball off the paddle, and costs a life when it is missed', () => {
    const random = mulberry(2), state = paddleBall.create(60, 18, random), bricks = state.left;
    expect(state.held).toBe(true);
    paddleBall.step(state, ['action'], random);
    for (let tick = 0; tick < 400 && state.left === bricks; tick++) { state.paddle = Math.max(state.reach, Math.min(state.w - state.reach, state.x)); paddleBall.step(state, [], random); }
    expect(state.left).toBeLessThan(bricks);
    expect(state.score).toBeGreaterThan(0);
    expect(state.lives).toBe(3);
    state.paddle = state.reach;
    Object.assign(state, {x: state.w - 2, y: state.h - 3, vx: 0, vy: 0.4, held: false});
    for (let tick = 0; tick < 20; tick++) paddleBall.step(state, [], random);
    expect(state.lives).toBe(2);
    expect(state.held).toBe(true);
  });

  it('builds a connected, symmetrical maze and scores dots, power dots and ghosts', () => {
    for (const [cols, rows] of [[14, 6], [40, 11], [98, 22]] as const) {
      const state = mazeChase.create(cols, rows, mulberry(1)), seen = new Set([state.at]), queue = [state.at];
      while (queue.length) { const cell = queue.pop()!; for (const step of [1, -1, state.w, -state.w]) if (state.open[cell + step] && !seen.has(cell + step)) { seen.add(cell + step); queue.push(cell + step); } }
      expect(seen.size, `${cols}x${rows}`).toBe(state.open.reduce((sum, cell) => sum + cell, 0));
      for (let y = 0; y < state.h; y++) for (let x = 0; x < state.w; x++) expect(state.open[y * state.w + x]).toBe(state.open[y * state.w + state.w - 1 - x]);
      // No dead ends: every open tile has at least two ways out.
      for (const cell of seen) expect([1, -1, state.w, -state.w].filter(step => state.open[cell + step]).length).toBeGreaterThanOrEqual(2);
    }
    const random = mulberry(4), state = mazeChase.create(60, 17, random), dots = state.left;
    for (let tick = 0; tick < 30; tick++) mazeChase.step(state, ['left'], random);
    expect(state.left).toBeLessThan(dots);
    expect(state.score).toBeGreaterThan(0);
    const ghost = state.ghosts[0]!;
    Object.assign(ghost, {home: 0, scared: true, at: state.at});
    state.fright = 30; state.pause = 0;
    const before = state.score, lives = state.lives;
    mazeChase.step(state, [], random);
    expect(state.score).toBeGreaterThanOrEqual(before + 200);
    expect(state.lives).toBe(lives);
  });

  it('moves the chicken up the road, keeps score by rows, and ends under a car', () => {
    const random = mulberry(6), state = roadCrossing.create(60, 16, random);
    roadCrossing.step(state, ['up'], random);
    expect(roadCrossing.status(state)).toMatchObject({score: 1, over: false});
    roadCrossing.step(state, ['down', 'down', 'down'], random);
    expect(state.row).toBe(0);
    let ended = false;
    for (let tick = 0; tick < 600 && !ended; tick++) { roadCrossing.step(state, tick % 2 ? ['up'] : [], random); ended = state.over; }
    expect(ended).toBe(true);
    expect(roadCrossing.status(state).note).toMatch(/traffic|express|behind/);
    expect(state.best).toBeGreaterThan(1);
  });

  it('gathers speed in Night Racer, runs wide without steering, and loses a life in a collision', () => {
    const random = mulberry(9), state = nightRacer.create(80, 20, random);
    for (let tick = 0; tick < Math.ceil(2400 / nightRacer.tickMs); tick++) nightRacer.step(state, ['up'], random);
    expect(state.speed).toBeGreaterThan(0.8);
    expect(nightRacer.status(state).score).toBeGreaterThan(5);
    const car = state.cars[0]!;
    Object.assign(car, {ahead: 1.5, lane: state.x, pace: 0.2});
    nightRacer.step(state, [], random);
    expect(state.lives).toBe(2);
    expect(state.crash).toBeGreaterThan(0);
  });

  it('accelerates automatically, boosts, brakes and restarts after a crash', () => {
    const random = mulberry(42), state = nightRacer.create(80, 20, random);
    for (let tick = 0; tick < 32; tick++) nightRacer.step(state, [], random);
    expect(state.travel).toBeGreaterThan(10);
    const cruise = state.speed;
    for (let tick = 0; tick < 6; tick++) nightRacer.step(state, ['up'], random);
    expect(state.speed).toBeGreaterThan(cruise);
    for (let tick = 0; tick < 20; tick++) nightRacer.step(state, ['down'], random);
    expect(state.speed).toBe(0);
    nightRacer.step(state, [], random);
    expect(state.speed).toBeGreaterThan(0);
    Object.assign(state, {crash: 1, speed: 0});
    for (let tick = 0; tick < 33; tick++) nightRacer.step(state, [], random);
    expect(state.speed).toBeGreaterThan(0);
  });

  it('ducks on landing and stays low until Down is released', () => {
    const random = mulberry(3), state = dinoRun.create(80, 20, random);
    const controller = createGameController();
    controller.current = dinoRun;
    Object.assign(state, {started: true, y: 0.2, vy: -1});
    controller.key('down', 'press', 0);
    for (let ms = 0; ms < 1000; ms += dinoRun.tickMs) {
      dinoRun.step(state, [], random, controller.input(ms));
      expect(state.duck).toBe(true);
    }
    controller.key('down', 'release', 1000);
    dinoRun.step(state, [], random, controller.input(1000));
    expect(state.duck).toBe(false);
    controller.key('down', undefined, 1100);
    expect(controller.input(1650).held.has('down')).toBe(true);
    controller.key('down', undefined, 1660);
    controller.key('down', undefined, 1700);
    expect(controller.input(1850).held.has('down')).toBe(false);
  });

  it('keeps the first pipe close on wide screens and the bird visible on rapid flaps', () => {
    const random = mulberry(5), state = flap.create(240, 12, random);
    expect(state.pipes[0]!.x).toBeLessThanOrEqual(15);
    flap.step(state, ['action'], random);
    const initial = state.vy;
    flap.step(state, ['action'], random);
    expect(state.vy).toBeGreaterThan(initial);
    for (let tick = 0; tick < 40; tick++) {
      flap.step(state, ['up'], random);
      expect(state.y).toBeGreaterThanOrEqual(0);
    }
  });

  it.each(['d ', ' d', 'dw', 'wd'])('routes a combined run and jump chunk %j in either order', chunk => {
    const controller = createGameController(), sent: string[] = [];
    controller.current = coinRunner;
    controller.listen(command => sent.push(command));
    expect(handleGameInput('game', chunk, {}, controller, 0, () => undefined, 1000)).toBe(true);
    expect(sent.sort()).toEqual(chunk.includes('w') ? ['right', 'up'] : ['action', 'right']);
    expect(controller.input(1030).held).toEqual(new Set(sent));
  });

  it('bridges a repeat delay at takeoff and cancels it on reversal or release', () => {
    const controller = createGameController();
    controller.current = coinRunner;
    controller.key('right', undefined, 0);
    expect(controller.input(270).held.size).toBe(0);
    controller.key('action', undefined, 280);
    expect(controller.input(540).held.has('right')).toBe(true);
    controller.key('left', undefined, 550);
    expect([...controller.input(560).held]).toEqual(['left']);
    controller.letGo();
    controller.key('right', 'press', 600);
    controller.key('right', 'release', 650);
    controller.key('action', undefined, 665);
    expect(controller.input(680)).toMatchObject({held: new Set(['action']), exactJump: false});
  });

  it('carries running speed through a jump after plain-terminal arrow repeats stop', () => {
    const random = mulberry(17), state = coinRunner.create(80, 22, random);
    const controller = createGameController();
    for (let tick = 0; tick < 10; tick++) {
      controller.key('right', undefined, tick * 30);
      coinRunner.step(state, ['right'], random, controller.input(tick * 30));
    }
    const takeoffSpeed = state.vx;
    controller.key('action', undefined, 300);
    coinRunner.step(state, ['action'], random, controller.input(300));
    for (let tick = 11; tick < 30; tick++) coinRunner.step(state, [], random, controller.input(tick * 30));
    expect(state.grounded).toBe(false);
    expect(state.vx).toBe(takeoffSpeed);
    coinRunner.step(state, ['left'], random, controller.input(900));
    expect(state.vx).toBeLessThan(takeoffSpeed);
  });

  it('knows the rules of chess', () => {
    expect([1, 2, 3].map(depth => perft(startPosition(), depth))).toEqual([20, 400, 8902]);
    // Fool's mate: 1. f3 e5 2. g4 Qh4#.
    const board = startPosition().board;
    board[53] = 0; board[45] = 1; board[12] = 0; board[28] = -1; board[54] = 0; board[38] = 1; board[3] = 0; board[39] = -5;
    const mated = {board, white: true, castling: 15, passant: -1};
    expect(inCheck(mated)).toBe(true);
    expect(legalMoves(mated)).toHaveLength(0);
    // Castling and en passant appear only when they are legal.
    const open = startPosition();
    for (const square of [61, 62]) open.board[square] = 0;
    expect(legalMoves(open).some(move => move.castle === 63)).toBe(true);
    open.board[13] = 0; open.board[53] = 0; open.board[29] = -4;
    expect(legalMoves(open).some(move => move.castle === 63)).toBe(false);
    const passing = startPosition();
    passing.board[52] = 0; passing.board[28] = 1; passing.board[11] = 0; passing.board[27] = -1; passing.passant = 19;
    expect(legalMoves(passing).some(move => move.from === 28 && move.to === 19 && move.passant === 27)).toBe(true);
  });

  it('plays a game of chess by cursor, and the computer answers', {timeout: 60000}, () => {
    const random = mulberry(8), state = chess.create(60, 12, random);
    // The cursor starts on the king's pawn: pick it up, go two squares up, put it down.
    chess.step(state, ['action'], random);
    expect(state.targets.map(move => move.to).sort()).toEqual([36, 44]);
    chess.step(state, ['up', 'up', 'action'], random);
    expect(state.log).toEqual(['e4']);
    expect(state.white).toBe(false);
    const started = performance.now();
    for (let tick = 0; tick < 400 && !state.white; tick++) chess.step(state, [], random);
    expect(performance.now() - started).toBeLessThan(20000);
    expect(state.white).toBe(true);
    expect(state.log).toHaveLength(2);
    expect(frame(chess, state, 60, 12).join('\n')).toMatch(/Your move[\s\S]*1\. e4/);
    // With no colour to tell the sides apart, pieces are letters: capitals for White.
    const plain = grid(60, 12, 'violet');
    chess.draw(state, plain, {ascii: false, colour: false, tone: hex => hex});
    expect(plain.finish().map(row => row.text).join('\n')).toMatch(/8 {2}r[\s\S]*R {2}N {2}B/);
    // The computer takes a piece left hanging.
    const gift = chess.create(60, 12, random);
    gift.board.fill(0);
    gift.board[60] = 6; gift.board[4] = -6; gift.board[35] = 5; gift.board[8] = 1; gift.board[26] = -1;
    gift.white = false; gift.castling = 0;
    for (let tick = 0; tick < 400 && !gift.white; tick++) chess.step(gift, [], random);
    expect(gift.board[35]).toBe(-1);
  });

  it('routes keys to the game and leaves the app its own', () => {
    const controller = createGameController(), sent: string[] = [], visited: string[] = [];
    controller.listen(command => sent.push(command));
    const press = (screen: 'games' | 'game' | 'home', input: string, key = {}): boolean => handleGameInput(screen, input, key, controller, 2, target => visited.push(target));
    expect(press('home', ' ')).toBe(false);
    expect(press('games', '', {downArrow: true})).toBe(false);
    expect(press('games', '', {return: true})).toBe(true);
    expect(controller.current).toBe(games[2]);
    expect(visited).toEqual(['game']);
    for (const [input, key] of [['', {upArrow: true}], ['a', {}], ['S', {}], ['l', {}], [' ', {}], ['', {return: true}], ['p', {}], ['r', {}]] as const) expect(press('game', input, key)).toBe(true);
    expect(sent).toEqual(['up', 'left', 'down', 'right', 'action', 'confirm', 'pause', 'restart']);
    expect(press('game', 'f')).toBe(true);
    expect(sent.at(-1)).toBe('alt');
    // q is swallowed so a slip beside WASD cannot quit; volume, mute, help and commands still reach the app.
    expect(press('game', 'q')).toBe(true);
    for (const input of ['+', '-', 'm', '?', ':', '!']) expect(press('game', input)).toBe(false);
    expect(press('game', '', {tab: true})).toBe(false);
    expect(press('game', '', {escape: true})).toBe(true);
    expect(visited).toEqual(['game', 'games']);
  });

  it('runs only while a direction is held in Coin Runner, jumps higher when jump is held, and clears a level without ending up inside a wall', () => {
    const hold = (...held: GameKey[]) => ({held: new Set(held), exact: true});
    const start = coinRunner.create(98, 24, mulberry(1));
    // Nothing held: the hero stands still. Right held: he runs. Let go: he stops within a few ticks.
    for (let tick = 0; tick < 20; tick++) coinRunner.step(start, [], mulberry(1), hold());
    expect(start.x).toBe(3);
    for (let tick = 0; tick < 20; tick++) coinRunner.step(start, [], mulberry(1), hold('right'));
    expect(start.x).toBeGreaterThan(5);
    expect(start.vx).toBeGreaterThan(7);
    for (let tick = 0; tick < 8; tick++) coinRunner.step(start, [], mulberry(1), hold());
    const rest = start.x;
    expect(start.vx).toBe(0);
    for (let tick = 0; tick < 10; tick++) coinRunner.step(start, [], mulberry(1), hold());
    expect(start.x).toBe(rest);
    // A tap of jump is a short hop; holding it is a full leap. Without release events every jump is a full one.
    const apex = (input: (tick: number) => ReturnType<typeof hold> | undefined): number => {
      const state = coinRunner.create(98, 24, mulberry(1)), ground = state.y;
      let high = 0;
      coinRunner.step(state, ['up'], mulberry(1), input(0));
      for (let tick = 1; tick < 60; tick++) { coinRunner.step(state, [], mulberry(1), input(tick)); high = Math.max(high, ground - state.y); }
      expect(state.y).toBe(ground);
      return high;
    };
    const tap = apex(tick => tick < 2 ? hold('up') : hold()), full = apex(() => hold('up')), legacy = apex(() => ({held: new Set<GameKey>(), exact: false}));
    expect(tap).toBeLessThan(2.2);
    expect(full).toBeGreaterThan(3.8);
    expect(full).toBeLessThan(4.6);
    expect(legacy).toBeCloseTo(full, 5);
    for (const seed of [1, 6, 7]) {
      const random = mulberry(seed), state = coinRunner.create(98, 24, random);
      const solid = (x: number, y: number): boolean => { const tile = x < 0 || x >= state.long ? 1 : y < 0 || y >= 12 ? 0 : state.tiles[y * state.long + x]!; return tile >= 1 && tile <= 5; };
      let stuck = 0, back = 0, last = 0;
      for (let tick = 0; tick < 9000 && !state.over && state.level < 2; tick++) {
        const tx = Math.floor(state.x), ty = Math.floor(state.y + 0.5);
        stuck = Math.abs(state.x - last) < 0.01 ? stuck + 1 : 0; last = state.x;
        if (stuck > 40) { back = 18; stuck = 0; }
        if (back > 0) { back--; coinRunner.step(state, back === 0 ? ['up'] : [], random, hold(back === 0 ? 'right' : 'left', 'up')); }
        else {
          const foe = state.walkers.some(walker => walker.alive && walker.x - state.x > 0 && walker.x - state.x < 2.5 && Math.abs(walker.y - state.y) < 1);
          const jump = state.grounded && (solid(tx + 1, ty) || solid(tx + 2, ty) || foe || (!solid(tx + 1, ty + 1) && !solid(tx + 1, ty + 2) && !solid(tx + 1, ty + 3)));
          coinRunner.step(state, jump ? ['up'] : [], random, hold('right', 'up'));
        }
        expect(solid(Math.floor(state.x), Math.floor(state.y + 0.5)), `seed ${seed} at ${state.x},${state.y}`).toBe(false);
      }
      expect(state.level, `seed ${seed}`).toBe(2);
      expect(state.score).toBeGreaterThan(1000);
    }
    // Falling into a pit costs a life and puts the hero back on solid ground with the view around him.
    const random = mulberry(1), state = coinRunner.create(98, 24, random);
    Object.assign(state, {x: 60, y: 20, camera: 50, safe: 12.5});
    coinRunner.step(state, [], random);
    expect(state.lives).toBe(2);
    expect(state.x).toBe(12.5);
    expect(state.camera).toBeLessThan(12.5);
    // Landing on a walker from above flattens it; walking into one does not.
    const walker = {x: 5, y: 9, way: -1, alive: true, flat: 0};
    Object.assign(state, {walkers: [walker], x: 5, y: 8.4, vy: 6, hurt: 0, camera: 0});
    coinRunner.step(state, [], random);
    expect(walker.alive).toBe(false);
    expect(state.lives).toBe(2);
  });

  it('shoots the ranks in Invaders, loses a life to a bomb, and ends when they land', () => {
    const random = mulberry(4), state = invaders.create(98, 24, random), ranks = state.left;
    state.x = state.ox + state.size;
    invaders.step(state, ['action'], random);
    for (let tick = 0; tick < 40 && state.left === ranks; tick++) invaders.step(state, [], random);
    expect(state.left).toBe(ranks - 1);
    expect(state.score).toBeGreaterThan(0);
    state.bombs = [{x: Math.round(state.x), y: state.h - state.size - 1}];
    for (let tick = 0; tick < 4; tick++) invaders.step(state, [], random);
    expect(state.lives).toBe(2);
    state.hit = 0; state.oy = state.h;
    for (let tick = 0; tick < 30 && !state.over; tick++) invaders.step(state, [], random);
    expect(invaders.status(state).over).toBe(true);
  });

  it('keeps score in Paddle Duel and ends at seven', () => {
    const random = mulberry(4), state = paddleDuel.create(98, 24, random);
    // Left alone the ball gets past the idle paddle sooner or later; the computer returns what comes its way.
    state.mine = state.reach + 0.5;
    for (let tick = 0; tick < 4000 && state.against === 0 && state.score === 0; tick++) paddleDuel.step(state, [], random);
    expect(state.against + state.score).toBe(1);
    state.score = 6; state.x = state.w - 0.5; state.vx = 2; state.serve = 0; state.theirs = state.reach + 0.5; state.y = state.h - 2;
    paddleDuel.step(state, [], random);
    expect(paddleDuel.status(state)).toMatchObject({over: true, won: true});
  });

  it('waits for the first flap, then scores a point for each pipe and ends on the ground', () => {
    const random = mulberry(4), state = flap.create(98, 24, random);
    for (let tick = 0; tick < 50; tick++) flap.step(state, [], random);
    expect(state.started).toBe(false);
    expect(state.over).toBe(false);
    flap.step(state, ['action'], random);
    expect(state.started).toBe(true);
    for (let tick = 0; tick < 3000 && state.score < 3 && !state.over; tick++) {
      const next = state.pipes.find(each => each.x + 2.4 > 4)!;
      flap.step(state, state.y + 1.5 > next.gap + state.open * 0.7 ? ['action'] : [], random);
    }
    expect(state.score).toBe(3);
    for (let tick = 0; tick < 400 && !state.over; tick++) flap.step(state, [], random);
    expect(state.over).toBe(true);
  });

  it('leaves room for a full flap on the shortest playable board', () => {
    for (const margin of [0.3, 0.5, 0.7]) {
      const random = mulberry(7), state = flap.create(flap.minCols, flap.minRows, random);
      flap.step(state, ['action'], random);
      for (let tick = 0; tick < 900 && !state.over && state.score < 8; tick++) {
        const next = state.pipes.find(each => each.x + 2.4 > 4.25)!;
        flap.step(state, state.y + 1.5 > next.gap + state.open - margin ? ['action'] : [], random);
      }
      expect(state.score).toBe(8);
    }
  });

  it('merges equal tiles once per slide in 2048 and ends when nothing can move', () => {
    const random = mulberry(4), state = twentyFortyEight.create(60, 20, random);
    state.cells = [2, 2, 4, 4, 0, 0, 0, 0, 2, 0, 2, 2, 0, 0, 0, 0];
    twentyFortyEight.step(state, ['left'], random);
    expect(state.cells.slice(0, 2)).toEqual([4, 8]);
    expect(state.cells.slice(8, 10)).toEqual([4, 2]);
    expect(state.score).toBe(16);
    expect(state.cells.filter(Boolean)).toHaveLength(5);
    state.cells = [2, 4, 2, 4, 4, 2, 4, 2, 64, 4, 2, 4, 32, 16, 8, 0];
    twentyFortyEight.step(state, ['right'], random);
    expect(twentyFortyEight.status(state).over).toBe(true);
  });

  it('never loses on the first dig in Mines, opens empty ground, and is won by clearing every safe tile', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const random = mulberry(seed), state = mines.create(60, 14, random);
      mines.step(state, ['action'], random);
      expect(state.over).toBe(false);
      expect(state.mines.reduce((sum, mine) => sum + mine, 0)).toBe(state.count);
      expect(state.shown.reduce((sum, shown) => sum + shown, 0)).toBeGreaterThan(8);
      mines.step(state, ['up', 'alt'], random);
      for (let cell = 0; cell < state.w * state.h; cell++) if (!state.mines[cell] && !state.shown[cell]) { state.flags[cell] = 0; state.cursor = cell; mines.step(state, ['action'], random); }
      expect(mines.status(state)).toMatchObject({over: true, won: true});
    }
    const random = mulberry(9), state = mines.create(60, 14, random);
    mines.step(state, ['action'], random);
    state.cursor = state.mines.indexOf(1);
    mines.step(state, ['action'], random);
    expect(mines.status(state)).toMatchObject({over: true, won: false});
  });

  it('waits for the first jump in Dino Run, clears cacti by jumping and birds by ducking, and ends on a hit', () => {
    const random = mulberry(4), state = dinoRun.create(98, 24, random);
    for (let tick = 0; tick < 40; tick++) dinoRun.step(state, [], random);
    expect(state.travel).toBe(0);
    dinoRun.step(state, ['action'], random);
    // Jump whatever stands on the ground when it comes near; duck under a bird at head height.
    for (let tick = 0; tick < 4000 && !state.over && dinoRun.status(state).score < 400; tick++) {
      const near = state.things.find(thing => thing.x + 2 > 3 && thing.x < 3 + 1.5 + state.pace * 0.24);
      dinoRun.step(state, !near || near.high > 2 ? [] : near.kind === 'bird' && near.high > 1 ? ['down'] : state.y === 0 ? ['up'] : [], random);
    }
    expect(dinoRun.status(state)).toMatchObject({over: false});
    expect(dinoRun.status(state).score).toBeGreaterThanOrEqual(400);
    for (let tick = 0; tick < 600 && !state.over; tick++) dinoRun.step(state, [], random);
    expect(state.over).toBe(true);
  });

  it('splits a rock into two in Space Rocks, wraps round the edges, and costs a life in a collision', () => {
    const random = mulberry(4), state = spaceRocks.create(98, 24, random);
    state.rocks = [{x: state.x + 30, y: state.y, vx: 0, vy: 0, size: 3, seed: 1, turn: 0}];
    state.heading = 0;
    spaceRocks.step(state, ['action'], random);
    for (let tick = 0; tick < 20 && state.rocks.length === 1; tick++) spaceRocks.step(state, [], random);
    expect(state.rocks.map(rock => rock.size)).toEqual([2, 2]);
    expect(state.score).toBe(20);
    state.shots = [{x: state.w - 1, y: 5, vx: 3, vy: 0, life: 5}];
    state.rocks = [{x: 0, y: 0, vx: 0, vy: 0, size: 1, seed: 1, turn: 0}];
    state.x = state.w / 2; state.y = state.h / 2;
    spaceRocks.step(state, [], random);
    expect(state.shots[0]?.x ?? 2).toBeLessThan(5);
    state.safe = 0; state.rocks = [{x: state.x, y: state.y, vx: 0, vy: 0, size: 3, seed: 1, turn: 0}];
    spaceRocks.step(state, [], random);
    expect(state.lives).toBe(2);
    expect(state.safe).toBeGreaterThan(0);
  });

  it('sets a Sudoku with a single answer, takes figures from the number keys, and is won by a full correct grid', () => {
    for (const seed of [1, 2, 3]) {
      const random = mulberry(seed), started = performance.now(), state = sudoku.create(98, 24, random);
      expect(performance.now() - started).toBeLessThan(2000);
      const givens = state.given.reduce((sum, value) => sum + value, 0);
      expect(givens).toBeGreaterThanOrEqual(24);
      expect(givens).toBeLessThanOrEqual(40);
      // Solve it by plain search and check there is no second answer.
      const answers: Uint8Array[] = [], grid = state.cells.slice();
      const ok = (cell: number, digit: number): boolean => { for (let n = 0; n < 9; n++) { const x = cell % 9, y = Math.floor(cell / 9); if (grid[y * 9 + n] === digit || grid[n * 9 + x] === digit || grid[(y - y % 3 + Math.floor(n / 3)) * 9 + x - x % 3 + n % 3] === digit) return false; } return true; };
      const solve = (): void => { const cell = grid.indexOf(0); if (cell < 0) { answers.push(grid.slice()); return; } for (let digit = 1; digit <= 9 && answers.length < 2; digit++) if (ok(cell, digit)) { grid[cell] = digit; solve(); grid[cell] = 0; } };
      solve();
      expect(answers).toHaveLength(1);
      const first = state.cursor;
      expect(state.given[first]).toBe(0);
      sudoku.step(state, [String(answers[0]![first]) as GameKey], random);
      expect(state.cells[first]).toBe(answers[0]![first]);
      sudoku.step(state, ['alt'], random);
      expect(state.cells[first]).toBe(0);
      // A given cannot be overwritten.
      state.cursor = state.given.indexOf(1);
      const fixed = state.cells[state.cursor];
      sudoku.step(state, ['action', '5', 'alt'], random);
      expect(state.cells[state.cursor]).toBe(fixed);
      state.cells.set(answers[0]!);
      sudoku.step(state, [], random);
      expect(sudoku.status(state)).toMatchObject({over: true, won: true});
    }
    const controller = createGameController(), sent: string[] = [];
    controller.listen(command => sent.push(command));
    // Number keys go to a game that asks for them and stay with the app otherwise.
    expect(handleGameInput('game', '7', {}, controller, 0, () => undefined)).toBe(false);
    controller.current = sudoku;
    expect(handleGameInput('game', '7', {}, controller, 0, () => undefined)).toBe(true);
    expect(sent).toEqual(['7']);
  });

  it('drops discs in Four in a Row, lets the computer answer and block, and finds a line of four', () => {
    const random = mulberry(4), state = fourInARow.create(98, 24, random);
    fourInARow.step(state, ['action'], random);
    expect(state.cells[5 * 7 + 3]).toBe(1);
    expect(state.mine).toBe(false);
    for (let tick = 0; tick < 6 && !state.mine; tick++) fourInARow.step(state, [], random);
    expect(state.moves).toBe(2);
    // Three in a row along the bottom: the computer must take the open end.
    const threat = fourInARow.create(98, 24, random);
    for (const column of [0, 1, 2]) threat.cells[5 * 7 + column] = 1;
    threat.moves = 3; threat.mine = false;
    const started = performance.now();
    for (let tick = 0; tick < 6 && !threat.mine; tick++) fourInARow.step(threat, [], random);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(threat.cells[5 * 7 + 3]).toBe(-1);
    // And a fourth disc wins.
    const won = fourInARow.create(98, 24, random);
    for (const column of [0, 1, 2]) won.cells[5 * 7 + column] = 1;
    won.column = 3;
    fourInARow.step(won, ['action'], random);
    expect(fourInARow.status(won)).toMatchObject({over: true, won: true});
    expect(won.line).toHaveLength(4);
  });

  it('never loses at Tic-Tac-Toe, whatever is played against it', () => {
    let games = 0, drawn = 0;
    // Try every sequence of moves a player could make, whoever starts.
    const explore = (cells: Int8Array, mine: boolean): void => {
      const state = {...noughts.create(40, 12, mulberry(1)), cells: cells.slice(), mine};
      if (!mine) { for (let tick = 0; tick < 6 && !state.mine && !state.over; tick++) noughts.step(state, [], mulberry(games + 1)); }
      if (state.over) { games++; expect(state.winner).toBeLessThanOrEqual(0); if (state.winner === 0) drawn++; return; }
      for (let cell = 0; cell < 9; cell++) {
        if (state.cells[cell]) continue;
        const next = {...state, cells: state.cells.slice(), cursor: cell};
        noughts.step(next, ['action'], mulberry(1));
        expect(next.cells[cell]).toBe(1);
        if (next.over) { games++; expect(next.winner).toBe(0); drawn++; } else explore(next.cells, false);
      }
    };
    explore(new Int8Array(9), true);
    explore(new Int8Array(9), false);
    expect(games).toBeGreaterThan(200);
    expect(drawn).toBeGreaterThan(0);
    // The cursor wraps and an occupied cell cannot be taken.
    const state = noughts.create(40, 12, mulberry(1));
    Object.assign(state, {mine: true, cursor: 0});
    state.cells[8] = -1;
    noughts.step(state, ['left', 'up', 'action'], mulberry(1));
    expect(state.cursor).toBe(8);
    expect(state.cells[8]).toBe(-1);
    expect(state.mine).toBe(true);
  });

  it('plays chess several moves deep: it finds a forced mate, wins material by a fork, and thinks in short slices', {timeout: 60000}, () => {
    const random = mulberry(3);
    const think = (state: ReturnType<typeof chess.create>): number => { let worst = 0; for (let tick = 0; tick < 600 && !state.white && !state.result; tick++) { const from = performance.now(); chess.step(state, [], random); worst = Math.max(worst, performance.now() - from); } return worst; };
    // Mate in two for Black: 1... Qg1+ 2. Rxg1 Nf2#, the smothered mate, which starts by giving up the queen.
    const smother = chess.create(98, 24, random);
    smother.board.fill(0);
    smother.board[63] = 6; smother.board[62] = 0; smother.board[61] = 4; smother.board[54] = 1; smother.board[55] = 1;
    smother.board[6] = -6; smother.board[17] = -5; smother.board[47] = -2;
    Object.assign(smother, {white: false, castling: 0});
    think(smother);
    expect(smother.log).toEqual(['Qg1+']);
    smother.cursor = 61; chess.step(smother, ['action'], random); smother.cursor = 62; chess.step(smother, ['action'], random);
    think(smother);
    expect(smother.log.at(-1)).toBe('Nf2#');
    expect(smother.result).toBe('checkmate');
    // A knight fork of king and queen is seen and taken.
    const fork = chess.create(98, 24, random);
    fork.board.fill(0);
    fork.board[60] = 6; fork.board[56] = 5; fork.board[48] = 1; fork.board[4] = -6; fork.board[33] = -2; fork.board[12] = -1;
    Object.assign(fork, {white: false, castling: 0});
    think(fork);
    expect(fork.log).toEqual(['Nc2+']);
    // From the opening it answers within its allowance of positions and never in one long stall.
    const opening = chess.create(98, 24, random);
    chess.step(opening, ['action'], random); chess.step(opening, ['up', 'up', 'action'], random);
    const started = performance.now(), worst = think(opening);
    expect(opening.log).toHaveLength(2);
    expect(performance.now() - started).toBeLessThan(30000);
    expect(worst).toBeLessThan(3000);
    // Three times the same position is a draw.
    const again = chess.create(98, 24, random);
    again.board.fill(0);
    again.board[60] = 6; again.board[4] = -6; again.board[0] = -4; again.board[63] = 4;
    Object.assign(again, {castling: 0});
    const shuffle = (from: number, to: number): void => { again.cursor = from; chess.step(again, ['action'], random); again.cursor = to; chess.step(again, ['action'], random); };
    expect(again.seen.size).toBe(0);
    shuffle(63, 62);
    expect(again.seen.size).toBe(1);
  });

  it('tracks held keys: exactly where the terminal reports releases, and by timing where it does not', () => {
    const legacy = createGameController();
    // A lone press stands for a short hold, then lapses.
    legacy.key('right', undefined, 1000);
    expect(legacy.input(1100)).toMatchObject({exact: false});
    expect(legacy.input(1100).held.has('right')).toBe(true);
    expect(legacy.input(1300).held.has('right')).toBe(false);
    // Auto-repeat keeps it down, and it comes up soon after the repeats stop.
    legacy.key('right', undefined, 2000);
    for (let at = 2400; at <= 3000; at += 40) legacy.key('right', undefined, at);
    expect(legacy.input(3050).held.has('right')).toBe(true);
    expect(legacy.input(3200).held.has('right')).toBe(false);
    // Pressing the other way lets go of the first.
    legacy.key('right', undefined, 4000); legacy.key('left', undefined, 4050);
    expect([...legacy.input(4060).held]).toEqual(['left']);
    const exact = createGameController();
    exact.key('right', 'press', 1000);
    expect(exact.input(60000)).toMatchObject({exact: true});
    expect(exact.input(60000).held.has('right')).toBe(true);
    exact.key('up', 'press', 60010);
    expect([...exact.input(60020).held].sort()).toEqual(['right', 'up']);
    exact.key('right', 'release', 60030);
    expect([...exact.input(60040).held]).toEqual(['up']);
    exact.letGo();
    expect(exact.input(60050).held.size).toBe(0);
    // Key events reach the controller through the input router, and a release is not a new command.
    const routed = createGameController(), sent: string[] = [];
    routed.listen(command => sent.push(command));
    handleGameInput('game', '', {rightArrow: true, eventType: 'press'}, routed, 0, () => undefined, 500);
    handleGameInput('game', ' ', {eventType: 'press'}, routed, 0, () => undefined, 510);
    expect(handleGameInput('game', '', {rightArrow: true, eventType: 'release'}, routed, 0, () => undefined, 900)).toBe(true);
    expect(sent).toEqual(['right', 'action']);
    expect([...routed.input(910).held]).toEqual(['action']);
  });
});
