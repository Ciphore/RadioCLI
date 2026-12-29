import type {WriteStream} from 'node:tty';
import {stripVTControlCharacters} from 'node:util';
import {rightToLeftPattern, strongDirectionPattern} from './bidi-ranges.js';
import {displayWidth} from './format.js';

// Ink writes complete VT sequences. Keep OSC payloads (titles, hyperlinks) out
// of text analysis, and treat cursor controls as boundaries between text runs.
const controls = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\)|[78@-_])|[\u0000-\u001F\u007F]/gu;
const sgr = /^\u001B\[[\d;:]*m$/u;
const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
// One row as Ink's incremental renderer rewrites it: column 1, styled text, erase to end of line.
const rewrittenRow = /\u001B\[1G((?:[^\n\u001B]|\u001B\[[\d;:]*m)*)\u001B\[K/gu;

const SPLICE_START = '\uE000';
const SPLICE_END = '\uE001';
const SPLICE_KEY_LEN = 12;
const SPLICE_MIN_WIDTH = SPLICE_KEY_LEN + 2;
const MAX_SPLICE_ENTRIES = 512;

type SplicedRow = {width: number; ansi: string};
type SpliceChannel = {current: Map<string, SplicedRow>; previous: Map<string, SplicedRow>};
const spliceChannels = new WeakMap<object, SpliceChannel>();

export function hasVisualRowSplice(stdout: object): boolean {
  return spliceChannels.has(stdout);
}

function hashRowKey(width: number, ansi: string): string {
  let h1 = (0x811c9dc5 ^ width) >>> 0;
  let h2 = (0x9e3779b1 ^ (ansi.length * 0x85ebca6b)) >>> 0;
  for (let i = 0; i < ansi.length; i++) {
    const c = ansi.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x27d4eb2d) >>> 0;
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b) >>> 0;
  h2 = Math.imul(h2 ^ (h2 >>> 15), 0xc2b2ae35) >>> 0;
  return h1.toString(36).padStart(6, '0').slice(-6) + h2.toString(36).padStart(6, '0').slice(-6);
}

/**
 * Register a pre-encoded ANSI visualizer row for inline splicing on `stdout`,
 * returning a fixed-width unstyled sentinel for Ink's cell compositor.
 * Unchanged rows hash to the exact same sentinel so Ink's incremental diff
 * skips them; changed rows bypass Ink's ANSI tokenizer/re-serializer cleanly.
 */
export function registerVisualRow(stdout: object, width: number, ansi: string): string | null {
  const channel = spliceChannels.get(stdout);
  if (!channel || width < SPLICE_MIN_WIDTH) return null;
  const key = hashRowKey(width, ansi);
  const existing = channel.current.get(key);
  if (existing) {
    if (existing.width !== width || existing.ansi !== ansi) return null;
  } else {
    if (channel.current.size >= MAX_SPLICE_ENTRIES) {
      const oldest = channel.current.keys().next().value;
      if (oldest !== undefined) channel.current.delete(oldest);
    }
    channel.current.set(key, {width, ansi});
  }
  return SPLICE_START + key + 'a'.repeat(width - SPLICE_MIN_WIDTH) + SPLICE_END;
}

/** Fast visible width for lines containing only single-column chars and SGR codes. Returns -1 to fall back. */
function fastSgrLineWidth(line: string): number {
  let width = 0;
  for (let i = 0; i < line.length; i++) {
    const code = line.charCodeAt(i);
    if (code === 0x1b) {
      if (line.charCodeAt(i + 1) !== 0x5b) return -1;
      i += 2;
      while (i < line.length) {
        const ch = line.charCodeAt(i);
        if (ch === 0x6d) break; // 'm'
        if ((ch >= 0x30 && ch <= 0x39) || ch === 0x3b || ch === 0x3a) {
          i++;
          continue;
        }
        return -1;
      }
      if (i >= line.length) return -1;
      continue;
    }
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0x2500 && code <= 0x259f) ||
      (code >= 0x2800 && code <= 0x28ff) ||
      code === 0xe000 ||
      code === 0xe001
    ) {
      width++;
      continue;
    }
    return -1;
  }
  return width;
}

/**
 * A row that fills the terminal leaves the cursor parked on its last column,
 * and the erase Ink sends next would blank that cell to the terminal's own
 * background: the right-hand margin loses the app colour on every repaint.
 * Such a row has nothing after it to erase, so drop the erase and keep it for
 * shorter rows.
 */
function keepLastColumn(frame: string, columns: number | undefined): string {
  if (!columns || !frame.includes('\u001B[K')) return frame;
  return frame.replace(rewrittenRow, (row, line: string) => {
    const fast = fastSgrLineWidth(line);
    const width = fast >= 0 ? fast : displayWidth(stripVTControlCharacters(line));
    return width >= columns ? `\u001B[1G${line}` : row;
  });
}

/**
 * Yoga's boxes become a single terminal row, not independently positioned
 * fields. Guard fixed fields and borders against terminal-side shaping in
 * mixed RTL rows by explicitly positioning the columns around each RTL run.
 * Apple Terminal's xterm profile also gets Unicode isolates to contain stored
 * row reordering independently of cursor reports. Keep those opt-in: older
 * Linux/BSD consoles may print unsupported format marks.
 * Ordinary LTR output stays byte-for-byte unchanged.
 *
 * Apply only to Ink's interactive stdout, after its cell layout/tokenization:
 * inserting zero-width bidi marks into Text would itself consume Ink cells.
 */
export function rtlSafeOutput(stdout: WriteStream, env: NodeJS.ProcessEnv = process.env): WriteStream {
  const isolate = env.TERM_PROGRAM === 'Apple_Terminal' && /^xterm(?:-|$)/i.test(env.TERM ?? '');
  const channel: SpliceChannel = {current: new Map(), previous: new Map()};
  let column: number | undefined = 0;
  let savedColumn: number | undefined;

  const position = (control: string): void => {
    if (control === '\n' || control === '\r') column = 0;
    else if (control === '\b' && column !== undefined) column = Math.max(0, column - 1);
    else if (control === '\t' && column !== undefined) column = (Math.floor(column / 8) + 1) * 8;
    else if (control === '\u001B7' || control === '\u001B[s') savedColumn = column;
    else if (control === '\u001B8' || control === '\u001B[u') column = savedColumn;
    else {
      const csi = /^\u001B\[([\d;]*)([G`CDaHEFf])$/u.exec(control);
      if (!csi) return;
      const parameters = csi[1]!.split(';').map(value => Number(value) || 1);
      const command = csi[2];
      if (command === 'G' || command === '`') column = parameters[0]! - 1;
      else if (command === 'H' || command === 'f') column = (parameters[1] ?? 1) - 1;
      else if (command === 'E' || command === 'F') column = 0;
      else if (column !== undefined) column = Math.max(0, column + (command === 'D' ? -1 : 1) * parameters[0]!);
    }
  };

  const advanceLtrSpan = (span: string): void => {
    if (column === undefined || !span) return;
    const fast = fastSgrLineWidth(span);
    column += fast >= 0 ? fast : displayWidth(stripVTControlCharacters(span));
  };

  const trackLtr = (value: string): void => {
    const hasSaveRestore = value.includes('\u001B7') || value.includes('\u001B8') || value.includes('\u001B[s') || value.includes('\u001B[u');
    let segment = value;
    if (!hasSaveRestore) {
      const lastBreak = Math.max(value.lastIndexOf('\n'), value.lastIndexOf('\r'));
      if (lastBreak >= 0) {
        column = 0;
        if (lastBreak === value.length - 1) return;
        segment = value.slice(lastBreak + 1);
      }
    }
    const fast = fastSgrLineWidth(segment);
    if (fast >= 0) {
      if (column !== undefined) column += fast;
      return;
    }
    let from = 0;
    for (const match of segment.matchAll(controls)) {
      if (sgr.test(match[0])) continue;
      if (match[0] !== '\n' && match[0] !== '\r') advanceLtrSpan(segment.slice(from, match.index));
      position(match[0]);
      from = match.index + match[0].length;
    }
    advanceLtrSpan(segment.slice(from));
  };

  const text = (span: string, endsRow = false): string => {
    const plain = stripVTControlCharacters(span);
    const hasRtl = rightToLeftPattern.test(plain);
    // Animation frames contain many art-only rows. Their next newline resets
    // the column, so do not remeasure thousands of unchanged visualizer cells.
    if (!hasRtl && endsRow) return span;
    const startColumn = column;
    if (column !== undefined) column += displayWidth(plain);
    if (startColumn === undefined || !hasRtl) return span;

    type Edge = {index: number; column: number};
    const runs: Array<{first: Edge; last: Edge}> = [];
    let first: Edge | undefined;
    let last: Edge | undefined;
    let offset = startColumn;
    const finish = (): void => {
      if (first && last) runs.push({first, last});
      first = undefined; last = undefined;
    };
    // Segment the complete visible text: SGR can occur inside a combining or
    // emoji cluster. Map its UTF-16 edges back to the original styled span.
    const indices: number[] = [];
    let from = 0;
    for (const match of span.matchAll(controls)) {
      for (let index = from; index < match.index; index++) indices.push(index);
      from = match.index + match[0].length;
    }
    for (let index = from; index < span.length; index++) indices.push(index);
    // Neutral characters between RTL words belong to the same run, preserving
    // Arabic word order without absorbing trailing padding or fixed fields.
    for (const part of segmenter.segment(plain)) {
      const width = displayWidth(part.segment);
      const strong = strongDirectionPattern.exec(part.segment)?.[0];
      if (strong && rightToLeftPattern.test(strong)) {
        first ??= {index: indices[part.index]!, column: offset};
        last = {index: indices[part.index + part.segment.length - 1]! + 1, column: offset + width};
      } else if (strong) finish();
      offset += width;
    }
    finish();
    const at = (value: number): string => `\u001B[${value + 1}G`;
    let result = '';
    from = 0;
    for (const run of runs) {
      result += span.slice(from, run.first.index) + at(run.first.column)
        + (isolate ? '\u2067' : '') + span.slice(run.first.index, run.last.index)
        + (isolate ? '\u2069' : '') + at(run.last.column);
      from = run.last.index;
    }
    return result + span.slice(from);
  };

  const transform = (value: string): string => {
    if (!rightToLeftPattern.test(value)) {
      trackLtr(value);
      return value;
    }
    let result = '';
    let from = 0;
    for (const match of value.matchAll(controls)) {
      if (sgr.test(match[0])) continue;
      result += text(value.slice(from, match.index), match[0] === '\n' || match[0] === '\r') + match[0];
      position(match[0]);
      from = match.index + match[0].length;
    }
    return result + text(value.slice(from));
  };

  const spliceRows = (value: string): string => {
    if (channel.current.size === 0 && channel.previous.size === 0) return value;
    let first = value.indexOf(SPLICE_START);
    if (first === -1) {
      if (channel.current.size > 0) {
        channel.previous = channel.current;
        channel.current = new Map();
      }
      return value;
    }
    let out = '';
    let cursor = 0;
    while (first !== -1) {
      const end = value.indexOf(SPLICE_END, first + SPLICE_KEY_LEN + 1);
      if (end === -1) break;
      const key = value.slice(first + 1, first + 1 + SPLICE_KEY_LEN);
      const entry = channel.current.get(key) ?? channel.previous.get(key);
      let intact = Boolean(entry && end - first + 1 === entry.width);
      if (intact) {
        for (let i = first + 1 + SPLICE_KEY_LEN; i < end; i++) {
          if (value.charCodeAt(i) !== 0x61) { // 'a'
            intact = false;
            break;
          }
        }
      }
      if (intact && entry) {
        out += value.slice(cursor, first) + entry.ansi;
        cursor = end + 1;
        first = value.indexOf(SPLICE_START, cursor);
      } else {
        first = value.indexOf(SPLICE_START, first + 1);
      }
    }
    if (channel.current.size > 0) {
      channel.previous = channel.current;
      channel.current = new Map();
    }
    return cursor === 0 ? value : out + value.slice(cursor);
  };

  const write: WriteStream['write'] = (chunk: unknown, ...args: unknown[]): boolean => {
    // Ink frames are strings. Preserve other writes and their encoding/callback
    // contract; resume anchoring only after a known cursor position or newline.
    if (typeof chunk !== 'string') {
      column = undefined;
      return Reflect.apply(stdout.write, stdout, [chunk, ...args]) as boolean;
    }
    const processed = spliceRows(transform(keepLastColumn(chunk, stdout.columns)));
    return Reflect.apply(stdout.write, stdout, [processed, ...args]) as boolean;
  };
  const proxy = new Proxy(stdout, {
    get(target, key) {
      if (key === 'write') return write;
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
  spliceChannels.set(proxy, channel);
  return proxy;
}
