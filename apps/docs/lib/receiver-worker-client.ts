import type { ReceiverStyle, ThemeName } from './receiver-meta';
import type { WorkerRenderRequest, WorkerRenderResponse } from './receiver-worker';

type PendingJob = {
  canvas: HTMLCanvasElement;
  style: ReceiverStyle;
  pulse: number;
  theme: ThemeName;
};

// Cache display widths via a shared ResizeObserver to avoid per-frame layout reads.
const displayWidths = new WeakMap<HTMLCanvasElement, number>();
let widthObserver: ResizeObserver | undefined;
function getDisplayWidth(canvas: HTMLCanvasElement): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cssWidth = displayWidths.get(canvas);
  if (cssWidth === undefined) {
    if (typeof ResizeObserver !== 'undefined') {
      widthObserver ??= new ResizeObserver((entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLCanvasElement;
          const next = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
          if (next > 0) displayWidths.set(target, next);
        }
      });
      widthObserver.observe(canvas);
    }
    cssWidth = canvas.getBoundingClientRect().width;
    if (cssWidth > 0) displayWidths.set(canvas, cssWidth);
  }
  return Math.max(2, Math.round((cssWidth || 600) * dpr));
}

let worker: Worker | null = null;
let workerFailed = false;
let fallbackDraw: ((canvas: HTMLCanvasElement, style: ReceiverStyle, pulse: number, theme: ThemeName) => void) | undefined;
let fallbackPromise: Promise<void> | undefined;

let nextCanvasId = 1;
const canvasIds = new WeakMap<HTMLCanvasElement, number>();
const activeCanvases = new Map<number, HTMLCanvasElement>();
const inFlight = new Set<number>();
const pending = new Map<number, PendingJob>();

function getCanvasId(canvas: HTMLCanvasElement): number {
  let id = canvasIds.get(canvas);
  if (id === undefined) {
    id = nextCanvasId++;
    canvasIds.set(canvas, id);
  }
  activeCanvases.set(id, canvas);
  return id;
}

function canUseWorker(): boolean {
  return (
    !workerFailed &&
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function'
  );
}

function flushFallback(job: PendingJob) {
  if (fallbackDraw) {
    fallbackDraw(job.canvas, job.style, job.pulse, job.theme);
    return;
  }
  const id = getCanvasId(job.canvas);
  pending.set(id, job);
  if (!fallbackPromise) {
    fallbackPromise = import('./receiver-canvas').then((mod) => {
      fallbackDraw = mod.drawReceiver;
      const queued = Array.from(pending.values());
      pending.clear();
      for (const item of queued) {
        if (item.canvas.isConnected) fallbackDraw(item.canvas, item.style, item.pulse, item.theme);
      }
    });
  }
}

function dispatchToWorker(id: number, job: PendingJob) {
  if (!worker) {
    flushFallback(job);
    return;
  }
  if (!job.canvas.isConnected) {
    activeCanvases.delete(id);
    return;
  }
  const displayWidth = getDisplayWidth(job.canvas);
  const displayHeight = Math.round(displayWidth / 2);
  inFlight.add(id);
  const req: WorkerRenderRequest = {
    id,
    style: job.style,
    pulse: job.pulse,
    theme: job.theme,
    nowMs: Date.now(),
    displayWidth,
    displayHeight,
  };
  worker.postMessage(req);
}

function ensureWorker(): Worker | null {
  if (!canUseWorker()) return null;
  if (worker) return worker;
  try {
    const instance = new Worker(new URL('./receiver-worker.ts', import.meta.url), { type: 'module' });
    instance.addEventListener('message', (event: MessageEvent<WorkerRenderResponse>) => {
      const { id, pulse, theme, displayWidth, displayHeight, bitmap } = event.data;
      inFlight.delete(id);
      const canvas = activeCanvases.get(id);
      if (canvas?.isConnected) {
        if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
          canvas.width = displayWidth;
          canvas.height = displayHeight;
        }
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          canvas.dataset.frame = String(pulse);
          canvas.dataset.theme = theme;
        }
      } else {
        activeCanvases.delete(id);
      }
      bitmap.close();

      const next = pending.get(id);
      if (next) {
        pending.delete(id);
        dispatchToWorker(id, next);
      }
    });
    instance.addEventListener('error', () => {
      workerFailed = true;
      worker = null;
      inFlight.clear();
      const queued = Array.from(pending.values());
      pending.clear();
      for (const item of queued) flushFallback(item);
      instance.terminate();
    });
    worker = instance;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function renderReceiverAsync(
  canvas: HTMLCanvasElement,
  style: ReceiverStyle,
  pulse: number,
  theme: ThemeName,
) {
  const activeWorker = ensureWorker();
  const job: PendingJob = { canvas, style, pulse, theme };
  if (!activeWorker) {
    flushFallback(job);
    return;
  }
  const id = getCanvasId(canvas);
  if (inFlight.has(id)) {
    // Coalesce backpressure: keep only the latest requested frame per tile.
    pending.set(id, job);
    return;
  }
  dispatchToWorker(id, job);
}

export function releaseReceiverCanvas(canvas: HTMLCanvasElement) {
  const id = canvasIds.get(canvas);
  if (id === undefined) return;
  pending.delete(id);
  activeCanvases.delete(id);
}
