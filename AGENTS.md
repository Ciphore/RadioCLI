# RadioCLI agent notes

## Verification

- `npm run check` — typecheck.
- `npm run lint` — unused locals, whitespace, and unused exports (knip).
- `npm test` — vitest. Receiver changes alter `src/ui/__snapshots__/visual-baseline.test.tsx.snap`; review the diff, then `npx vitest run -u`.
- `npm run verify` — all of the above plus build and data smoke.

## Receiver styles

- Styles live in `src/ui/visualizers/`; ids, sizing and flags are in `receiver-style-registry.ts`. Renaming an id needs an entry in `migrateReceiverStyle`.
- Canvases: `pixels` (half blocks), `braille`, `raster` (quadrant blocks, 2x2 pixels per cell, in `fine-canvas.ts`) and `lumen` (braille strokes with a glow). Prefer `raster`/`lumen` for new work.
- Live time-of-day scenes are in `live-scenes.ts` and need `wallClock: true` in the registry so the frame hook passes `nowMs`.
- Builders must be pure functions of their arguments (no `Date.now()`), and stay grey on the `mono` theme.
- Preview without a terminal: `npx tsx scripts/preview-styles.mts <style,style> <pulse> <width> <height>`.
