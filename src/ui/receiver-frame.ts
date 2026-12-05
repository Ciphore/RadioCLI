import {useEffect, useMemo, useState} from 'react';
import {sessionSeconds} from '../activity/stats.js';
import {stationKey} from '../storage/store.js';
import type {ListeningSession, PlaybackState, ReceiverStyle, Station} from '../types.js';
import {useDisplay} from './display-context.js';
import {useReceiverPulse} from './receiver-animation.js';
import {seconds, type ReceiverData} from './visualizers/cell-canvas.js';
import {wallClockReceiverStyles} from './visualizers/receiver-style-registry.js';

export function useReceiverFrame(
  style: ReceiverStyle,
  station: Station | null,
  playback: PlaybackState,
  sessions?: ListeningSession[]
): {pulse: number; data?: ReceiverData} {
  const pulse = useReceiverPulse();
  const {reduceMotion} = useDisplay();
  const [, refreshClock] = useState(0);
  const wallClock = wallClockReceiverStyles.has(style);
  useEffect(() => {
    const needsTick = (wallClock && (reduceMotion || playback.state === 'paused')) ||
      (reduceMotion && playback.state === 'playing' && style === 'odometer');
    if (!playback.ready || !needsTick) return;
    const id = setInterval(() => refreshClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, [playback.ready, playback.state, reduceMotion, style, wallClock]);
  const odometer = style === 'odometer';
  const key = odometer && station ? stationKey(station) : undefined;
  const history = useMemo(() => {
    if (!odometer || !sessions) return undefined;
    const current = key
      ? sessions.find(session => !session.endedAt && session.owner === undefined && stationKey(session.station) === key)
      : undefined;
    return {
      current,
      recordedSeconds: sessions.reduce((total, session) => total + (session === current ? 0 : sessionSeconds(session)), 0)
    };
  }, [key, odometer, sessions]);

  switch (style) {
    case 'odometer': {
      const now = Date.now();
      const {current, recordedSeconds = 0} = history ?? {};
      const confirmed = current ? sessionSeconds(current, new Date(now)) : 0;
      const live = current && playback.ready && playback.state === 'playing' && !playback.buffering
        ? Math.floor((now - Date.parse(current.startedAt)) / 1000)
        : 0;
      return {pulse, data: {listeningSeconds: recordedSeconds + Math.max(confirmed, Number.isFinite(live) ? live : 0)}};
    }
    case 'segment-clock':
      return {pulse: reduceMotion ? 0 : pulse, data: {stopwatchSeconds: seconds(pulse)}};
    default:
      return wallClock ? {pulse, data: {nowMs: Date.now()}} : {pulse};
  }
}
