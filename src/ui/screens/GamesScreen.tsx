import React, {useEffect, useReducer, useRef} from 'react';
import {Box, Text} from 'ink';
import type {ThemeName} from '../../types.js';
import {ScreenHeader} from '../components/ScreenHeader.js';
import {ReceiverVisualRow} from '../components/ReceiverVisualRow.js';
import {toAsciiSafe} from '../ascii.js';
import {useDisplay} from '../display-context.js';
import {displayWidth, truncate} from '../format.js';
import {visibleWindow} from '../list-window.js';
import {textMuted, themeAccent} from '../theme.js';
import {games} from '../games/index.js';
import type {GameController, GameSession} from '../games/controller.js';
import {grid, mulberry, sceneColors} from '../visualizers/cell-canvas.js';

export function GamesScreen({selected, controller, theme, width, height}: {
  selected: number; controller: GameController; theme: ThemeName; width: number; height: number;
}): React.ReactElement {
  const {ascii} = useDisplay();
  const a = (value: string): string => ascii ? toAsciiSafe(value) : value;
  const accent = themeAccent(theme), roomy = height >= 8;
  const rows = Math.max(1, height - (roomy ? 3 : 1)), window = visibleWindow(games, selected, rows);
  const nameWidth = Math.max(...games.map(game => displayWidth(game.name))) + 2;
  return (
    <Box flexDirection="column" height={height} width={width} overflow="hidden">
      <ScreenHeader title="Games" theme={theme} width={width} subtitle={roomy ? 'Play while you listen. The radio keeps going.' : undefined} />
      <Box flexDirection="column" marginTop={roomy ? 1 : 0} height={rows} overflow="hidden">
        {window.items.map((game, offset) => {
          const index = window.start + offset, active = index === selected, best = controller.bests.get(game.id);
          const resume = controller.session?.game === game && !game.status(controller.session.state).over;
          const detail = width >= 56 ? `  ${game.blurb}${resume ? ' · in progress' : best ? ` · best ${best}` : ''}` : resume ? '  in progress' : '';
          return (
            <Box key={game.id}>
              <Text color={active ? accent : undefined} bold={active}>{active ? '> ' : '  '}</Text>
              <Box width={width >= 56 ? nameWidth : undefined}><Text color={active ? accent : undefined} bold={active}>{game.name}</Text></Box>
              <Text color={textMuted}>{a(truncate(detail, Math.max(0, width - nameWidth - 2)))}</Text>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** One game in play. It keeps its own clock, so a tick redraws these rows and nothing above them. */
export function GameScreen({controller, theme, width, height}: {
  controller: GameController; theme: ThemeName; width: number; height: number;
}): React.ReactElement {
  const {ascii, colorLevel, app} = useDisplay();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const game = controller.current, accent = themeAccent(theme);
  // The header gives way before the board does: a game that only just fits still gets all its rows.
  const header = height - 1 >= game.minRows, cols = Math.max(1, width), rows = Math.max(1, height - (header ? 1 : 0)), fits = cols >= game.minCols && rows >= game.minRows;
  const sessionRef = useRef<GameSession | null>(null);
  if (fits && (sessionRef.current?.game !== game || sessionRef.current.cols !== cols || sessionRef.current.rows !== rows)) {
    const kept = sessionRef.current?.game === game ? sessionRef.current : controller.session;
    // A game in progress survives a resize when it can still be drawn in the new area; otherwise a new one starts at the new size.
    if (kept && kept.game === game && !kept.failed && !game.status(kept.state).over && ((kept.cols === cols && kept.rows === rows) || game.fits?.(kept.state, cols, rows))) sessionRef.current = Object.assign(kept, {cols, rows});
    else {
      const random = mulberry((Date.now() ^ (cols << 16) ^ rows) >>> 0);
      sessionRef.current = {game, state: game.create(cols, rows, random), random, cols, rows, paused: false, keys: [], failed: false};
    }
    controller.session = sessionRef.current;
  }
  const session = fits ? sessionRef.current : null;

  useEffect(() => {
    if (!session) return;
    const restart = (): void => {
      const random = mulberry(Date.now() >>> 0);
      Object.assign(session, {state: game.create(session.cols, session.rows, random), random, paused: false, keys: [], failed: false});
    };
    const live = (): boolean => !session.paused && !session.failed && !game.status(session.state).over;
    const tick = (inputOnly = false): void => {
      // A fault inside a game ends that game, never the radio around it.
      try { game.step(session.state, session.keys.splice(0), session.random, {...controller.input(Date.now()), inputOnly}); } catch { session.failed = true; }
      const status = game.status(session.state);
      if (status.over && status.score > (controller.bests.get(game.id) ?? 0)) controller.bests.set(game.id, status.score);
    };
    // Ticks fall due at a steady rate. A key press brings the next one forward to now, so the game answers at once,
    // and the one after keeps its place: the pace is the same however much is typed.
    let due = performance.now() + game.tickMs, early = false, timer: ReturnType<typeof setTimeout>;
    const arm = (): void => {
      timer = setTimeout(() => {
        if (performance.now() - due > 4 * game.tickMs) due = performance.now();
        due += game.tickMs;
        // An early tick has already spent this slot. Buffered presses may now borrow the next one.
        const buffered = session.keys.length > 0;
        if (live() && (!early || buffered)) { tick(); redraw(); }
        early = early && buffered;
        arm();
      }, Math.max(0, due - performance.now()));
    };
    arm();
    const stop = controller.listen(command => {
      const over = session.failed || game.status(session.state).over;
      if (command === 'restart' || (over && (command === 'confirm' || command === 'action'))) { restart(); early = false; controller.letGo(); }
      else if (command === 'pause') { session.paused = !session.paused; session.keys.length = 0; controller.letGo(); }
      else if (session.paused) session.paused = false;
      else if (!over && session.keys.length < 8) {
        session.keys.push(command === 'confirm' ? 'action' : command);
        if (game.immediateInput) tick(true);
        else if (!early) { early = true; tick(); }
      }
      redraw();
    });
    return () => {
      // Leaving the screen pauses the game; it is still there to come back to.
      session.paused = true;
      session.keys.length = 0;
      controller.letGo();
      clearTimeout(timer);
      stop();
    };
  }, [controller, game, session]);

  if (!session) {
    return (
      <Box flexDirection="column" height={height} width={width} overflow="hidden">
        <Text color={accent} bold>{game.name}</Text>
        <Text color={textMuted}>{truncate(`Needs ${game.minCols}x${game.minRows + 1} or more. Enlarge the terminal, or press Esc for other games.`, width)}</Text>
      </Box>
    );
  }
  const status = game.status(session.state), best = controller.bests.get(game.id) ?? 0;
  let g = grid(cols, rows, theme);
  try { game.draw(session.state, g, {ascii, colour: colorLevel > 0, tone: sceneColors(theme)}); } catch { session.failed = true; g = grid(cols, rows, theme); }
  const banner = session.failed ? 'This game stopped - Enter for a new one' : status.over ? (status.won ? 'YOU WIN' : 'GAME OVER') + ' - Enter to play again' : session.paused ? 'PAUSED - any key to go on' : '';
  if (banner) {
    const text = ` ${truncate(banner, Math.max(1, cols - 2))} `, left = Math.max(0, Math.floor((cols - text.length) / 2));
    for (let x = 0; x < text.length; x++) g.set(left + x, Math.floor(rows / 2), text[x]!, '#0a0b10', accent, true);
  }
  const lives = status.lives === undefined ? '' : ascii || width < 40 ? ` x${status.lives}` : ' ' + '♥'.repeat(Math.max(0, status.lives));
  const facts = [`score ${status.score}`, best > 0 ? `best ${best}` : '', status.level ? `level ${status.level}` : '', status.note ?? ''].filter(Boolean).join(' · ');
  return (
    <Box flexDirection="column" height={height} width={width} overflow="hidden">
      {header ? (
        <Box flexShrink={0}>
          <Text color={accent} bold>{truncate(game.name, Math.max(4, width - 8))}</Text>
          <Text color={status.lives === 1 ? sceneColors(theme)('#ff5d73') : accent}>{lives}</Text>
          <Text color={textMuted}>{'  ' + truncate(ascii ? toAsciiSafe(facts) : facts, Math.max(0, width - displayWidth(game.name) - displayWidth(lives) - 2))}</Text>
        </Box>
      ) : null}
      {g.finish().map((row, index) => <Box key={index} height={1} flexShrink={0}><ReceiverVisualRow row={row} width={cols} ascii={ascii} backgroundColor={app} /></Box>)}
    </Box>
  );
}
