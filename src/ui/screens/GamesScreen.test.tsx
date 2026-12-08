import {act} from 'react';
import {render} from 'ink-testing-library';
import {afterEach, expect, it, vi} from 'vitest';
import {createGameController} from '../games/controller.js';
import {mines} from '../games/mines.js';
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
