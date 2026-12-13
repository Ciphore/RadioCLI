/** Dev-only: play a game for some ticks with random keys and print the frame in ANSI truecolor. */
import {games} from '../src/ui/games/index.js';
import {grid, mulberry, sceneColors} from '../src/ui/visualizers/cell-canvas.js';

const [ids = '', cols = '98', rows = '24', ticks = '60', mode = ''] = process.argv.slice(2);
const background = '#070a0f';
const ansi = (hex: string, base: number): string => { const n = Number.parseInt(hex.slice(1), 16); return `\u001B[${base};2;${n >> 16 & 255};${n >> 8 & 255};${n & 255}m`; };

for (const game of games.filter(game => !ids || ids.split(',').includes(game.id))) {
  const random = mulberry(7), state = game.create(Number(cols), Number(rows), random), keys = ['up', 'down', 'left', 'right', 'action', 'alt'] as const;
  for (let tick = 0; tick < Number(ticks) && !game.status(state).over; tick++) game.step(state, random() < 0.3 ? [keys[Math.floor(random() * keys.length)]!] : [], random);
  const g = grid(Number(cols), Number(rows), mode === 'mono' ? 'mono' : 'violet');
  game.draw(state, g, {ascii: mode === 'ascii', colour: mode !== 'plain', tone: sceneColors(mode === 'mono' ? 'mono' : 'violet')});
  if (mode === 'json') { console.log(JSON.stringify({name: game.id, rows: g.finish().map(row => row.segments)})); continue; }
  console.log(`\n=== ${game.name} ${cols}x${rows} ${JSON.stringify(game.status(state))}`);
  for (const row of g.finish()) console.log(row.segments.map(cell => mode === 'plain' ? cell.text : mode === 'text' ? (cell.backgroundColor ? cell.text.replaceAll(' ', '█') : cell.text) : `${cell.bold ? '\u001B[1m' : ''}${ansi(cell.color, 38)}${ansi(cell.backgroundColor ?? background, 48)}${cell.text}\u001B[0m`).join(''));
}
