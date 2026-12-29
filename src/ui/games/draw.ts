import type {Grid} from '../visualizers/cell-canvas.js';
import type {GameLook} from './types.js';

export const fill = (g: Grid, x: number, y: number, w: number, h: number, text: string, color: string, background?: string, bold?: boolean): void => {
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) g.set(x + dx, y + dy, text[dx % text.length]!, color, background, bold);
};

/** A slab of solid colour; where there is no colour to show, the same area in a character. */
export const slab = (g: Grid, look: GameLook, x: number, y: number, w: number, h: number, color: string, plain: string): void => {
  if (look.ascii || !look.colour) fill(g, x, y, w, h, plain, color);
  else fill(g, x, y, w, h, ' ', color, color);
};

export const frame = (g: Grid, look: GameLook, x: number, y: number, w: number, h: number, color: string): void => {
  const [flat, side, corners] = look.ascii ? ['-', '|', '++++'] : ['─', '│', '┌┐└┘'];
  for (let dx = 1; dx < w - 1; dx++) { g.set(x + dx, y, flat!, color); g.set(x + dx, y + h - 1, flat!, color); }
  for (let dy = 1; dy < h - 1; dy++) { g.set(x, y + dy, side!, color); g.set(x + w - 1, y + dy, side!, color); }
  g.set(x, y, corners![0]!, color); g.set(x + w - 1, y, corners![1]!, color); g.set(x, y + h - 1, corners![2]!, color); g.set(x + w - 1, y + h - 1, corners![3]!, color);
};

/** The colour at a point of a picture, both coordinates from 0 to 1, or nothing where it is clear. */
type Picture = (u: number, v: number) => string | undefined;

/** A picture from rows of characters, each character naming an ink; any other character is clear. */
export const picture = (art: readonly string[], inks: Record<string, string>): Picture => (u, v) => {
  const row = art[Math.min(art.length - 1, Math.floor(v * art.length))]!;
  // Sample each half from its own edge so a symmetrical picture stays symmetrical at any size.
  return inks[row[u < 0.5 ? Math.floor(u * row.length) : row.length - 1 - Math.floor((1 - u) * row.length)]!];
};

/**
 * Paint a picture over a block of cells with half-block characters, two square
 * pixels to a cell. Without colour (or in ASCII) the lit cells take a character instead.
 */
export const paint = (g: Grid, look: GameLook, x: number, y: number, w: number, h: number, at: Picture, plain: string, ground?: string): void => {
  const flat = look.ascii || !look.colour;
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const u = (cx + 0.5) / w;
    if (flat) { const ink = at(u, (cy + 0.5) / h); if (ink) g.set(x + cx, y + cy, plain[cx % plain.length]!, ink, undefined, true); continue; }
    const top = at(u, (cy + 0.25) / h), bottom = at(u, (cy + 0.75) / h);
    if (top && top === bottom) g.set(x + cx, y + cy, ' ', top, top);
    else if (top) g.set(x + cx, y + cy, '▀', top, bottom ?? ground);
    else if (bottom) g.set(x + cx, y + cy, '▄', bottom, ground);
  }
};

// Three columns by five rows per digit.
const DIGITS = [31599, 9362, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695];
/** A number in large figures, each digit three pixels by five; returns the width drawn in cells. */
export const figures = (g: Grid, look: GameLook, x: number, y: number, value: number, scale: number, color: string): number => {
  const text = String(Math.max(0, Math.floor(value)));
  [...text].forEach((digit, index) => paint(g, look, x + index * 4 * scale, y, 3 * scale, Math.ceil(5 * scale / 2), (u, v) => (DIGITS[Number(digit)]! >> (14 - Math.min(4, Math.floor(v * 5)) * 3 - Math.min(2, Math.floor(u * 3)))) & 1 ? color : undefined, '#'));
  return text.length * 4 * scale - scale;
};

const BALL_BITS = [[1, 8], [2, 16], [4, 32], [64, 128]] as const;

/** Draw a round ball on a two-by-four dot grid per cell so slow diagonal motion has intermediate positions. */
export function drawBall(g: Grid, look: GameLook, x: number, y: number): void {
  const ink = look.tone('#ffffff');
  if (look.ascii) {
    g.set(Math.max(0, Math.min(g.w - 1, Math.floor(x))), Math.max(0, Math.min(g.h - 1, Math.floor(y))), 'o', ink, undefined, true);
    return;
  }
  const cx = Math.round(x * 2), cy = Math.round(y * 4);
  for (let row = Math.floor((cy - 1) / 4); row <= Math.floor((cy + 2) / 4); row++) {
    for (let col = Math.floor((cx - 1) / 2); col <= Math.floor((cx + 2) / 2); col++) {
      let mask = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
        if ((col * 2 + dx - cx - 0.5) ** 2 + (row * 4 + dy - cy - 0.5) ** 2 <= 2.5) mask |= BALL_BITS[dy]![dx]!;
      }
      if (mask) g.set(col, row, String.fromCharCode(0x2800 + mask), ink, undefined, true);
    }
  }
}
