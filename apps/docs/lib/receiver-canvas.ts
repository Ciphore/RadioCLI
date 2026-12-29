import type { ReceiverStyle, ThemeName } from './receiver-meta';
import { rasterizeReceiverFrame, surfaceHeight, surfaceWidth } from './receiver-raster';

let surface: HTMLCanvasElement | undefined;
let surfaceCtx: CanvasRenderingContext2D | undefined;
let imageData: ImageData | undefined;
let buf32: Uint32Array | undefined;

// Cache display pixel widths via a shared ResizeObserver so drawReceiver never
// triggers a forced synchronous layout read (getBoundingClientRect) per frame.
const displayWidths = new WeakMap<HTMLCanvasElement, number>();
let widthObserver: ResizeObserver | undefined;
export function getReceiverDisplayWidth(canvas: HTMLCanvasElement): number {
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

export function drawReceiver(canvas: HTMLCanvasElement, style: ReceiverStyle, pulse: number, theme: ThemeName) {
  if (!surface) {
    surface = document.createElement('canvas');
    surface.width = surfaceWidth;
    surface.height = surfaceHeight;
    surfaceCtx = surface.getContext('2d', { alpha: false })!;
    surfaceCtx.textBaseline = 'alphabetic';
    imageData = surfaceCtx.createImageData(surfaceWidth, surfaceHeight);
    buf32 = new Uint32Array(imageData.data.buffer);
  }

  rasterizeReceiverFrame(surfaceCtx!, imageData!, buf32!, style, pulse, theme, Date.now());

  // Downsample explicitly into a display-sized canvas so thin contours retain coverage.
  const displayWidth = getReceiverDisplayWidth(canvas);
  if (canvas.width !== displayWidth) {
    canvas.width = displayWidth;
    canvas.height = Math.round(displayWidth / 2);
  }
  const display = canvas.getContext('2d', { alpha: false })!;
  display.imageSmoothingEnabled = true;
  display.imageSmoothingQuality = 'high';
  display.drawImage(surface, 0, 0, canvas.width, canvas.height);
  canvas.dataset.frame = String(pulse);
  canvas.dataset.theme = theme;
}
