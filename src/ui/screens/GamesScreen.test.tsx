import {act} from 'react';
import {render} from 'ink-testing-library';
import {afterEach, expect, it, vi} from 'vitest';
import {coinRunner} from '../games/coin-runner.js';
import {createGameController, handleGameInput} from '../games/controller.js';
import {mines} from '../games/mines.js';
import {paddleDuel} from '../games/paddle-duel.js';
import {snake} from '../games/snake.js';
import {GameScreen} from './GamesScreen.js';

afterEach(() => vi.useRealTimers());

it('applies successive flag presses immediately and charges time only on scheduled ticks', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2030, 0, 1));
  const controller = createGameController();
  controller.current = mines;
  const view = render(<GameScreen controller={controller} theme="green" width={44} height={20} />);
  try {
    await act(async () => {});
    const state = controller.session!.state as ReturnType<typeof mines.create>;
    act(() => controller.send('alt'));
    expect(state.flags[state.cursor]).toBe(1);
    act(() => controller.send('alt'));
    expect(state.flags[state.cursor]).toBe(0);
    act(() => controller.send('action'));
    act(() => controller.send('right'));
    expect(state.clock).toBe(0);
    await act(async () => vi.advanceTimersByTimeAsync(mines.tickMs));
    expect(state.clock).toBe(1);
  } finally { view.unmount(); }
});

it('consumes buffered real-time inputs at the next boundary and preserves physics speed', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2030, 0, 1));
  const controller = createGameController();
  const step = vi.fn(snake.step);
  controller.current = {...snake, step};
  const view = render(<GameScreen controller={controller} theme="green" width={44} height={20} />);
  try {
    await act(async () => {});
    act(() => { controller.send('up'); controller.send('left'); });
    expect(step).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(snake.tickMs));
    expect(step).toHaveBeenCalledTimes(2);
    expect(step.mock.calls[1]?.[1]).toEqual(['left']);
    await act(async () => vi.advanceTimersByTimeAsync(snake.tickMs));
    expect(step).toHaveBeenCalledTimes(2);
  } finally { view.unmount(); }
});

it('moves the ball on evenly spaced ticks while the paddle receives keyboard repeats', async () => {
  vi.useFakeTimers();
  const controller = createGameController();
  const step = vi.fn(paddleDuel.step);
  controller.current = {...paddleDuel, step};
  const view = render(<GameScreen controller={controller} theme="green" width={44} height={20} />);
  try {
    await act(async () => {});
    for (let i = 0; i < 3; i++) {
      await act(async () => vi.advanceTimersByTimeAsync(10));
      act(() => controller.send('down'));
      expect(step).toHaveBeenCalledTimes(Math.floor((i + 1) / 3));
    }
    await act(async () => vi.advanceTimersByTimeAsync(30));
    expect(step).toHaveBeenCalledTimes(2);
  } finally { view.unmount(); }
});

it('runs and jumps on the same tick even after a burst of repeats and a short Space tap', async () => {
  vi.useFakeTimers();
  const controller = createGameController();
  controller.current = coinRunner;
  const view = render(<GameScreen controller={controller} theme="green" width={80} height={22} />);
  try {
    await act(async () => {});
    const state = controller.session!.state as ReturnType<typeof coinRunner.create>;
    const {x, y} = state;
    const send = (input: string, eventType: 'press' | 'repeat' | 'release') =>
      handleGameInput('game', input, {eventType}, controller, 0, () => undefined);
    act(() => {
      send('d', 'press');
      for (let i = 0; i < 12; i++) send('d', 'repeat');
      send(' ', 'press');
      send(' ', 'release');
    });
    await act(async () => vi.advanceTimersByTimeAsync(coinRunner.tickMs));
    expect(state.x).toBeGreaterThan(x);
    expect(state.y).toBeLessThan(y);
    expect([...controller.input(Date.now()).held]).toEqual(['right']);
  } finally { view.unmount(); }
});
