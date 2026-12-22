// Research only. This encoder owns an isolated headless screen and never writes to a user's TTY.
import assert from 'node:assert/strict';
import xterm from '@xterm/headless';
import {games} from '../dist/ui/games/index.js';
import {grid, mulberry, sceneColors} from '../dist/ui/visualizers/cell-canvas.js';
import {buildVisualizer} from '../dist/ui/visualizers/receiver-visualizers.js';
import {appBackground, panelBackground} from '../dist/ui/theme.js';

const esc = '\x1b[';
const rgb = n => [n >> 16 & 255, n >> 8 & 255, n & 255].join(';');
const color = s => Number.parseInt(s.slice(1), 16);
const hex = /^#[\da-f]{6}$/i;
const simple = /^[ -~·„▪\u2500-\u259f\u2800-\u28ff]+$/u;

// Both candidates start with explicit style and cursor state. Gaps may cost
// more than repainting the row. Compare encoded bytes including UTF-8 glyphs.
function encodeRow(cells, start, width, y, changesOnly) {
  let out = '', cursor = -1, ink = -1, paper = -1;
  for (let x = 0; x < width; x++) {
    const i = start + x;
    if (changesOnly && !cells.dirty[i]) continue;
    if (cursor !== x) out += esc + (y + 1) + ';' + (x + 1) + 'H';
    const fg = cells.ink[i], bg = cells.paper[i];
    if (fg !== ink) out += esc + (fg >> 24 ? '1' : '22') + ';38;2;' + rgb(fg) + 'm';
    if (bg !== paper) out += esc + '48;2;' + rgb(bg) + 'm';
    out += String.fromCharCode(cells.glyph[i]);
    cursor = x + 1;
    ink = fg;
    paper = bg;
  }
  return out;
}

function createEncoder() {
  let cells;
  return (rows, width, background) => {
    const size = rows.length * width;
    if (cells?.width !== width || cells.glyph.length !== size) {
      cells = {width, glyph: new Uint16Array(size), ink: new Uint32Array(size),
        paper: new Uint32Array(size), dirty: new Uint8Array(size)};
    }
    let out = '';
    for (const [y, row] of rows.entries()) {
      let x = 0, changed = 0;
      for (const s of row.segments ?? [row]) {
        const fill = s.backgroundColor ?? background;
        if (!simple.test(s.text) || !hex.test(s.color) || !hex.test(fill) || x + s.text.length > width) {
          cells = undefined;
          return null;
        }
        const fg = color(s.color) | (s.bold ? 1 << 24 : 0), bg = color(fill);
        for (let j = 0; j < s.text.length; j++, x++) {
          const i = y * width + x, c = s.text.charCodeAt(j);
          cells.dirty[i] = 0;
          if (cells.glyph[i] === c && cells.ink[i] === fg && cells.paper[i] === bg) continue;
          cells.dirty[i] = 1;
          changed++;
          cells.glyph[i] = c;
          cells.ink[i] = fg;
          cells.paper[i] = bg;
        }
      }
      if (x !== width) {
        cells = undefined;
        return null;
      }
      if (!changed) continue;
      const sparse = encodeRow(cells, width * y, width, y, true);
      const full = changed === width ? sparse : encodeRow(cells, width * y, width, y, false);
      out += Buffer.byteLength(sparse) <= Buffer.byteLength(full) ? sparse : full;
    }
    return out ? esc + '?2026h' + esc + '?25l' + out + esc + '0m' + esc + '?2026l' : '';
  };
}

async function replay(term, data, rows, background) {
  assert.notEqual(data, null, 'Unsupported fixture');
  if (data) await new Promise(done => term.write(data, done));
  for (const [y, row] of rows.entries()) {
    let x = 0;
    for (const s of row.segments ?? [row]) for (const c of s.text) {
      const cell = term.buffer.active.getLine(y).getCell(x++);
      assert.equal(cell.getChars(), c);
      assert.equal(cell.isFgRGB() && cell.getFgColor(), color(s.color));
      assert.equal(cell.isBgRGB() && cell.getBgColor(), color(s.backgroundColor ?? background));
      assert.equal(Boolean(cell.isBold()), Boolean(s.bold));
    }
    assert.equal(x, term.cols);
  }
}

const terminal = (cols, rows) => new xterm.Terminal({cols, rows, allowProposedApi: true});
const probe = createEncoder(), term = terminal(4, 2);
const sample = text => ({text, color: '#000000'});
for (const [width, height] of [[4, 2], [2, 4], [4, 2]]) {
  term.resize(width, height);
  const rows = Array(height).fill(sample('a'.repeat(width)));
  await replay(term, probe(rows, width, appBackground), rows, appBackground);
  assert.equal(probe(rows, width, appBackground), '');
  for (const text of ['界', 'e\u0301', '👩‍💻', '\x1b', '']) {
    assert.equal(probe([sample(text), ...rows.slice(1)], width, appBackground), null);
    assert.ok(probe(rows, width, appBackground));
  }
}
term.dispose();

const playback = {state: 'playing', ready: true, backend: 'mpv', volume: 70, muted: false};
const results = [];
for (const name of ['paddle-ball', 'night-racer', 'manhattan-harbor', 'seattle-drizzle']) {
  const game = games.find(g => g.id === name);
  const width = 100, height = game ? 24 : 14, random = mulberry(7);
  const background = game ? appBackground : panelBackground;
  const screen = terminal(width, height), encode = createEncoder();
  let state = game?.create(width, height, random), bytes = 0;
  const times = [];
  for (let pulse = 0; pulse < 150; pulse++) {
    let rows;
    if (game) {
      if (game.status(state).over) state = game.create(width, height, random);
      game.step(state, game.id === 'paddle-ball' ? ['action'] : [], random);
      const canvas = grid(width, height, 'violet');
      game.draw(state, canvas, {ascii: false, colour: true, tone: sceneColors('violet')});
      rows = canvas.finish();
    } else {
      rows = buildVisualizer(name, pulse, width, height, null, playback, 'amber', 'standard',
        {nowMs: 1766000000000 + pulse * 80});
    }
    const start = performance.now();
    const data = encode(rows, width, background);
    const elapsed = performance.now() - start;
    await replay(screen, data, rows, background);
    if (pulse >= 30) {
      times.push(elapsed);
      bytes += Buffer.byteLength(data);
    }
  }
  screen.dispose();
  results.push({name, validatedFrames: 150, bytesPerFrame: Math.round(bytes / times.length),
    encodeP50Ms: Number(times.sort((a, b) => a - b)[59].toFixed(3))});
}
console.table(results);
