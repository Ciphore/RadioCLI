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
// Ink's eraseLines prefix before a full redraw: one or more clear-line/cursor-up pairs ending with \x1b[G.
const eraseLinesPrefix = /^(?:\u001B\[\?25l)?(?:\u001B\[2K(?:\u001B\[1A)?)*\u001B\[G/u;
// Ink's incremental header before row updates: optional cursor-hide, optional
// eraseLines when shrinking height, followed by optional cursorUp(N).
const incrementalHeader = /^(?:\u001B\[\?25l)?(?:\u001B\[2K(?:\u001B\[1A)?)*(?:\u001B\[G)?(?:\u001B\[(\d+)A)?/u;
// Unrecognized or screen-mutating control sequences that invalidate tracked cell history.
const unsafeScreenControl = /\u001B\[(?:[23]J|\?25h|[0-9;]*[Hf])/u;

const SPLICE_START = '\uE000';
const SPLICE_END = '\uE001';
const SPLICE_KEY_LEN = 12;
const SPLICE_MIN_WIDTH = SPLICE_KEY_LEN + 2;
const MAX_SPLICE_ENTRIES = 512;
const BOLD_BIT = 0x1000000;
const COLOR_MASK = 0xffffff;

export type VisualRowCells = {
  width: number;
  colorLevel: 1 | 2 | 3;
  glyph: Uint16Array;
  // Packed fg colorKey | BOLD_BIT, or -1 for space / default foreground.
  fg: Int32Array;
  // Packed bg colorKey, or -1 for transparent / default background.
  bg: Int32Array;
  encodedFull?: string;
};

type RowSlotState = {
  prefix: string;
  suffix: string;
  colOffset: number;
  width: number;
  colorLevel: 1 | 2 | 3;
  hadErase: boolean;
  cells: VisualRowCells;
};

type ScreenState = {
  columns: number | undefined;
  lineCount: number;
  trailingNewline: boolean;
  rows: Array<RowSlotState | undefined>;
};

type SpliceChannel = {
  current: Map<string, VisualRowCells>;
  previous: Map<string, VisualRowCells>;
  screen: ScreenState | null;
};

const spliceChannels = new WeakMap<object, SpliceChannel>();

export function hasVisualRowSplice(stdout: object): boolean {
  return spliceChannels.has(stdout);
}

function sameVisualRowCells(a: VisualRowCells, b: VisualRowCells): boolean {
  if (a.width !== b.width || a.colorLevel !== b.colorLevel) return false;
  for (let i = 0; i < a.width; i++) {
    if (a.glyph[i] !== b.glyph[i] || a.fg[i] !== b.fg[i] || a.bg[i] !== b.bg[i]) return false;
  }
  return true;
}

/**
 * Register a structured visual row for inline splicing and cell-level diffing on
 * `stdout`, returning a fixed-width unstyled sentinel for Ink's cell compositor.
 * Unchanged rows hash to the exact same sentinel so Ink's incremental diff skips
 * them; changed rows bypass Ink's ANSI tokenizer and emit minimal dirty spans.
 */
export function registerVisualRowCells(stdout: object, key: string, cells: VisualRowCells): string | null {
  const channel = spliceChannels.get(stdout);
  if (!channel || cells.width < SPLICE_MIN_WIDTH) return null;
  const existing = channel.current.get(key);
  if (existing) {
    if (!sameVisualRowCells(existing, cells)) return null;
  } else {
    if (channel.current.size >= MAX_SPLICE_ENTRIES) {
      const oldest = channel.current.keys().next().value;
      if (oldest !== undefined) channel.current.delete(oldest);
    }
    channel.current.set(key, cells);
  }
  return SPLICE_START + key + 'a'.repeat(cells.width - SPLICE_MIN_WIDTH) + SPLICE_END;
}

function fgSgr(key: number, level: 1 | 2 | 3): string {
  if (level === 3) return `38;2;${(key >> 16) & 255};${(key >> 8) & 255};${key & 255}`;
  return level === 2 ? `38;5;${key}` : String(key);
}

function bgSgr(key: number, level: 1 | 2 | 3): string {
  if (level === 3) return `48;2;${(key >> 16) & 255};${(key >> 8) & 255};${key & 255}`;
  return level === 2 ? `48;5;${key}` : String(key + 10);
}

function closeSgr(bold: boolean, fg: number, bg: number): string {
  let close = '';
  if (bold) close = '22';
  if (fg !== -1) close = close ? `${close};39` : '39';
  if (bg !== -1) close = close ? `${close};49` : '49';
  return close ? `\u001B[${close}m` : '';
}

function encodeFullRow(cells: VisualRowCells): string {
  if (cells.encodedFull !== undefined) return cells.encodedFull;
  const {width, colorLevel, glyph, fg: fgArr, bg: bgArr} = cells;
  let out = '';
  let fg = -1;
  let bg = -1;
  let bold = false;
  let runStart = 0;

  const flushRun = (end: number): void => {
    if (end <= runStart) return;
    for (let i = runStart; i < end; i++) out += String.fromCharCode(glyph[i]!);
  };

  for (let x = 0; x < width; x++) {
    const ch = glyph[x]!;
    const nextBg = bgArr[x]!;
    if (ch === 0x20) {
      if (nextBg !== bg) {
        flushRun(x);
        runStart = x;
        out += nextBg === -1 ? '\u001B[49m' : `\u001B[${bgSgr(nextBg, colorLevel)}m`;
        bg = nextBg;
      }
      continue;
    }
    const packed = fgArr[x]!;
    const nextFg = packed & COLOR_MASK;
    const nextBold = (packed & BOLD_BIT) !== 0;
    if (nextBold !== bold || nextBg !== bg || nextFg !== fg) {
      flushRun(x);
      runStart = x;
      let sgrSeq = '';
      if (nextBold !== bold) {
        sgrSeq = nextBold ? '1' : '22';
        bold = nextBold;
      }
      if (nextBg !== bg) {
        const part = nextBg === -1 ? '49' : bgSgr(nextBg, colorLevel);
        sgrSeq = sgrSeq ? `${sgrSeq};${part}` : part;
        bg = nextBg;
      }
      if (nextFg !== fg) {
        const part = fgSgr(nextFg, colorLevel);
        sgrSeq = sgrSeq ? `${sgrSeq};${part}` : part;
        fg = nextFg;
      }
      if (sgrSeq) out += `\u001B[${sgrSeq}m`;
    }
  }
  flushRun(width);
  out += closeSgr(bold, fg, bg);
  cells.encodedFull = out;
  return out;
}

function encodeDiffRow(prev: VisualRowCells, next: VisualRowCells, colOffset: number): {encoded: string; dirtyCount: number} {
  const {width, colorLevel, glyph, fg: fgArr, bg: bgArr} = next;
  const prevGlyph = prev.glyph;
  const prevFg = prev.fg;
  const prevBg = prev.bg;
  let out = '';
  let cursor = -1;
  let fg = -1;
  let bg = -1;
  let bold = false;
  let dirtyCount = 0;

  for (let x = 0; x < width; x++) {
    const ch = glyph[x]!;
    const packed = fgArr[x]!;
    const nextBg = bgArr[x]!;
    if (ch === prevGlyph[x] && packed === prevFg[x] && nextBg === prevBg[x]) continue;
    dirtyCount++;

    if (cursor !== x) {
      // Bridge small same-style gaps directly when cheaper than a CHA jump.
      let bridged = false;
      if (cursor >= 0 && x > cursor && x - cursor <= 4) {
        const targetCol = colOffset + x + 1;
        const chaBytes = targetCol >= 100 ? 6 : targetCol >= 10 ? 5 : 4;
        let gapBytes = 0;
        let sameStyle = true;
        for (let k = cursor; k < x; k++) {
          const g = glyph[k]!;
          gapBytes += g < 0x80 ? 1 : g < 0x800 ? 2 : 3;
          if (gapBytes > chaBytes || bgArr[k] !== bg) {
            sameStyle = false;
            break;
          }
          if (g !== 0x20) {
            const p = fgArr[k]!;
            if ((p & COLOR_MASK) !== fg || ((p & BOLD_BIT) !== 0) !== bold) {
              sameStyle = false;
              break;
            }
          }
        }
        if (sameStyle) {
          for (let k = cursor; k < x; k++) out += String.fromCharCode(glyph[k]!);
          cursor = x;
          bridged = true;
        }
      }
      if (!bridged) {
        out += `\u001B[${colOffset + x + 1}G`;
        cursor = x;
      }
    }

    if (ch === 0x20) {
      if (nextBg !== bg) {
        out += nextBg === -1 ? '\u001B[49m' : `\u001B[${bgSgr(nextBg, colorLevel)}m`;
        bg = nextBg;
      }
    } else {
      const nextFg = packed & COLOR_MASK;
      const nextBold = (packed & BOLD_BIT) !== 0;
      if (nextBold !== bold || nextBg !== bg || nextFg !== fg) {
        let sgrSeq = '';
        if (nextBold !== bold) {
          sgrSeq = nextBold ? '1' : '22';
          bold = nextBold;
        }
        if (nextBg !== bg) {
          const part = nextBg === -1 ? '49' : bgSgr(nextBg, colorLevel);
          sgrSeq = sgrSeq ? `${sgrSeq};${part}` : part;
          bg = nextBg;
        }
        if (nextFg !== fg) {
          const part = fgSgr(nextFg, colorLevel);
          sgrSeq = sgrSeq ? `${sgrSeq};${part}` : part;
          fg = nextFg;
        }
        if (sgrSeq) out += `\u001B[${sgrSeq}m`;
      }
    }
    out += String.fromCharCode(ch);
    cursor = x + 1;
  }

  if (dirtyCount > 0) out += closeSgr(bold, fg, bg);
  return {encoded: out, dirtyCount};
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

function findSingleSentinel(
  line: string,
  channel: SpliceChannel
): {prefix: string; suffix: string; entry: VisualRowCells} | null {
  const first = line.indexOf(SPLICE_START);
  if (first === -1) return null;
  const end = line.indexOf(SPLICE_END, first + SPLICE_KEY_LEN + 1);
  if (end === -1) return null;
  if (line.indexOf(SPLICE_START, end + 1) !== -1) return null;
  const key = line.slice(first + 1, first + 1 + SPLICE_KEY_LEN);
  const entry = channel.current.get(key) ?? channel.previous.get(key);
  if (!entry || end - first + 1 !== entry.width) return null;
  for (let i = first + 1 + SPLICE_KEY_LEN; i < end; i++) {
    if (line.charCodeAt(i) !== 0x61) return null; // 'a'
  }
  return {prefix: line.slice(0, first), suffix: line.slice(end + 1), entry};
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
  const channel: SpliceChannel = {current: new Map(), previous: new Map(), screen: null};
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

  const transform = (value: string): {text: string; hasRtl: boolean} => {
    if (!rightToLeftPattern.test(value)) {
      trackLtr(value);
      return {text: value, hasRtl: false};
    }
    let result = '';
    let from = 0;
    for (const match of value.matchAll(controls)) {
      if (sgr.test(match[0])) continue;
      result += text(value.slice(from, match.index), match[0] === '\n' || match[0] === '\r') + match[0];
      position(match[0]);
      from = match.index + match[0].length;
    }
    return {text: result + text(value.slice(from)), hasRtl: true};
  };

  const rotateChannel = (): void => {
    if (channel.current.size > 0) {
      channel.previous = channel.current;
      channel.current = new Map();
    }
  };

  const spliceAllFull = (value: string): string => {
    let first = value.indexOf(SPLICE_START);
    if (first === -1) return value;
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
        out += value.slice(cursor, first) + encodeFullRow(entry);
        cursor = end + 1;
        first = value.indexOf(SPLICE_START, cursor);
      } else {
        first = value.indexOf(SPLICE_START, first + 1);
      }
    }
    return cursor === 0 ? value : out + value.slice(cursor);
  };

  const tryIncrementalDiff = (value: string, columns: number | undefined): string | null => {
    const headerMatch = incrementalHeader.exec(value);
    if (!headerMatch) return null;
    const headerLen = headerMatch[0].length;
    const upCount = headerMatch[1] ? Number(headerMatch[1]) : 0;
    const hadErasePrefix = headerMatch[0].includes('\u001B[2K');
    let pos = headerLen;
    if (pos >= value.length) return null;
    // Must be an actual incremental frame starting with row operations.
    if (!value.startsWith('\u001B[1G', pos) && !value.startsWith('\u001B[E', pos)) return null;

    const screen = channel.screen;
    const canReuseScreen = Boolean(
      screen &&
      !hadErasePrefix &&
      screen.columns === columns &&
      upCount === screen.lineCount - 1
    );

    let out = value.slice(0, pos);
    const nextRows: Array<RowSlotState | undefined> = canReuseScreen && screen ? screen.rows.slice() : [];
    let y = 0;
    let advances = 0;
    let hasFinalLine = false;
    let sawVisual = false;

    while (pos < value.length) {
      if (value.startsWith('\u001B[E', pos)) {
        out += '\u001B[E';
        pos += 3;
        if (!canReuseScreen) nextRows[y] = undefined;
        else if (nextRows[y]) sawVisual = true;
        y++;
        advances++;
        continue;
      }
      if (!value.startsWith('\u001B[1G', pos)) return null;
      pos += 4;
      const nl = value.indexOf('\n', pos);
      const lineEnd = nl === -1 ? value.length : nl;
      const eol = nl === -1 ? '' : '\n';
      const rawLine = value.slice(pos, lineEnd);
      pos = nl === -1 ? value.length : nl + 1;
      if (nl === -1) hasFinalLine = true;
      else advances++;

      const hadErase = rawLine.endsWith('\u001B[K');
      const core = hadErase ? rawLine.slice(0, -3) : rawLine;
      const parsed = core.includes(SPLICE_START) ? findSingleSentinel(core, channel) : null;
      if (!parsed) {
        out += '\u001B[1G' + spliceAllFull(rawLine) + eol;
        nextRows[y] = undefined;
        y++;
        continue;
      }

      const {prefix, suffix, entry} = parsed;
      const colOffset = fastSgrLineWidth(prefix);
      const prev = canReuseScreen && screen ? screen.rows[y] : undefined;
      const canDiff = Boolean(
        prev &&
        colOffset >= 0 &&
        prev.prefix === prefix &&
        prev.suffix === suffix &&
        prev.colOffset === colOffset &&
        prev.width === entry.width &&
        prev.colorLevel === entry.colorLevel &&
        prev.hadErase === hadErase
      );

      if (canDiff && prev) {
        const {encoded: sparse, dirtyCount} = encodeDiffRow(prev.cells, entry, colOffset);
        if (dirtyCount === 0) {
          out += eol ? '\u001B[E' : '';
        } else if (dirtyCount * 3 <= entry.width * 2) {
          // Clearly sparser than full-row redraw; avoid building full ANSI string.
          out += sparse + eol;
        } else {
          const fullLine = '\u001B[1G' + prefix + encodeFullRow(entry) + suffix + (hadErase ? '\u001B[K' : '');
          out += Buffer.byteLength(sparse) < Buffer.byteLength(fullLine) ? sparse + eol : fullLine + eol;
        }
        nextRows[y] = {prefix, suffix, colOffset, width: entry.width, colorLevel: entry.colorLevel, hadErase, cells: entry};
        sawVisual = true;
      } else {
        out += '\u001B[1G' + prefix + encodeFullRow(entry) + suffix + (hadErase ? '\u001B[K' : '') + eol;
        if (colOffset >= 0) {
          nextRows[y] = {prefix, suffix, colOffset, width: entry.width, colorLevel: entry.colorLevel, hadErase, cells: entry};
          sawVisual = true;
        } else {
          nextRows[y] = undefined;
        }
      }
      y++;
    }

    const nextLineCount = advances + 1;
    const nextTrailingNewline = hasFinalLine ? false : (canReuseScreen && screen ? screen.trailingNewline : true);
    nextRows.length = nextLineCount;
    channel.screen = sawVisual
      ? {columns, lineCount: nextLineCount, trailingNewline: nextTrailingNewline, rows: nextRows}
      : null;
    return out;
  };

  const trackFullFrame = (value: string, columns: number | undefined): string => {
    // Strip optional leading hide-cursor and eraseLines prefix Ink sends before a full frame.
    let prefixLen = 0;
    const eraseMatch = eraseLinesPrefix.exec(value);
    if (eraseMatch) prefixLen = eraseMatch[0].length;
    else if (value.startsWith('\u001B[?25l')) prefixLen = 6;
    const body = value.slice(prefixLen);

    // Reject chunks containing cursor movement or screen erases inside the body.
    if (/\u001B\[(?:[0-9;]*[A-GJ-L]|[?][0-9]+[hl])/u.test(body)) {
      channel.screen = null;
      return spliceAllFull(value);
    }

    const lines = body.split('\n');
    const screenRows: Array<RowSlotState | undefined> = new Array(lines.length);
    let out = value.slice(0, prefixLen);
    let sawVisual = false;

    for (let y = 0; y < lines.length; y++) {
      if (y > 0) out += '\n';
      const line = lines[y]!;
      const parsed = line.includes(SPLICE_START) ? findSingleSentinel(line, channel) : null;
      if (!parsed) {
        out += spliceAllFull(line);
        continue;
      }
      const {prefix, suffix, entry} = parsed;
      const colOffset = fastSgrLineWidth(prefix);
      out += prefix + encodeFullRow(entry) + suffix;
      if (colOffset >= 0) {
        const lineWidth = colOffset + entry.width + Math.max(0, fastSgrLineWidth(suffix));
        const hadErase = columns !== undefined && lineWidth < columns;
        screenRows[y] = {prefix, suffix, colOffset, width: entry.width, colorLevel: entry.colorLevel, hadErase, cells: entry};
        sawVisual = true;
      }
    }

    channel.screen = sawVisual
      ? {columns, lineCount: lines.length, trailingNewline: body.endsWith('\n'), rows: screenRows}
      : null;
    return out;
  };

  const processFrame = (value: string, hasRtl: boolean, columns: number | undefined): string => {
    // Empty writes, synchronized-output wrappers (BSU/ESU), and cursor-hide
    // sequences do not alter screen cells or consume registered frame rows.
    if (
      value === '' ||
      value === '\u001B[?2026h' ||
      value === '\u001B[?2026l' ||
      value === '\u001B[?25l'
    ) return value;
    if (hasRtl || unsafeScreenControl.test(value)) {
      channel.screen = null;
      const result = spliceAllFull(value);
      rotateChannel();
      return result;
    }
    if (channel.current.size === 0 && channel.previous.size === 0 && channel.screen === null) {
      return value;
    }
    const diffed = tryIncrementalDiff(value, columns);
    if (diffed !== null) {
      rotateChannel();
      return diffed;
    }
    const full = trackFullFrame(value, columns);
    rotateChannel();
    return full;
  };

  const write: WriteStream['write'] = (chunk: unknown, ...args: unknown[]): boolean => {
    // Ink frames are strings. Preserve other writes and their encoding/callback
    // contract; resume anchoring only after a known cursor position or newline.
    if (typeof chunk !== 'string') {
      column = undefined;
      channel.screen = null;
      return Reflect.apply(stdout.write, stdout, [chunk, ...args]) as boolean;
    }
    const columns = stdout.columns;
    const {text: rtlChecked, hasRtl} = transform(keepLastColumn(chunk, columns));
    const processed = processFrame(rtlChecked, hasRtl, columns);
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
