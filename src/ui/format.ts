import type {Station} from '../types.js';

// Use Ink's width rules on supported Node runtimes, including emoji sequences
// and text/emoji presentation selectors. Retain code-point fallback for hosts
// without Intl.Segmenter, where full grapheme rendering is unavailable.
const rendererWidth = typeof Intl.Segmenter === 'function' ? (await import('string-width')).default : undefined;

export function stationLocation(station: Station): string {
  return [station.city, station.state, station.country].filter(Boolean).join(', ') || station.countryCode || 'Unknown origin';
}

export function stationTech(station: Station): string {
  const parts = [
    station.codec,
    station.bitrate ? `${station.bitrate} kbps` : undefined,
    station.hls ? 'HLS' : undefined,
    station.language,
    station.distanceKm !== undefined ? `${Math.round(station.distanceKm)} km` : undefined
  ].filter(Boolean);

  return parts.join(' / ') || 'Live stream';
}

export function stationTags(station: Station): string {
  return station.tags.slice(0, 4).join(', ') || 'general';
}

export function truncate(value: string, length: number): string {
  const maxWidth = Math.max(0, length);
  if (isFastSingleCellWidth(value)) {
    if (value.length <= maxWidth) return value;
    if (maxWidth === 0) return '';
    if (maxWidth === 1) return '…';
    return `${value.slice(0, maxWidth - 1)}…`;
  }
  if (displayWidth(value) <= maxWidth) {
    return value;
  }

  if (maxWidth === 0) return '';
  if (maxWidth === 1) return '…';

  let result = '';
  let width = 0;
  for (const grapheme of graphemes(value)) {
    const graphemeWidth = displayWidth(grapheme);
    if (width + graphemeWidth > maxWidth - 1) break;
    result += grapheme;
    width += graphemeWidth;
  }
  return `${result}…`;
}

export function isFastSingleCellWidth(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0x2500 && code <= 0x25fc) ||
      (code >= 0x2800 && code <= 0x28ff) ||
      (code >= 0x2190 && code <= 0x2199) ||
      code === 0x00b7 || code === 0x02d9 || code === 0x201e || code === 0x2022 ||
      code === 0x2218 || code === 0x2219 || code === 0x2301 ||
      code === 0x2605 || code === 0x2606 || code === 0x2726 || code === 0x2727 ||
      code === 0x2733 || code === 0x2b24
    ) continue;
    return false;
  }
  return true;
}

export function displayWidth(value: string): number {
  if (isFastSingleCellWidth(value)) return value.length;
  if (rendererWidth) return rendererWidth(value);
  let width = 0;
  for (const grapheme of graphemes(value)) {
    if (/^\p{Mark}+$/u.test(grapheme)) continue;
    width += isWideGrapheme(grapheme) ? 2 : 1;
  }
  return width;
}

export function padDisplayEnd(value: string, width: number): string {
  return value + ' '.repeat(Math.max(0, width - displayWidth(value)));
}

export function sliceDisplay(value: string, start: number, length: number): string {
  const safeStart = Math.max(0, Math.floor(start));
  const safeLength = Math.max(0, Math.floor(length));
  if (safeLength === 0) return '';
  if (isFastSingleCellWidth(value)) return value.slice(safeStart, safeStart + safeLength);

  let skippedWidth = 0;
  let outputWidth = 0;
  let result = '';
  let started = false;
  for (const grapheme of graphemes(value)) {
    const graphemeWidth = displayWidth(grapheme);
    if (!started && skippedWidth + graphemeWidth <= safeStart) {
      skippedWidth += graphemeWidth;
      continue;
    }
    started = true;
    if (outputWidth + graphemeWidth > safeLength) break;
    result += grapheme;
    outputWidth += graphemeWidth;
  }
  return result;
}

/** Clip from the logical end for rightward scrolling, without reversing text. */
export function sliceDisplayFromEnd(value: string, start: number, length: number): string {
  const safeStart = Math.max(0, Math.floor(start));
  const safeLength = Math.max(0, Math.floor(length));
  if (safeLength === 0) return '';

  let skippedWidth = 0;
  let outputWidth = 0;
  const parts = graphemes(value);
  const result: string[] = [];
  for (let index = parts.length - 1; index >= 0; index--) {
    const grapheme = parts[index]!;
    const graphemeWidth = displayWidth(grapheme);
    // Skip the entire cluster when the moving edge lands inside a wide glyph.
    if (skippedWidth < safeStart) {
      skippedWidth += graphemeWidth;
      continue;
    }
    if (outputWidth + graphemeWidth > safeLength) break;
    result.push(grapheme);
    outputWidth += graphemeWidth;
  }
  return result.reverse().join('');
}

export function removeLastGrapheme(value: string): string {
  const parts = graphemes(value);
  parts.pop();
  return parts.join('');
}

const graphemeSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, {granularity: 'grapheme'}) : null;

function graphemes(value: string): string[] {
  if (graphemeSegmenter) {
    return [...graphemeSegmenter.segment(value)].map(item => item.segment);
  }
  return Array.from(value);
}

function isWideGrapheme(value: string): boolean {
  if (/\p{Extended_Pictographic}/u.test(value)) return true;
  const codePoint = value.codePointAt(0) ?? 0;
  return (
    codePoint >= 0x1100 &&
    (codePoint <= 0x115f ||
      codePoint === 0x2329 || codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
      (codePoint >= 0x20000 && codePoint <= 0x3fffd))
  );
}
