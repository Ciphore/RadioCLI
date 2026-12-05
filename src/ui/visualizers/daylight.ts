import {clamp, fract, smooth} from './cell-canvas.js';

const radians = Math.PI / 180;
const dayMs = 86_400_000;

// NOAA's solar position approximation uses UTC and geographic coordinates.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function sunAt(nowMs: number, latitudeDegrees: number, longitude: number): {altitude: number; progress: number; morning: boolean} {
  const latitude = latitudeDegrees * radians;
  const year = new Date(nowMs).getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const fraction = (nowMs - yearStart - dayMs / 2) / (Date.UTC(year + 1, 0, 1) - yearStart);
  const angle = 2 * Math.PI * fraction;
  const timeCorrection = 229.18 * (0.000075 + 0.001868 * Math.cos(angle) - 0.032077 * Math.sin(angle) -
    0.014615 * Math.cos(2 * angle) - 0.040849 * Math.sin(2 * angle));
  const declination = 0.006918 - 0.399912 * Math.cos(angle) + 0.070257 * Math.sin(angle) -
    0.006758 * Math.cos(2 * angle) + 0.000907 * Math.sin(2 * angle) -
    0.002697 * Math.cos(3 * angle) + 0.00148 * Math.sin(3 * angle);
  const solarDay = fract((nowMs / dayMs) + (timeCorrection + 4 * longitude) / 1440);
  const hourAngle = (360 * solarDay - 180) * radians;
  const latitudeTerm = Math.sin(latitude) * Math.sin(declination);
  const dailyArc = Math.cos(latitude) * Math.cos(declination);
  const altitude = Math.asin(latitudeTerm + dailyArc * Math.cos(hourAngle)) / radians;
  const horizonAngle = Math.acos(clamp(-latitudeTerm / dailyArc, -1, 1)) || 1e-6;
  return {altitude, progress: clamp(hourAngle / horizonAngle, -1, 1), morning: hourAngle < 0};
}

/** The light a place is standing in: how much day is left, how high the sun is, and whether lamps are on. */
export type Daylight = {
  altitude: number;
  /** -1 at sunrise, 0 at solar noon, 1 at sunset. */
  progress: number;
  morning: boolean;
  /** 0 in full night, 1 once the sun is up. */
  light: number;
  /** 0 with the sun on the horizon, 1 with it well up. */
  high: number;
  night: number;
  /** Street and window lights: on through the night, coming up as the sun goes under. */
  lamps: number;
};
export function daylightAt(nowMs: number, latitude: number, longitude: number): Daylight {
  const {altitude, progress, morning} = sunAt(nowMs, latitude, longitude);
  const light = smooth((altitude + 12) / 12);
  return {altitude, progress, morning, light, high: smooth((altitude - 4) / 22), night: 1 - light, lamps: smooth((3 - altitude) / 7)};
}

const dusks = new Map<string, number>();
/** A fixed evening for frames drawn without a clock: just after sunset at the spring equinox, with the lamps lit. */
export function duskAt(latitude: number, longitude: number): number {
  const key = `${latitude},${longitude}`;
  let found = dusks.get(key);
  if (found === undefined) {
    const start = Date.UTC(2026, 2, 20);
    found = start;
    for (let minute = 0, above = false; minute < 2880; minute++) {
      const now = start + minute * 60_000, sun = sunAt(now, latitude, longitude);
      if (above && !sun.morning && sun.altitude < -3.5) { found = now; break; }
      above = sun.altitude >= -3.5;
    }
    dusks.set(key, found);
  }
  return found;
}
