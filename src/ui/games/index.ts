import {chess} from './chess.js';
import {coinRunner} from './coin-runner.js';
import {dinoRun} from './dino-run.js';
import {fallingBlocks} from './falling-blocks.js';
import {flap} from './flap.js';
import {fourInARow} from './four-in-a-row.js';
import {invaders} from './invaders.js';
import {mazeChase} from './maze-chase.js';
import {mines} from './mines.js';
import {nightRacer} from './night-racer.js';
import {noughts} from './noughts.js';
import {paddleBall} from './paddle-ball.js';
import {paddleDuel} from './paddle-duel.js';
import {roadCrossing} from './road-crossing.js';
import {snake} from './snake.js';
import {spaceRocks} from './space-rocks.js';
import {sudoku} from './sudoku.js';
import {twentyFortyEight} from './twenty-forty-eight.js';
import type {Game} from './types.js';

// Each game keeps its own state type; the interface only ever handles a state through the game that made it.
export type AnyGame = Game<any>;
export const games: readonly AnyGame[] = [snake, fallingBlocks, mazeChase, coinRunner, invaders, paddleBall, paddleDuel, flap, dinoRun, spaceRocks, roadCrossing, nightRacer, twentyFortyEight, mines, sudoku, fourInARow, noughts, chess];
export type {GameKey} from './types.js';
