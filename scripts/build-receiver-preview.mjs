/** Bundle the actual CLI renderers for the website without changing their Node ESM imports. */
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const requireDocs = createRequire(new URL('../apps/docs/package.json', import.meta.url));
const {build} = requireDocs('esbuild');
const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../apps/docs/.generated/', import.meta.url);
const metaExports = [
  "export {receiverEdition, receiverName, receiverNumber, wallClockReceiverStyles} from './src/ui/visualizers/receiver-style-registry.js';",
  "export {receiverStyleNames, themeNames} from './src/types.js';",
  "export {themeAccent} from './src/ui/theme.js';",
];
const engineExports = [
  "export {buildVisualizer} from './src/ui/visualizers/receiver-visualizers.js';",
  ...metaExports,
];
await mkdir(output, {recursive: true});
await Promise.all([
  build({
    stdin: {contents: metaExports.join('\n'), resolveDir: root, loader: 'ts'},
    outfile: fileURLToPath(new URL('receiver-meta.js', output)),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
  }),
  build({
    stdin: {contents: engineExports.join('\n'), resolveDir: root, loader: 'ts'},
    outfile: fileURLToPath(new URL('receiver-engine.js', output)),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    inject: [fileURLToPath(new URL('../apps/docs/lib/receiver-buffer.ts', import.meta.url))],
    minify: true,
  }),
]);
await Promise.all([
  writeFile(new URL('receiver-meta.d.ts', output),
    metaExports.join('\n').replaceAll("'./src/", "'../../../src/") + '\n'),
  writeFile(new URL('receiver-engine.d.ts', output),
    engineExports.join('\n').replaceAll("'./src/", "'../../../src/") + '\n'),
]);

// Audit visible foreground/background colors against the actual renderer.
// Exclude mono: original-color scenes intentionally have a monochrome mode.
const engine = await import(new URL('receiver-engine.js', output));
const colorThemes = engine.themeNames.filter(theme => theme !== 'mono');
const colorBehavior = {};
function visibleColors(lines) {
  const colors = [];
  for (const row of lines) for (const segment of row.segments ?? [row]) {
    for (const glyph of segment.text) {
      if (segment.backgroundColor) colors.push(segment.backgroundColor);
      if (glyph.trim() && glyph !== '\u2800') colors.push(segment.color);
    }
  }
  return colors;
}
for (const style of engine.receiverStyleNames) {
  let original = false;
  let themed = false;
  for (const pulse of [0, 10, 20, 40, 60, 80, 100, 124]) {
    // Once both behaviours are visible, later frames cannot change the classification.
    if (original && themed) break;
    const base = visibleColors(engine.buildVisualizer(
      style, pulse, 120, 30, null, {state: 'playing', ready: true}, colorThemes[0]
    ));
    const alt = visibleColors(engine.buildVisualizer(
      style, pulse, 120, 30, null, {state: 'playing', ready: true}, colorThemes[1]
    ));
    let sameIndices = null;
    for (let index = 0; index < base.length; index++) {
      if (base[index] !== alt[index]) {
        themed = true;
      } else if (!original) {
        (sameIndices ??= []).push(index);
      }
    }
    if (sameIndices && !original) {
      for (let t = 2; t < colorThemes.length && sameIndices.length > 0; t++) {
        const frame = visibleColors(engine.buildVisualizer(
          style, pulse, 120, 30, null, {state: 'playing', ready: true}, colorThemes[t]
        ));
        const stillSame = [];
        for (let i = 0; i < sameIndices.length; i++) {
          const index = sameIndices[i];
          if (frame[index] === base[index]) stillSame.push(index);
          else themed = true;
        }
        sameIndices = stillSame;
      }
      if (sameIndices.length > 0) original = true;
    }
  }
  colorBehavior[style] = !themed ? 'original' : original ? 'mixed' : 'themed';
}
await writeFile(new URL('receiver-colors.ts', output),
  `// Generated from the terminal renderers.\nexport const receiverColorBehavior = ${JSON.stringify(colorBehavior, null, 2)} as const;\n`);
