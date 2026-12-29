import type { ReceiverStyle, ThemeName } from './receiver-meta';
import { rasterizeReceiverFrame, surfaceHeight, surfaceWidth } from './receiver-raster';

export type WorkerRenderRequest = {
  id: number;
  style: ReceiverStyle;
  pulse: number;
  theme: ThemeName;
  nowMs: number;
  displayWidth: number;
  displayHeight: number;
};

export type WorkerRenderResponse = {
  id: number;
  pulse: number;
  theme: ThemeName;
  displayWidth: number;
  displayHeight: number;
  bitmap: ImageBitmap;
};

const surface = new OffscreenCanvas(surfaceWidth, surfaceHeight);
const surfaceCtx = surface.getContext('2d', { alpha: false })!;
surfaceCtx.textBaseline = 'alphabetic';
const imageData = surfaceCtx.createImageData(surfaceWidth, surfaceHeight);
const buf32 = new Uint32Array(imageData.data.buffer);

let target: OffscreenCanvas | undefined;
let targetCtx: OffscreenCanvasRenderingContext2D | undefined;

type WorkerScope = {
  postMessage(message: WorkerRenderResponse, transfer: Transferable[]): void;
};

self.addEventListener('message', (event: MessageEvent<WorkerRenderRequest>) => {
  const { id, style, pulse, theme, nowMs, displayWidth, displayHeight } = event.data;
  rasterizeReceiverFrame(surfaceCtx, imageData, buf32, style, pulse, theme, nowMs);

  if (!target || target.width !== displayWidth || target.height !== displayHeight) {
    target = new OffscreenCanvas(displayWidth, displayHeight);
    targetCtx = target.getContext('2d', { alpha: false })!;
  }
  targetCtx!.imageSmoothingEnabled = true;
  targetCtx!.imageSmoothingQuality = 'high';
  targetCtx!.drawImage(surface, 0, 0, displayWidth, displayHeight);
  const bitmap = target.transferToImageBitmap();
  const response: WorkerRenderResponse = { id, pulse, theme, displayWidth, displayHeight, bitmap };
  (self as unknown as WorkerScope).postMessage(response, [bitmap]);
});
