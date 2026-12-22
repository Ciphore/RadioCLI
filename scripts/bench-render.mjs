// Accelerate the production frame path into a counting TTY. No player or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PassThrough, Writable} from 'node:stream';
import {parseArgs} from 'node:util';

const {values} = parseArgs({options: {
  suite: {type: 'string', default: 'all'},
  frames: {type: 'string', default: '120'},
  colors: {type: 'string', default: '3'},
  ascii: {type: 'boolean', default: false},
  transparent: {type: 'boolean', default: false},
  source: {type: 'boolean'},
  markdown: {type: 'boolean'},
  baseline: {type: 'string'},
  json: {type: 'boolean'}
}});
const frames = Number(values.frames);
assert(Number.isSafeInteger(frames) && frames > 0, '--frames must be a positive integer');
assert(['all', 'receivers', 'games'].includes(values.suite), 'Unknown --suite');
assert(['0', '1', '2', '3'].includes(values.colors), '--colors must be 0, 1, 2 or 3');
const {colors, ascii, transparent, suite} = values;
const warmup = 30;
const target = values.source ? 'src' : 'dist';
const runtime = {target, node: process.version, platform: process.platform, arch: process.arch, frames, warmup, suite, colors, ascii, transparent};
let base;
if (values.baseline) {
  assert(values.markdown && !values.json, '--baseline requires --markdown output');
  base = JSON.parse(readFileSync(values.baseline, 'utf8'));
  for (const [key, value] of Object.entries(runtime)) {
    assert.equal(base[key], value, `Baseline ${key} must match this run`);
  }
}
process.env.NODE_ENV = 'production';
const ui = file => import(`../${target}/ui/${file}.js`);
const [
  {default: React}, {Box, render}, {configureTerminalRenderer}, {DisplayContext, resolveDisplayMode},
  {rtlSafeOutput}, {ReceiverVisualRow}, {buildVisualizer}, {grid, mulberry, sceneColors}, {games}
] = await Promise.all([
  import('react'), import('ink'), ui('terminal-renderer'), ui('display-context'),
  ui('rtl-output'), ui('components/ReceiverVisualRow'),
  ui('visualizers/receiver-visualizers'), ui('visualizers/cell-canvas'),
  ui('games/index')
]);

const env = {FORCE_COLOR: colors};
await configureTerminalRenderer(env);
const display = resolveDisplayMode({asciiMode: ascii, transparentBackground: transparent}, env);
assert.equal(display.colorLevel, Number(colors));
assert.equal(display.ascii, ascii);
const playback = {state: 'playing', ready: true, backend: 'mpv', volume: 70, muted: false};
const e = React.createElement;
let nonAscii = false;
let bytes = 0;
let renders = 0;
const sink = Object.assign(new Writable({
  write(chunk, _encoding, done) {
    if (ascii && /[^\x00-\x7f]/u.test(chunk.toString())) nonAscii = true;
    bytes += chunk.length;
    done();
  }
}), {isTTY: true, columns: 100, rows: 30});
const input = Object.assign(new PassThrough(), {isTTY: true, setRawMode: () => input});
const view = render(null, {
  stdout: rtlSafeOutput(sink, env), stderr: sink, stdin: input, interactive: true,
  incrementalRendering: true, isScreenReaderEnabled: false, patchConsole: false,
  exitOnCtrlC: false, maxFps: 100_000, kittyKeyboard: {mode: 'disabled'},
  onRender: () => { renders++; }
});

function percentile(samples, fraction) {
  samples.sort((a, b) => a - b);
  return Number(samples[Math.ceil(samples.length * fraction) - 1].toFixed(3));
}

async function measure(name, width, height, game) {
  sink.columns = width;
  sink.rows = height + 6;
  const backgroundColor = game ? display.app : display.panel;
  const random = mulberry(7);
  const look = {ascii, colour: display.colorLevel > 0, tone: sceneColors('violet')};
  const budgetMs = game?.tickMs ?? 80;
  let state = game?.create(width, height, random);
  function build(pulse) {
    if (!game) return buildVisualizer(name, pulse, width, height, null, playback, 'amber',
      width === 24 ? 'micro' : 'standard', {nowMs: 1766000000000 + pulse * budgetMs}, display.colorLevel);
    if (game.status(state).over) state = game.create(width, height, random);
    game.step(state, name === 'paddle-ball' ? ['action'] : [], random);
    const canvas = grid(width, height, 'violet');
    game.draw(state, canvas, look);
    return canvas.finish();
  }

  const buildTimes = [], renderTimes = [], totals = [];
  let totalBytes = 0;
  for (let pulse = 0; pulse < warmup + frames; pulse++) {
    const previous = renders;
    bytes = 0;
    const start = performance.now();
    const rows = build(pulse);
    const built = performance.now();
    view.rerender(e(DisplayContext.Provider, {value: display},
      e(Box, {width, height, flexDirection: 'column', overflow: 'hidden', backgroundColor},
        rows.map((row, key) => {
          const child = e(ReceiverVisualRow, {key, row, width, ascii, backgroundColor});
          return game ? e(Box, {key, height: 1, flexShrink: 0}, child) : child;
        }))));
    await view.waitUntilRenderFlush();
    const end = performance.now();
    assert(!nonAscii, `Non-ASCII output in ${name} at pulse ${pulse}`);
    assert(renders > previous, 'Ink skipped a requested frame');
    if (pulse < warmup) continue;
    buildTimes.push(built - start);
    renderTimes.push(end - built);
    totals.push(end - start);
    totalBytes += bytes;
  }
  return {
    name, area: width + 'x' + height, buildP50: percentile(buildTimes, 0.5),
    renderP50: percentile(renderTimes, 0.5), totalP50: percentile(totals, 0.5),
    totalP95: percentile(totals, 0.95), bytesPerFrame: Math.round(totalBytes / frames),
    budgetMs, overBudget: totals.filter(ms => ms > budgetMs).length
  };
}

const results = [];
try {
  if (values.suite !== 'games') {
    results.push(await measure('ultracode', 24, 3));
    for (const name of ['ultracode', 'starfield', 'manhattan-harbor', 'seattle-drizzle', 'flyover']) {
      results.push(await measure(name, 100, 14));
    }
    for (const name of ['ultracode', 'seattle-drizzle']) results.push(await measure(name, 160, 32));
  }
  if (values.suite !== 'receivers') {
    for (const game of games.filter(game => ['paddle-ball', 'night-racer'].includes(game.id))) {
      results.push(await measure(game.id, 100, 24, game));
    }
  }
} finally {
  view.unmount();
  await view.waitUntilExit();
  input.destroy();
  sink.destroy();
}

if (values.json) console.log(JSON.stringify({...runtime, results}));
else if (values.markdown) {
  console.log(`### Terminal rendering · ${target} · ${runtime.node} · ${runtime.platform} ${runtime.arch} · color level ${colors} · ${ascii ? 'ASCII' : 'Unicode'}${transparent ? ' · transparent' : ''}\n`);
  console.log(`${frames} frames after ${warmup} warmup frames per case. Times in ms. Negative changes are faster.\n`);
  console.log('| Scene | Size | Build p50 | Render p50 | Total p50 | Δ p50 vs base | Total p95 | Bytes/frame | Over budget |');
  console.log('|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of results) {
    const old = base?.results.find(b => b.name === r.name && b.area === r.area);
    const delta = old?.totalP50 ? ((r.totalP50 / old.totalP50 - 1) * 100).toFixed(1) + '%' : '—';
    console.log('| ' + [r.name, r.area, r.buildP50, r.renderP50, r.totalP50, delta, r.totalP95, r.bytesPerFrame, r.overBudget].join(' | ') + ' |');
  }
} else {
  console.log(runtime, 'Timings in ms, including scene generation in totals');
  console.table(results);
}
