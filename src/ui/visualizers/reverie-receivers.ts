import {clamp, grid, hash, seconds, tri, type Builder} from './cell-canvas.js';

const CHORES = ['Reticulating splines', 'Warming up the valves', 'Untangling headphone cables', 'Rewinding the tape', 'Tuning the fourth string', 'Dusting the stylus', 'Counting the stars', 'Aligning the antenna', 'Polishing the dial', 'Buffering good vibes', 'Asking the cat to move', 'Waiting for the bridge', 'Finding the lost chord', 'Charging the flux capacitor'];

// The installer that never finishes: a list of important-sounding jobs, each with its own bar, some of them going backwards.
const progressBars: Builder = (pulse, width, height, theme) => {
  const g = grid(width, height, theme);
  const t = seconds(pulse);
  const label = Math.min(30, Math.floor(g.w * 0.42)), bar = Math.max(4, g.w - label - 8);
  const first = Math.floor(t / 2.6);
  for (let row = 0; row < g.h; row++) {
    const job = first + row - (g.h - 1), started = t - job * 2.6;
    if (job < 0 || started < 0) continue;
    const pace = 0.06 + 0.2 * hash(job, 1);
    // Most jobs finish. Some stall at ninety-nine. One in a while changes its mind.
    let done = clamp(started * pace);
    if (hash(job, 2) > 0.8) done = Math.min(done, 0.99);
    if (hash(job, 3) > 0.86) done = clamp(0.5 + 0.4 * Math.sin(started * 0.5));
    const name = CHORES[job % CHORES.length]!;
    const finished = done >= 1;
    g.write(0, row, (name + (finished ? '' : '.'.repeat(1 + Math.floor(t * 2) % 3))).slice(0, label).padEnd(label), finished ? g.paint.ink(0.4) : g.paint.ink(0.85));
    const cells = done * bar, whole = Math.floor(cells);
    g.write(label + 1, row, '█'.repeat(whole), finished ? g.paint.ink(0.35) : g.paint.fan(tri(job * 0.17) * 2 - 1));
    if (whole < bar) g.set(label + 1 + whole, row, ' ▏▎▍▌▋▊▉'[Math.floor((cells - whole) * 8)]!, g.paint.fan(tri(job * 0.17) * 2 - 1));
    for (let x = whole + 1; x < bar; x++) g.set(label + 1 + x, row, '░', g.paint.ink(0.14));
    g.write(label + bar + 2, row, finished ? ' ok ' : `${String(Math.floor(done * 100)).padStart(3)}%`, finished ? g.paint.accent : g.paint.ink(0.7));
  }
  return g.finish();
};

export const reverieReceiverBuilders = {
  'progress-bars': progressBars,
};
