// Ink reports layout and composition time per root. Attach a sampler only for
// the lifetime of an active receiver. Other screens never inherit its slowdown.
const samplers = new WeakMap<object, (ms: number) => void>();

export function recordRenderTime(stdout: object, ms: number): void {
  samplers.get(stdout)?.(ms);
}

export function trackReceiverCadence(stdout: object, intervalMs: number) {
  let stride = 1;
  let costly = 0;
  let cheap = 0;
  const sample = (ms: number): void => {
    // Leave room for scene construction, input and writes. Use separate
    // thresholds so a load near the boundary cannot alternate on each frame.
    costly = ms >= stride * intervalMs * 0.7 ? costly + 1 : 0;
    cheap = ms <= (stride - 1) * intervalMs * 0.5 ? cheap + 1 : 0;
    if (costly >= 3 && stride < 3) {
      stride++;
    } else if (cheap >= 8 && stride > 1) {
      stride--;
    } else return;
    costly = cheap = 0;
  };
  samplers.set(stdout, sample);
  return {
    stride: () => stride,
    stop: () => { samplers.delete(stdout); }
  };
}
