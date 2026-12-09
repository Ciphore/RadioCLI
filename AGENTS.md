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
- `resetPulse: true` restarts a style's opening when playback starts; add `restartOnResume: true` to replay it after a pause too.
- Preview without a terminal: `npx tsx scripts/preview-styles.mts <style,style> <pulse> <width> <height>`.

## Games

- Games live in `src/ui/games/`. Each is a pure state machine (`create`, `step`, `draw`, `status`) with no timers or terminal access; `GameScreen` owns the clock and `handleGameInput` routes keys.
- Every game must draw recognisably with `look.ascii` (ASCII only) and without colour, and declare the smallest area it fits in `minCols`/`minRows`.
- Games fill the area they are given: pick a tile size from `cols`/`rows` in `create` (square tiles are `2 * size` columns by `size` rows) rather than capping the board. `games.test.ts` checks every game covers at least 80% of the rows.
- Shared drawing lives in `games/draw.ts`: `slab` (solid colour or a character), `paint` + `picture` (pixel art in half blocks, with an ASCII/no-colour fallback), `frame`, `figures`. Pass palette colours through `look.tone` so Mono stays grey.
- A game whose state does not depend on the area (or can be redrawn at another scale) implements `fits` so it survives a resize.
- Keys: `up`/`down`/`left`/`right`, `action` (Space/Enter), `alt` (`f`/`x`), and `1`-`9` for a game that sets `digits`. `step` also gets `input.held` (keys down now) and `input.exact` (true when the terminal reports releases). Use `held` for movement and treat a key in `keys` as held for that tick, so a game plays from `keys` alone in tests.
- `GameScreen` applies turn-based input immediately with `input.inputOnly`, keeping clocks and computer turns on their scheduled ticks. Continuous-motion games read queued actions and held directions together on a steady clock. Discrete movement games can set `earlyInput` to bring their next step forward. Write motion in units per second with a `DT` constant so the tick length can change.
- A long computation (chess search) must be spread over ticks and bounded by a count of work done, never by the clock.
- Preview without a terminal: `npx tsx scripts/preview-games.mts <id,id> <cols> <rows> <ticks> [text|ascii|plain|mono|json]`.
- Overview has ten entries; digits 1-9 and 0 jump to them.
