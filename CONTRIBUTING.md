# Contributing

Thanks for considering a contribution. RadioCLI is intentionally small, but
the bar is high: changes should improve the product, preserve terminal
ergonomics, and respect the unreliability of public radio streams.

## Setup

```bash
npm ci
npm run build
npm run test
```

Install `mpv` for playback controls and metadata polling. On a macOS
configuration supported by Homebrew:

```bash
brew install mpv
```

On Linux, use your package manager's `mpv` package. On Windows x64, use:

```powershell
winget install --id shinchiro.mpv -e
```

Use the [platform installation routes](apps/docs/content/docs/platforms.mdx#installation-and-playback-prerequisites)
for Windows arm64 and other package managers.

## Verification

Run these before opening a PR:

```bash
npm run check
npm run lint
npm run test
npm run build
npm run pack:check
npm run fresh:check -- --require-mpv
npm run check:package
npm run smoke:mcp
npm run docs:check
npm run docs:build
```

Install documentation dependencies with `npm --prefix apps/docs ci` first.
To preview holiday visuals, run `RADIOCLI_HOLIDAYS=1 npm --prefix apps/docs run dev`.
Set the same flag when building the site to enable them in production.
Leave it unset and rebuild to turn them off.
Run `npm run smoke:playback` when changing playback code. Its default fixture is
a local WAV file; mpv uses null audio in deterministic package
checks. These checks exercise the player process and controls, and do not prove
speaker output. `npm run smoke:data` intentionally contacts public providers.

Also run `npm run smoke:network` for playback or transport changes. It uses
loopback HTTP/TLS fixtures with null/dummy audio to verify certificate rejection,
live EOF and stall recovery, finite-media EOF, Stop ownership, and installed
fallback readiness. Set `RADIOCLI_REQUIRE_FALLBACKS=1` when the test host should
have FFmpeg, ffplay and VLC; missing tools then fail instead of being skipped.

Run `npm run build && npm run smoke:cli` when changing shell playback or session
control. It uses an isolated library and silent local WAV with mpv's null audio
output to check background startup, separate CLI controls, presets, and shutdown.

Live provider checks are useful before releases, but ordinary pull requests
should stay deterministic. Run `npm run verify:release` for a full maintainer
pre-release pass that includes live data, playback, packaging, and fresh-install
checks.

## Development Principles

- Keep public provider adapters isolated.
- Treat station streams as unreliable.
- Never make location lookup implicit.
- Prefer clear terminal text over decorative filler.
- Keep command-line and TUI behavior aligned.
- Put OS decisions in `src/platform`; keep capability availability separate from
  runtime eligibility and recorded platform verification.
- Add tests for parsing, storage, layout, or provider transformations when the
  behavior can be checked without live audio.

## Platform verification

The required Node 22/24 CI matrix tests x64 and arm64 installations and real mpv
control. Weekly or manually triggered BSD checks execute the packed JavaScript
in guest kernels. Changes to script harnesses
also require `node --test scripts/packed-smoke.test-node.mjs scripts/install-smoke-mpv.test-node.mjs`.

Record OS release, CPU, endianness, libc, Node/npm versions, artifact hash, and
whether execution was native, virtualized, emulated, or mocked. An installation
test, native command mock, or foreign binary inspection alone cannot promote a
platform to supported. Follow the [support tiers](apps/docs/content/docs/platforms.mdx).

The deterministic visual fixtures cover full, compact, and micro layouts, all
major screens, and receiver styles. Preserve Unicode captures. When rendering
changes intentionally, describe the visible effect in the pull request and do
not update snapshots merely to hide failures.

### Rendering performance

Run the same benchmark before and after a change on the same machine, with
other CPU-intensive work paused. No terminal, audio player or network is needed.

```bash
npm run bench:terminal
npm run bench:receivers
npm run bench:games
npm run bench:interactive
npm run bench:terminal -- --colors=2 --ascii
npm run bench:diff
npm run bench:source
npm run --silent bench:terminal -- --frames=240 --json
npm run bench:memory
```

The terminal, receiver and game commands rebuild and measure the compiled CLI
modules. Use `bench:source` for a quick source run with tsx. The loader can
change scene timings, so compare results from the same mode.

The terminal benchmark includes both suites. Each case warms up for 30 frames
and measures 120 by default. It uses fixed scene times, seeded games and a
persistent production Ink root with incremental updates, truecolor and the
CLI's RTL output wrapper. Build time covers scene generation or game logic
and drawing. Render time includes React, Ink layout and the write to a counting
stream. Total p50 and p95 measure both stages together in milliseconds.
Bytes per frame includes unchanged frames. Over-budget counts compare total
time with the receiver interval or game tick. The clock runs uncapped, so these
counts indicate throughput pressure, not observed frame drops. The benchmark
excludes surrounding UI, terminal paint time and transport delays. Compare
repeated runs instead of setting absolute timing thresholds in CI.

Select plain, 16-color, 256-color or truecolor output with `--colors=0`
through `--colors=3`. Add `--ascii` or `--transparent` independently.
Baseline comparisons require matching display options and suites.

`bench:interactive` drives the Ink input parser with 40 synthetic keypresses
while Seattle Drizzle animates. It reports time to Ink composition, exercises
six resizes and holds a write for 400 ms. It checks that a key still renders,
the receiver adds no queued frames and animation resumes at elapsed time.
It uses a simulated TTY on each CI platform. Terminal painting, ConPTY and
the complete application are outside this measurement.

On pull requests, the **Terminal rendering report** job runs the same harness
against the base and proposed builds on one runner. The job summary reports
relative changes in median time. Timings are informational. To reproduce
locally, capture `--json` output with `npm run --silent bench:terminal -- --json > base.json`
before a change, then run `npm run bench:terminal -- --markdown --baseline base.json`.

The CLI keeps Ink as its only terminal writer. When stdout signals backpressure,
the receiver skips decorative ticks and resumes at the current elapsed phase.
For interactive displays, three consecutive Ink render times at or above
70% of the current interval slow the receiver from 80 to 160 to 240 ms.
Eight consecutive renders within half the next faster interval restore one
step. These initial thresholds reserve time for input and writes. Reduced
motion, game logic and input handling run independently. Cloud and water animation
reuse the four corners of each noise square while scanning a row. This state
expires with the row and holds no scene history.

`bench:diff` is a standalone experiment. It compares sparse and whole-row
updates for opaque truecolor frames with known single-column characters.
The replay checks every cell against the source drawing in a headless xterm
and asserts that unsupported input invalidates the retained frame. It also
checks resizing and unchanged frames. It measures encoding alone and excludes
Ink layout, the surrounding UI and physical terminal behavior. Keep this
encoder isolated until cursor ownership, terminal recovery, accessibility
and fallback behavior have been validated on real terminals.

Receiver changes also run an isolated real-Ink memory regression in the normal
test suite. For a longer accelerated soak (frames run without the 80 ms delay):

```bash
node --expose-gc --import tsx scripts/receiver-memory-smoke.mjs --frames=10000
```

The harness updates one persistent Ink root, discards terminal output, waits
for each frame to flush, and compares
post-GC JavaScript heap after warmup; RSS includes allocator high-water memory
and is recorded separately. It cycles scenery, sizes, themes, ASCII, and
background settings. Like the CLI, it defaults to the production React runtime
before loading the renderer. An explicit `NODE_ENV=development` keeps React's
developer diagnostics, including profiling entries retained by Node; use the
production runtime for memory acceptance. Node 26 has an additional receiver-only CI check on Linux,
macOS, and Windows for issue #55; this does not replace the full Node 22/24
platform matrix or establish full Node 26 platform verification.

## Issue Triage

Playback issues should include station name, country, backend, and
`radiocli check` or `radiocli doctor` output when possible. If the backend is
`ffplay`, pause, mute, volume, and play/pause media-key behavior are expected to
be limited until `mpv` is installed.
