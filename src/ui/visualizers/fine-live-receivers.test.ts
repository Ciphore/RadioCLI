import {describe, expect, it} from 'vitest';
import type {PlaybackState, ReceiverStyle, ThemeName} from '../../types.js';
import {displayWidth} from '../format.js';
import type {ReceiverData} from './cell-canvas.js';
import {daylightAt, duskAt, sunAt} from './daylight.js';
import {fineReceiverBuilders} from './fine-receivers.js';
import {liveSceneBuilders} from './live-scenes.js';
import {lumenReceiverBuilders} from './lumen-receivers.js';
import {migrateReceiverStyle, receiverStyleMetadata, receiverStyleNames, wallClockReceiverStyles} from './receiver-style-registry.js';
import {buildVisualizer} from './receiver-visualizers.js';

const live = Object.keys(liveSceneBuilders) as (keyof typeof liveSceneBuilders)[];
const lumen = Object.keys(lumenReceiverBuilders) as (keyof typeof lumenReceiverBuilders)[];
const fine = Object.keys(fineReceiverBuilders) as (keyof typeof fineReceiverBuilders)[];
const styles: ReceiverStyle[] = [...live, ...lumen, ...fine];
const playback: PlaybackState = {state: 'playing', backend: 'mpv', message: 'playing', volume: 70, muted: false, ready: true};
const frame = (style: ReceiverStyle, pulse: number, theme: ThemeName = 'violet', data?: ReceiverData, width = 80, height = 14) =>
  buildVisualizer(style, pulse, width, height, null, playback, theme, 'standard', data);
const colours = (rows: ReturnType<typeof frame>): string[] => rows.flatMap(row => (row.segments ?? []).flatMap(segment => [segment.color, segment.backgroundColor ?? '']).filter(Boolean));
const glyphs = (style: ReceiverStyle, pulse = 40): string => frame(style, pulse).map(row => row.text).join('');
// Noon, the evening and the small hours at each place, found from its own sun.
const hours = (latitude: number, longitude: number) => {
  const dusk = duskAt(latitude, longitude), found: Record<'noon' | 'night', number> = {noon: dusk, night: dusk};
  for (let step = 0; step < 96; step++) {
    const now = dusk + step * 900_000, {altitude} = sunAt(now, latitude, longitude);
    if (altitude > sunAt(found.noon, latitude, longitude).altitude) found.noon = now;
    if (altitude < sunAt(found.night, latitude, longitude).altitude) found.night = now;
  }
  return {dusk, ...found};
};
const places: Record<Exclude<(typeof live)[number], 'lighthouse'>, [number, number]> = {
  'sydney-harbor': [-33.86, 151.21], 'pier-lights': [34.01, -118.5], 'manhattan-harbor': [40.7, -74.01], 'hong-kong-harbor': [22.29, 114.17],
  santorini: [36.42, 25.43], 'istanbul-dusk': [41.01, 28.98], 'seattle-drizzle': [47.61, -122.33], 'chicago-snow': [41.88, -87.63], cairo: [29.98, 31.13]
};

describe('fine, glowing and live receivers', () => {
  it('registers every scene as its own animated receiver', () => {
    expect(live).toHaveLength(10);
    expect(lumen).toHaveLength(7);
    expect(fine).toHaveLength(13);
    const signatures = new Set<string>();
    for (const style of styles) {
      expect(receiverStyleNames).toContain(style);
      const frames = [0, 3, 7, 10, 90].map(pulse => JSON.stringify(frame(style, pulse)));
      expect(new Set(frames).size, style).toBe(5);
      signatures.add(frames[1]!);
    }
    expect(signatures.size).toBe(styles.length);
  });

  it('draws at four pixels to the cell, or in braille for strokes', () => {
    for (const style of [...live, ...fine]) expect(glyphs(style), style).toMatch(/[▘▝▖▗▌▐▚▞▛▜▙▟]/);
    for (const style of lumen) expect(glyphs(style), style).toMatch(/[⠁-⣿]/);
    // Tesseract is edges only: no beads on its corners.
    expect(glyphs('tesseract')).not.toMatch(/[●•]/);
  });

  it('lights each place by its own sun while its fixtures stay put', () => {
    for (const style of live) expect(wallClockReceiverStyles.has(style), style).toBe(true);
    for (const [style, [latitude, longitude]] of Object.entries(places) as [keyof typeof places, [number, number]][]) {
      const {noon, dusk, night} = hours(latitude, longitude);
      expect(daylightAt(noon, latitude, longitude).night, style).toBe(0);
      expect(daylightAt(night, latitude, longitude).light, style).toBe(0);
      const day = frame(style, 40, 'violet', {nowMs: noon}), evening = frame(style, 40, 'violet', {nowMs: dusk}), dark = frame(style, 40, 'violet', {nowMs: night});
      expect(new Set([day, evening, dark].map(rows => JSON.stringify(rows))).size, style).toBe(3);
      // With no clock the scene is drawn in its evening.
      expect(frame(style, 40), style).toEqual(evening);
      const brightness = (rows: typeof day): number => colours(rows).reduce((sum, c) => sum + parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16), 0) / colours(rows).length;
      expect(brightness(day), style).toBeGreaterThan(brightness(dark) * 1.6);
    }
  });

  it('keeps the lighthouse calm by day and brings the storm in at night', () => {
    const at = (iso: string) => frame('lighthouse', 40, 'violet', {nowMs: Date.parse(iso)});
    const offset = new Date('2026-06-20T12:00:00Z').getTimezoneOffset() * 60_000;
    const local = (hour: number) => new Date(Date.UTC(2026, 5, 20, hour) + offset).toISOString();
    const sample = (rows: ReturnType<typeof at>): number => { const all = colours(rows); return all.reduce((sum, c) => sum + parseInt(c.slice(1, 3), 16), 0) / all.length; };
    expect(sample(at(local(12)))).toBeGreaterThan(sample(at(local(1))) * 1.5);
    expect(at(local(12))).not.toEqual(at(local(19)));
  });

  it('labels the tourbillon movement', () => {
    expect(glyphs('tourbillon')).toMatch(/TOURBILLON[\s\S]*28800 VPH[\s\S]*21 JEWELS/);
  });

  it('sets the train and the car going once, then keeps them going', () => {
    const text = (style: ReceiverStyle, pulse: number): string => frame(style, pulse, 'violet', undefined, 80, 18).map(row => row.text).join('\n');
    expect(text('steam-train', 300)).toMatch(/RADIO/);
    // Long after pulling away the scene is still moving, and it never comes back round to the standing start.
    const standing = JSON.stringify(frame('steam-train', 0));
    for (const pulse of [400, 4000, 40_000]) {
      expect(JSON.stringify(frame('steam-train', pulse))).not.toBe(standing);
      expect(frame('steam-train', pulse)).not.toEqual(frame('steam-train', pulse + 1));
    }
    expect(text('car-tachometer', 0)).toMatch(/\[ N \]/);
    expect(text('car-tachometer', 12)).toMatch(/\[ 1 \]/);
    for (const pulse of [600, 6000, 60_000]) expect(text('car-tachometer', pulse)).toMatch(/\[ [45] \][\s\S]* (5\d|6\d|7\d|8\d) /);
    expect(receiverStyleMetadata['steam-train']).toMatchObject({resetPulse: true, maxRows: 18});
    expect(receiverStyleMetadata['car-tachometer']).toMatchObject({resetPulse: true, restartOnResume: true});
  });

  it('follows renamed receivers to their new names', () => {
    expect(migrateReceiverStyle('storm-lighthouse')).toBe('lighthouse');
    expect(migrateReceiverStyle('cairo-dusk')).toBe('cairo');
    expect(migrateReceiverStyle('lighthouse')).toBe('lighthouse');
  });

  it('keeps places in their own colours, follows the theme elsewhere, and goes grey on mono', () => {
    const themed: ReceiverStyle[] = [...lumen, 'disco', 'musical-colors', 'xplod-ring'];
    for (const style of themed) expect(frame(style, 24, 'ruby'), style).not.toEqual(frame(style, 24, 'blue'));
    for (const style of ['cairo', 'santorini', 'koi-pond', 'balloon-fiesta', 'santa-claus'] as const) {
      const backgrounds = (theme: ThemeName): string => JSON.stringify(frame(style, 24, theme).map(row => (row.segments ?? []).map(segment => [segment.text, segment.backgroundColor])));
      expect(backgrounds('ruby'), style).toBe(backgrounds('blue'));
    }
    for (const style of styles) for (const color of colours(frame(style, 24, 'mono'))) {
      expect(new Set([color.slice(1, 3), color.slice(3, 5), color.slice(5, 7)]).size, style).toBe(1);
    }
  });

  it('fits tiny, narrow, tall and wide viewports with consistent segment widths', () => {
    for (const style of styles) {
      for (const [width, height] of [[1, 1], [2, 2], [9, 3], [20, 4], [23, 5], [64, 7], [80, 14], [160, 24], [12, 30]]) {
        for (const viewport of ['standard', 'micro'] as const) {
          const rows = buildVisualizer(style, 17, width!, height!, null, playback, 'violet', viewport, {nowMs: Date.UTC(2026, 5, 20, 3)});
          expect(rows, style).toHaveLength(height!);
          for (const row of rows) {
            expect(row.text.length, style).toBe(width);
            expect(displayWidth(row.text), style).toBe(width);
            expect(row.segments?.map(segment => segment.text).join('')).toBe(row.text);
            expect(row.segments?.every(segment => /^#[0-9a-f]{6}$/i.test(segment.color))).toBe(true);
          }
        }
      }
    }
  }, 30_000);

  it('never leaves the panel bare', () => {
    for (const style of styles) {
      for (const pulse of [0, 5, 31, 64, 200, 5000]) {
        const lit = frame(style, pulse, 'green').reduce((total, row) => total + (row.segments ?? [])
          .reduce((sum, segment) => sum + (segment.backgroundColor ? segment.text.length : segment.text.replace(/\s/g, '').length), 0), 0);
        expect(lit / (80 * 14), `${style} @ ${pulse}`).toBeGreaterThan(0.03);
      }
    }
  });
});
