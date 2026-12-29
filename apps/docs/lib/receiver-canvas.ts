import { buildVisualizer, type ReceiverStyle, type ThemeName } from './receiver-engine';
import type { PlaybackState } from '../../../src/types';

// Draw a full-size terminal before scaling to the preview. No outer padding.
export const columns = 120;
export const rows = 30;
const cellWidth = 10;
const cellHeight = 20;
const surfaceWidth = columns * cellWidth;
const surfaceHeight = rows * cellHeight;
const playback = { state: 'playing', ready: true } as PlaybackState;

let surface: HTMLCanvasElement | undefined;
let surfaceCtx: CanvasRenderingContext2D | undefined;
let imageData: ImageData | undefined;
let buf32: Uint32Array | undefined;

// Endianness-aware RGBA -> Uint32 pixel packer.
const isLittleEndian = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;
function packRgb(r: number, g: number, b: number): number {
  return isLittleEndian
    ? ((0xff << 24) | (b << 16) | (g << 8) | r) >>> 0
    : ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
}

const bgPixel = packRgb(0x07, 0x0a, 0x0f);
const colorCache = new Map<string, number>();

function parseHexColor(hex: string): number {
  let cached = colorCache.get(hex);
  if (cached !== undefined) return cached;
  if (hex.length === 7 && hex.charCodeAt(0) === 35) {
    const value = Number.parseInt(hex.slice(1), 16);
    cached = packRgb((value >> 16) & 255, (value >> 8) & 255, value & 255);
  } else if (hex.length === 4 && hex.charCodeAt(0) === 35) {
    const r = Number.parseInt(hex[1]!, 16) * 17;
    const g = Number.parseInt(hex[2]!, 16) * 17;
    const b = Number.parseInt(hex[3]!, 16) * 17;
    cached = packRgb(r, g, b);
  } else {
    cached = packRgb(0xc9, 0xd1, 0xd9);
  }
  colorCache.set(hex, cached);
  return cached;
}

function blendPixel(dst: number, fgR: number, fgG: number, fgB: number, alpha255: number): number {
  if (alpha255 >= 255) return packRgb(fgR, fgG, fgB);
  const inv = 255 - alpha255;
  const dstR = isLittleEndian ? dst & 255 : (dst >>> 24) & 255;
  const dstG = isLittleEndian ? (dst >>> 8) & 255 : (dst >>> 16) & 255;
  const dstB = isLittleEndian ? (dst >>> 16) & 255 : (dst >>> 8) & 255;
  const r = (fgR * alpha255 + dstR * inv + 127) / 255 | 0;
  const g = (fgG * alpha255 + dstG * inv + 127) / 255 | 0;
  const b = (fgB * alpha255 + dstB * inv + 127) / 255 | 0;
  return packRgb(r, g, b);
}

// Precompute anti-aliased alpha coverage for each of the 8 braille dots (4x4 supersampled
// circles of radius 1.6 px centered at (2.5 + dx*5, 2.5 + dy*5)) inside a 10x20 cell.
type DotSprite = { x0: number; y0: number; w: number; h: number; alphas: Uint8Array };
const brailleBitOrder = [1, 8, 2, 16, 4, 32, 64, 128] as const;
const brailleDotSprites: DotSprite[] = brailleBitOrder.map((_, index) => {
  const dy = index >> 1;
  const dx = index & 1;
  const cx = 2.5 + dx * 5;
  const cy = 2.5 + dy * 5;
  const r = 1.6;
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r - 0.5));
  const y0 = Math.max(0, Math.floor(cy - r - 0.5));
  const x1 = Math.min(cellWidth, Math.ceil(cx + r + 0.5));
  const y1 = Math.min(cellHeight, Math.ceil(cy + r + 0.5));
  const w = x1 - x0;
  const h = y1 - y0;
  const alphas = new Uint8Array(w * h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        const yy = y0 + py + (sy + 0.5) * 0.25 - cy;
        for (let sx = 0; sx < 4; sx++) {
          const xx = x0 + px + (sx + 0.5) * 0.25 - cx;
          if (xx * xx + yy * yy <= r2) hits++;
        }
      }
      alphas[py * w + px] = Math.round((hits / 16) * 255);
    }
  }
  return { x0, y0, w, h, alphas };
});

// Precompute 10x20 anti-aliased alpha coverage for sumi-ocean '●' disc.
const discAlphas = (() => {
  const alphas = new Uint8Array(cellWidth * cellHeight);
  const cx = cellWidth * 0.5;
  const cy = cellHeight * 0.5;
  const r2 = cx * cx;
  for (let py = 0; py < cellHeight; py++) {
    for (let px = 0; px < cellWidth; px++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        const yy = py + (sy + 0.5) * 0.25 - cy;
        for (let sx = 0; sx < 4; sx++) {
          const xx = px + (sx + 0.5) * 0.25 - cx;
          if (xx * xx + yy * yy <= r2) hits++;
        }
      }
      alphas[py * cellWidth + px] = Math.round((hits / 16) * 255);
    }
  }
  return alphas;
})();

const quadrants: Record<string, number> = {
  '▘': 1, '▝': 2, '▖': 4, '▗': 8, '▌': 5, '▐': 10, '▀': 3, '▄': 12,
  '▚': 9, '▞': 6, '▛': 7, '▜': 11, '▙': 13, '▟': 14, '█': 15,
};

const triangleMask = (kind: string): Uint8Array => {
  const alphas = new Uint8Array(cellWidth * cellHeight);
  for (let py = 0; py < cellHeight; py++) {
    for (let px = 0; px < cellWidth; px++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        const v = (py + (sy + 0.5) * 0.25) / cellHeight;
        for (let sx = 0; sx < 4; sx++) {
          const u = (px + (sx + 0.5) * 0.25) / cellWidth;
          const inside =
            kind === '◢' ? u + v >= 1 :
            kind === '◣' ? u <= v :
            kind === '◤' ? u + v <= 1 :
            u >= v; // ◥
          if (inside) hits++;
        }
      }
      alphas[py * cellWidth + px] = Math.round((hits / 16) * 255);
    }
  }
  return alphas;
};
const triangleSprites: Record<string, Uint8Array> = {
  '◢': triangleMask('◢'),
  '◣': triangleMask('◣'),
  '◤': triangleMask('◤'),
  '◥': triangleMask('◥'),
};

function fillRect32(pixels: Uint32Array, x: number, y: number, w: number, h: number, color: number) {
  const x0 = x < 0 ? 0 : x;
  const y0 = y < 0 ? 0 : y;
  const x1 = x + w > surfaceWidth ? surfaceWidth : x + w;
  const y1 = y + h > surfaceHeight ? surfaceHeight : y + h;
  for (let py = y0; py < y1; py++) {
    const rowStart = py * surfaceWidth;
    pixels.fill(color, rowStart + x0, rowStart + x1);
  }
}

function blitMask32(
  pixels: Uint32Array,
  left: number,
  top: number,
  w: number,
  h: number,
  alphas: Uint8Array,
  fgPixel: number,
  fgR: number,
  fgG: number,
  fgB: number,
) {
  for (let py = 0; py < h; py++) {
    const rowOff = (top + py) * surfaceWidth + left;
    const maskOff = py * w;
    for (let px = 0; px < w; px++) {
      const a = alphas[maskOff + px]!;
      if (a === 0) continue;
      pixels[rowOff + px] = a === 255 ? fgPixel : blendPixel(pixels[rowOff + px]!, fgR, fgG, fgB, a);
    }
  }
}

// Cache display pixel widths via a shared ResizeObserver so drawReceiver never
// triggers a forced synchronous layout read (getBoundingClientRect) per frame.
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

type TextOp = { glyph: string; left: number; top: number; color: string; bold: boolean };
const textQueue: TextOp[] = [];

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

  const pixels = buf32!;
  const context = surfaceCtx!;
  pixels.fill(bgPixel);
  textQueue.length = 0;

  const frame = buildVisualizer(style, pulse, columns, rows, null, playback, theme, 'standard', { nowMs: Date.now() });
  const isSumiOcean = style === 'sumi-ocean';

  for (let y = 0; y < frame.length; y++) {
    const row = frame[y]!;
    const top = y * cellHeight;
    let x = 0;
    const segments = row.segments ?? [{ text: row.text, color: row.color }];
    for (let s = 0; s < segments.length; s++) {
      const segment = segments[s]!;
      const bgHex = 'backgroundColor' in segment ? segment.backgroundColor : undefined;
      const hasBg = Boolean(bgHex);
      const bg32 = hasBg ? parseHexColor(bgHex!) : 0;
      const fg32 = parseHexColor(segment.color);
      const fgR = isLittleEndian ? fg32 & 255 : (fg32 >>> 24) & 255;
      const fgG = isLittleEndian ? (fg32 >>> 8) & 255 : (fg32 >>> 16) & 255;
      const fgB = isLittleEndian ? (fg32 >>> 16) & 255 : (fg32 >>> 8) & 255;
      const bold = Boolean('bold' in segment && segment.bold);
      const text = segment.text;

      // Batch consecutive background cells in one fillRect32 when present.
      if (hasBg && text.length > 0) {
        let count = 0;
        for (const _ of text) count++;
        fillRect32(pixels, x * cellWidth, top, count * cellWidth, cellHeight, bg32);
      }

      for (const glyph of text) {
        const left = x++ * cellWidth;
        if (glyph === ' ' || x > columns) continue;
        const code = glyph.codePointAt(0)!;
        if (code >= 0x2800 && code <= 0x28ff) {
          const mask = code - 0x2800;
          if (mask === 0) continue;
          for (let i = 0; i < 8; i++) {
            if (mask & brailleBitOrder[i]!) {
              const sprite = brailleDotSprites[i]!;
              blitMask32(pixels, left + sprite.x0, top + sprite.y0, sprite.w, sprite.h, sprite.alphas, fg32, fgR, fgG, fgB);
            }
          }
        } else if (isSumiOcean && glyph === '●') {
          blitMask32(pixels, left, top, cellWidth, cellHeight, discAlphas, fg32, fgR, fgG, fgB);
        } else if (glyph in quadrants) {
          const mask = quadrants[glyph]!;
          if (mask === 15) {
            fillRect32(pixels, left, top, cellWidth, cellHeight, fg32);
          } else {
            if (mask & 1) fillRect32(pixels, left, top, 5, 10, fg32);
            if (mask & 2) fillRect32(pixels, left + 5, top, 5, 10, fg32);
            if (mask & 4) fillRect32(pixels, left, top + 10, 5, 10, fg32);
            if (mask & 8) fillRect32(pixels, left + 5, top + 10, 5, 10, fg32);
          }
        } else if (code >= 0x2581 && code <= 0x2587) {
          const fillH = Math.round(((code - 0x2580) / 8) * cellHeight);
          fillRect32(pixels, left, top + cellHeight - fillH, cellWidth, fillH, fg32);
        } else if (code >= 0x2589 && code <= 0x258f) {
          const fillW = Math.round(((0x2590 - code) / 8) * cellWidth);
          fillRect32(pixels, left, top, fillW, cellHeight, fg32);
        } else if (code >= 0x2591 && code <= 0x2593) {
          const level = code - 0x2590;
          for (let dy = 0; dy < cellHeight; dy += 2) {
            for (let dx = 0; dx < cellWidth; dx += 2) {
              if (((dx >> 1) + (dy >> 1) * 3) % 4 < level) {
                fillRect32(pixels, left + dx, top + dy, 2, 2, fg32);
              }
            }
          }
        } else if (glyph in triangleSprites) {
          blitMask32(pixels, left, top, cellWidth, cellHeight, triangleSprites[glyph]!, fg32, fgR, fgG, fgB);
        } else {
          textQueue.push({ glyph, left, top, color: segment.color, bold });
        }
      }
    }
  }

  context.putImageData(imageData!, 0, 0);

  if (textQueue.length > 0) {
    let lastFont = '';
    let lastColor = '';
    for (let i = 0; i < textQueue.length; i++) {
      const op = textQueue[i]!;
      const font = op.bold ? 'bold 17px monospace' : '17px monospace';
      if (font !== lastFont) {
        context.font = font;
        lastFont = font;
      }
      if (op.color !== lastColor) {
        context.fillStyle = op.color;
        lastColor = op.color;
      }
      context.fillText(op.glyph, op.left, op.top + 16, cellWidth);
    }
  }

  // Downsample explicitly into a display-sized canvas so thin contours retain coverage.
  const displayWidth = getDisplayWidth(canvas);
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
