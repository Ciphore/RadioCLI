// Exercise Ink's actual input parser, resize listeners and receiver clock.
// A held write callback gives deterministic backpressure without a real TTY.
import assert from 'node:assert/strict';
import {PassThrough, Writable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';

process.env.NODE_ENV = 'production';
delete process.env.RADIOCLI_DISABLE_ANIMATION;
delete process.env.RADIO_ATLAS_DISABLE_ANIMATION;
const {default: React, useState} = await import('react');
const {Box, Text, render, useInput, useWindowSize} = await import('ink');
const {ReceiverAnimationProvider, useReceiverPulse} = await import('../dist/ui/receiver-animation.js');
const {recordRenderTime} = await import('../dist/ui/receiver-cadence.js');
const {rtlSafeOutput} = await import('../dist/ui/rtl-output.js');
const {ReceiverVisualRow} = await import('../dist/ui/components/ReceiverVisualRow.js');
const {DisplayContext, resolveDisplayMode} = await import('../dist/ui/display-context.js');
const {configureTerminalRenderer} = await import('../dist/ui/terminal-renderer.js');
const {buildVisualizer} = await import('../dist/ui/visualizers/receiver-visualizers.js');

const env = {FORCE_COLOR: '3'};
await configureTerminalRenderer(env);
const display = resolveDisplayMode({}, env);
const playback = {state: 'playing', ready: true, backend: 'mpv', volume: 70, muted: false};
const e = React.createElement;
let block = false, release;
const sink = Object.assign(new Writable({
  highWaterMark: 1024,
  write(_chunk, _encoding, done) {
    if (block) release = done;
    else done();
  }
}), {isTTY: true, columns: 100, rows: 24});
const stdout = rtlSafeOutput(sink, env);
const stdin = Object.assign(new PassThrough(), {isTTY: true, setRawMode: () => stdin, ref: () => stdin, unref: () => stdin});
let pulse = 0, width = 0, keys = 0, renderedKeys = 0, renderedAt = 0;
function Scene() {
  pulse = useReceiverPulse();
  width = useWindowSize().columns;
  const rows = buildVisualizer('seattle-drizzle', pulse, width, 10, null, playback, 'amber',
    'standard', {nowMs: 1766000000000 + pulse * 80});
  return e(Box, {width, flexDirection: 'column', backgroundColor: display.panel},
    rows.map((row, key) => e(ReceiverVisualRow, {row, key, width, ascii: false, backgroundColor: display.panel})));
}
function Counter() {
  const [count, setCount] = useState(0);
  useInput(key => { if (key === 'x') setCount(n => n + 1); });
  keys = count;
  return e(Text, null, String(count));
}
const view = render(e(DisplayContext.Provider, {value: display},
  e(ReceiverAnimationProvider, {screen: 'now-playing', playback, receiverStyle: 'seattle-drizzle', reduceMotion: false},
    e(Box, {flexDirection: 'column'}, e(Counter), e(Scene)))), {
  stdout, stdin, stderr: sink, interactive: true, incrementalRendering: true, maxFps: 60,
  patchConsole: false, exitOnCtrlC: false, kittyKeyboard: {mode: 'disabled'},
  onRender({renderTime}) {
    recordRenderTime(stdout, renderTime);
    if (keys !== renderedKeys) {
      renderedKeys = keys;
      renderedAt = performance.now();
    }
  }
});
async function until(condition, description) {
  const deadline = performance.now() + 5000;
  while (!condition()) {
    assert(performance.now() < deadline, description);
    await delay(2);
  }
}
async function press() {
  const expected = renderedKeys + 1;
  const start = performance.now();
  stdin.write('x');
  await until(() => renderedKeys === expected, 'Input failed to render');
  return renderedAt - start;
}
try {
  await until(() => pulse > 0, 'Animation did not start');
  const times = [];
  for (let i = 0; i < 40; i++) {
    await delay(11);
    times.push(await press());
  }
  times.sort((a, b) => a - b);
  for (const columns of [40, 120, 54, 100, 60, 90]) {
    sink.columns = columns;
    sink.emit('resize');
    await until(() => width === columns, 'Scene missed resize');
  }
  await view.waitUntilRenderFlush();
  block = true;
  await until(() => release && sink.writableNeedDrain, 'Expected a blocked frame');
  const stalled = pulse;
  const blockedBytes = sink.writableLength;
  const blockedKeyMs = await press();
  await until(() => sink.writableLength > blockedBytes, 'Key update was never queued');
  const queuedBytes = sink.writableLength;
  await delay(400);
  assert.equal(pulse, stalled, 'Receiver advanced behind blocked output');
  assert.equal(sink.writableLength, queuedBytes, 'Queued additional writes during stall');
  block = false;
  release();
  release = undefined;
  await until(() => pulse > stalled, 'Animation failed to resume');
  assert(pulse >= stalled + 4, 'Animation replayed stale frames');
  console.log({keys: renderedKeys, inputToRenderP50Ms: times[19], inputToRenderP95Ms: times[37],
    blockedKeyMs, queuedBytes, resumedAfterTicks: pulse - stalled});
} finally {
  block = false;
  release?.();
  view.unmount();
  await view.waitUntilExit();
  stdin.destroy();
  sink.destroy();
}
