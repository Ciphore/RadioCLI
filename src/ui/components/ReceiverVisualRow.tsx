import React from 'react';
import {Transform} from 'ink';
import ansiStyles from 'ansi-styles';
import {Chalk} from 'chalk';
import {toAsciiSafe} from '../ascii.js';
import {useDisplay} from '../display-context.js';
import {displayWidth, sliceDisplay} from '../format.js';
import type {buildVisualizer} from '../visualizers/receiver-visualizers.js';

type VisualRow = ReturnType<typeof buildVisualizer>[number];
const colors = [0, 1, 2, 3].map(level => new Chalk({level: level as 0 | 1 | 2 | 3}));
// Printable ASCII, box drawing, block elements and braille each occupy one cell.
// Keep all other text on the grapheme-aware path, including variation selectors.
const singleCells = /^[ -~\u2500-\u259f\u2800-\u28ff]+$/u;
const hex = /^#[\da-f]{6}$/i;

function rgb(hexColor: string): string {
  const value = Number.parseInt(hexColor.slice(1), 16);
  return `${value >> 16};${value >> 8 & 255};${value & 255}`;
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
  const chalk = colors[colorLevel]!;
  const segments = row.segments ?? [{text: row.text, color: row.color}];
  const placeholder = ' '.repeat(Math.max(0, width));

  return <Transform transform={visiblePlaceholder => {
    // Ink clips before invoking Transform. Respect the remaining width so a
    // narrow terminal cannot receive a full row after clipping the placeholder.
    let remaining = displayWidth(visiblePlaceholder);
    let output = '';
    // Ink tokenizes this string before compositing the row. Coalesce color
    // changes locally without retaining a palette across animation frames.
    let foreground = '';
    let fill = '';
    let bold = false;
    for (const segment of segments) {
      if (remaining <= 0) break;
      const source = ascii ? toAsciiSafe(segment.text) : segment.text;
      const simple = singleCells.test(source);
      const text = simple ? source.slice(0, remaining) : sliceDisplay(source, 0, remaining);
      remaining -= simple ? text.length : displayWidth(text);
      const background = segment.backgroundColor ?? backgroundColor;
      if (colorLevel >= 2 && backgroundColor && simple && background && hex.test(background) && hex.test(segment.color)) {
        // Ink preserves style order. Reopen inner styles when an outer one
        // changes to match Chalk's bold → background → foreground nesting.
        // Compare the colors the terminal sees. Nearby RGB values often
        // collapse into the same 256-color slot in gradients and rain.
        const fg = colorLevel === 2 ? String(ansiStyles.hexToAnsi256(segment.color)) : segment.color;
        const bg = colorLevel === 2 ? String(ansiStyles.hexToAnsi256(background)) : background;
        const boldChanged = bold !== Boolean(segment.bold);
        const fillChanged = fill !== bg || boldChanged;
        const codes = [];
        if (boldChanged) codes.push(segment.bold ? '1' : '22');
        if (fillChanged) codes.push(colorLevel === 2 ? '48;5;' + bg : '48;2;' + rgb(bg));
        if (foreground !== fg || fillChanged) codes.push(colorLevel === 2 ? '38;5;' + fg : '38;2;' + rgb(fg));
        if (codes.length) output += '\u001B[' + codes.join(';') + 'm';
        foreground = fg;
        fill = bg;
        bold = Boolean(segment.bold);
        output += text;
      } else {
        if (foreground) {
          output += '\u001B[22;39;49m';
          foreground = fill = '';
          bold = false;
        }
        let styled = chalk.hex(segment.color)(text);
        if (background) styled = chalk.bgHex(background)(styled);
        if (segment.bold) styled = chalk.bold(styled);
        output += styled;
      }
      if (text !== source) break;
    }
    return foreground ? output + '\u001B[22;39;49m' : output;
  }}>{placeholder}</Transform>;
}
