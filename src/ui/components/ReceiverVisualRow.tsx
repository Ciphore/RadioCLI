import React from 'react';
import {Transform, useStdout} from 'ink';
import ansiStyles from 'ansi-styles';
import {Chalk} from 'chalk';
import {toAsciiSafe} from '../ascii.js';
import {useDisplay} from '../display-context.js';
import {displayWidth, isFastSingleCellWidth, sliceDisplay} from '../format.js';
import {hasVisualRowSplice, registerVisualRowCells} from '../rtl-output.js';
import type {buildVisualizer} from '../visualizers/receiver-visualizers.js';

type VisualRow = ReturnType<typeof buildVisualizer>[number];
const colors = [0, 1, 2, 3].map(level => new Chalk({level: level as 0 | 1 | 2 | 3}));
const BOLD_BIT = 0x1000000;

const hexNibbles = new Int8Array(128).fill(-1);
for (let i = 0; i < 10; i++) hexNibbles[48 + i] = i;
for (let i = 0; i < 6; i++) {
  hexNibbles[65 + i] = 10 + i;
  hexNibbles[97 + i] = 10 + i;
}

function parseHexRgb(value: string): number {
  if (value.length !== 7 || value.charCodeAt(0) !== 35) return -1;
  const c1 = value.charCodeAt(1), c2 = value.charCodeAt(2), c3 = value.charCodeAt(3);
  const c4 = value.charCodeAt(4), c5 = value.charCodeAt(5), c6 = value.charCodeAt(6);
  if ((c1 | c2 | c3 | c4 | c5 | c6) >= 128) return -1;
  const n1 = hexNibbles[c1]!, n2 = hexNibbles[c2]!, n3 = hexNibbles[c3]!;
  const n4 = hexNibbles[c4]!, n5 = hexNibbles[c5]!, n6 = hexNibbles[c6]!;
  if ((n1 | n2 | n3 | n4 | n5 | n6) < 0) return -1;
  return (n1 << 20) | (n2 << 16) | (n3 << 12) | (n4 << 8) | (n5 << 4) | n6;
}

function isAllSpaces(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) !== 0x20) return false;
  }
  return true;
}

function colorKey(rgbValue: number, level: number): number {
  if (level === 3) return rgbValue;
  const r = (rgbValue >> 16) & 255, g = (rgbValue >> 8) & 255, b = rgbValue & 255;
  return level === 2 ? ansiStyles.rgbToAnsi256(r, g, b) : ansiStyles.rgbToAnsi(r, g, b);
}

function fgSgr(key: number, level: number): string {
  if (level === 3) return `38;2;${(key >> 16) & 255};${(key >> 8) & 255};${key & 255}`;
  return level === 2 ? `38;5;${key}` : String(key);
}

function bgSgr(key: number, level: number): string {
  if (level === 3) return `48;2;${(key >> 16) & 255};${(key >> 8) & 255};${key & 255}`;
  return level === 2 ? `48;5;${key}` : String(key + 10);
}

/** Keep animated text out of Ink 7's process-lifetime measurement/wrap caches.
 * Transform must be a direct child of a Box, never nested inside Text: nested
 * transforms are flattened before measurement. Only the fixed-width blank is
 * measured; the current frame is styled at output time and then discarded.
 */
export function ReceiverVisualRow({row, width, ascii, backgroundColor}: {
  row: VisualRow;
  width: number;
  ascii: boolean;
  backgroundColor?: string;
}): React.ReactElement {
  const {colorLevel} = useDisplay();
  const {stdout} = useStdout();
  const chalk = colors[colorLevel]!;
  const segments = row.segments ?? [{text: row.text, color: row.color}];
  const placeholder = ' '.repeat(Math.max(0, width));

  return <Transform transform={visiblePlaceholder => {
    // Ink clips before invoking Transform. Respect the remaining width so a
    // narrow terminal cannot receive a full row after clipping the placeholder.
    const initialWidth = isAllSpaces(visiblePlaceholder) ? visiblePlaceholder.length : displayWidth(visiblePlaceholder);
    const trySplice = colorLevel > 0 && initialWidth >= 14 && hasVisualRowSplice(stdout);

    if (trySplice) {
      const glyph = new Uint16Array(initialWidth);
      const fg = new Int32Array(initialWidth);
      const bg = new Int32Array(initialWidth);
      const defaultBgRgb = backgroundColor ? parseHexRgb(backgroundColor) : -1;
      const defaultBgKey = defaultBgRgb >= 0 ? colorKey(defaultBgRgb, colorLevel) : -1;
      let col = 0;
      let h1 = (0x811c9dc5 ^ initialWidth ^ (colorLevel << 24)) >>> 0;
      let h2 = (0x9e3779b1 ^ (initialWidth * 0x85ebca6b)) >>> 0;
      let canSplice = true;

      for (let s = 0; s < segments.length && col < initialWidth; s++) {
        const segment = segments[s]!;
        const source = ascii ? toAsciiSafe(segment.text) : segment.text;
        if (!source) continue;
        if (!isFastSingleCellWidth(source)) {
          canSplice = false;
          break;
        }
        const bgHex = segment.backgroundColor ?? backgroundColor;
        const fgRgb = parseHexRgb(segment.color);
        const bgRgb = bgHex === backgroundColor ? defaultBgRgb : bgHex ? parseHexRgb(bgHex) : -1;
        if (fgRgb < 0 || (bgHex && bgRgb < 0)) {
          canSplice = false;
          break;
        }
        const segBg = bgHex === backgroundColor ? defaultBgKey : bgRgb >= 0 ? colorKey(bgRgb, colorLevel) : -1;
        const segFg = colorKey(fgRgb, colorLevel) | (segment.bold ? BOLD_BIT : 0);
        const take = Math.min(source.length, initialWidth - col);
        for (let i = 0; i < take; i++) {
          const ch = source.charCodeAt(i);
          const cellFg = ch === 0x20 ? -1 : segFg;
          glyph[col] = ch;
          fg[col] = cellFg;
          bg[col] = segBg;
          const mixed = ch ^ (cellFg * 31) ^ (segBg * 131);
          h1 = Math.imul(h1 ^ mixed, 0x01000193) >>> 0;
          h2 = Math.imul(h2 ^ (mixed + col), 0x27d4eb2d) >>> 0;
          col++;
        }
      }

      if (canSplice && col === initialWidth) {
        h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b) >>> 0;
        h2 = Math.imul(h2 ^ (h2 >>> 15), 0xc2b2ae35) >>> 0;
        const key = h1.toString(36).padStart(6, '0').slice(-6) + h2.toString(36).padStart(6, '0').slice(-6);
        const token = registerVisualRowCells(stdout, key, {
          width: initialWidth,
          colorLevel: colorLevel as 1 | 2 | 3,
          glyph,
          fg,
          bg
        });
        if (token) return token;
      }
    }

    let remaining = initialWidth;
    let output = '';
    // Ink tokenizes this string before compositing the row. Coalesce color
    // changes locally without retaining a palette across animation frames.
    let foreground = -1;
    let fill = -1;
    let bold = false;
    const defaultBgRgb = backgroundColor ? parseHexRgb(backgroundColor) : -1;
    const defaultBgKey = defaultBgRgb >= 0 && colorLevel >= 2 ? colorKey(defaultBgRgb, colorLevel) : -1;
    for (const segment of segments) {
      if (remaining <= 0) break;
      const source = ascii ? toAsciiSafe(segment.text) : segment.text;
      const simple = isFastSingleCellWidth(source);
      const text = simple ? source.slice(0, remaining) : sliceDisplay(source, 0, remaining);
      remaining -= simple ? text.length : displayWidth(text);
      const background = segment.backgroundColor ?? backgroundColor;
      const fgRgb = colorLevel >= 2 && backgroundColor && simple ? parseHexRgb(segment.color) : -1;
      const bgRgb = fgRgb >= 0 && background ? (background === backgroundColor ? defaultBgRgb : parseHexRgb(background)) : -1;
      if (fgRgb >= 0 && bgRgb >= 0) {
        // Ink preserves style order. Reopen inner styles when an outer one
        // changes to match Chalk's bold → background → foreground nesting.
        // Compare the colors the terminal sees. Nearby RGB values often
        // collapse into the same 256-color slot in gradients and rain.
        const fg = colorKey(fgRgb, colorLevel);
        const bg = background === backgroundColor ? defaultBgKey : colorKey(bgRgb, colorLevel);
        const nextBold = Boolean(segment.bold);
        const boldChanged = bold !== nextBold;
        const fillChanged = fill !== bg || boldChanged;
        let sgr = '';
        if (boldChanged) sgr = nextBold ? '1' : '22';
        if (fillChanged) {
          const part = bgSgr(bg, colorLevel);
          sgr = sgr ? `${sgr};${part}` : part;
        }
        if (foreground !== fg || fillChanged) {
          const part = fgSgr(fg, colorLevel);
          sgr = sgr ? `${sgr};${part}` : part;
        }
        if (sgr) output += `\u001B[${sgr}m`;
        foreground = fg;
        fill = bg;
        bold = nextBold;
        output += text;
      } else {
        if (foreground !== -1) {
          output += '\u001B[22;39;49m';
          foreground = fill = -1;
          bold = false;
        }
        let styled = chalk.hex(segment.color)(text);
        if (background) styled = chalk.bgHex(background)(styled);
        if (segment.bold) styled = chalk.bold(styled);
        output += styled;
      }
      if (text !== source) break;
    }
    return foreground !== -1 ? output + '\u001B[22;39;49m' : output;
  }}>{placeholder}</Transform>;
}
