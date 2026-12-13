import type {AppSettings, Country, DiscoverySourceStatus, LibraryState, MediaKeyBindings, PlaybackState, Screen, Station} from '../types.js';
import {isPlaybackOutputError} from '../player/player-controller.js';
import {isProviderUnavailableError} from '../providers/radio-browser.js';
import type {TopTab} from './components/TopTabs.js';
import {receiverStyleMetadata} from './visualizers/receiver-style-registry.js';
import {removeLastGrapheme} from './format.js';
import {primaryScreens, screenMetadata} from './screen-meta.js';

export type StationContext = {
  title: string;
  subtitle: string;
  stations: Station[];
  error?: string;
  query?: string;
  country?: Country;
  hasMore?: boolean;
  nextCursor?: string;
  sources?: DiscoverySourceStatus[];
};

export type StationContextKey = 'explore' | 'stations' | 'search' | 'nearby' | 'library';

export type SearchFilters = {
  codec: string | null;
  language: string | null;
  minBitrate: number | null;
};

export type ExploreCursor = {
  latitude: number;
  longitude: number;
};

export type ExploreMoveDirection = 'up' | 'down' | 'left' | 'right';

export type NavigationOptions = {
  resetSelection?: boolean;
  clearMessage?: boolean;
};

export type PlayStationOptions = {
  signal?: AbortSignal;
  startPaused?: boolean;
  openNowPlaying?: boolean;
  queue?: PlaybackQueue;
};

export type PlaybackQueue = {
  title: string;
  sourceScreen: Screen;
  sourceContextKey: StationContextKey | null;
  stations: Station[];
};

export function isNewListener(library: Pick<LibraryState, 'recent' | 'favorites' | 'imported'>): boolean {
  return library.recent.length === 0 && library.favorites.length === 0 && library.imported.length === 0;
}

export function newListenerHint(width: number): string {
  const variants = ['New here? Press space to hear a popular station.', 'New here? Press space to listen.', 'Space to listen'];
  return variants.find(variant => variant.length <= width) ?? '';
}

export type MediaTransportAction = 'previous' | 'playPause' | 'next';
export type SleepTimerMinutes = 15 | 30 | 60 | null;
export type KeyboardEventType = 'press' | 'repeat' | 'release';
export type SearchEditingArrowAction = 'select-previous' | 'select-next' | 'history-older' | 'history-newer';
export type ReceiverPulseSnapshot = {
  screen: Screen;
  receiverStyle: AppSettings['receiverStyle'];
  playbackState: PlaybackState['state'];
  playbackReady: boolean;
};

const emptyMediaKeyBindings: MediaKeyBindings = {
  previous: [],
  playPause: [],
  next: []
};

const mediaTransportActions = ['previous', 'playPause', 'next'] as const;
const sleepTimerOptions: SleepTimerMinutes[] = [null, 15, 30, 60];
const playbackBackendOptions: AppSettings['preferredBackend'][] = ['auto', 'mpv', 'ffplay', 'vlc', 'airplay'];
export const defaultExploreCursor: ExploreCursor = {
  latitude: 48.8566,
  longitude: 2.3522
};

export const initialStationContexts: Record<StationContextKey, StationContext> = {
  explore: {
    title: 'Explore world',
    subtitle: `Map cursor near ${formatExploreCursor(defaultExploreCursor)} · scans the full geotagged atlas`,
    stations: []
  },
  stations: {
    title: 'Country stations',
    subtitle: 'Pick a country to load stations',
    stations: []
  },
  search: {
    title: 'Search',
    subtitle: 'Matches across enabled public station directories',
    stations: []
  },
  nearby: {
    title: 'Nearby',
    subtitle: 'Approximate IP location for local stations',
    stations: []
  },
  library: {
    title: 'Library',
    subtitle: 'Favorites, imported streams, and recent stations',
    stations: []
  }
};

export const topTabs: TopTab[] = primaryScreens.map(screen => ({
  screen,
  label: screenMetadata[screen].tabLabel
}));

export function clamp(value: number, max: number): number {
  return Math.min(Math.max(value, 0), Math.max(max, 0));
}

export function searchEditingArrowAction(
  key: {upArrow?: boolean; downArrow?: boolean; ctrl?: boolean},
  hasResults: boolean
): SearchEditingArrowAction | null {
  if (key.upArrow) {
    return key.ctrl || !hasResults ? 'history-older' : 'select-previous';
  }

  if (key.downArrow) {
    return key.ctrl || !hasResults ? 'history-newer' : 'select-next';
  }

  return null;
}

export function shouldTuneSearchResult(query: string, lastSubmittedQuery: string): boolean {
  const trimmedQuery = query.trim();
  return !trimmedQuery || trimmedQuery === lastSubmittedQuery.trim();
}

export function isSearchFavoriteShortcut(
  input: string,
  key: {ctrl?: boolean; meta?: boolean; super?: boolean}
): boolean {
  return input.toLowerCase() === 'f' && Boolean(key.ctrl || key.meta || key.super);
}

export function clampVolume(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function applyStationFilters(stations: Station[], filters: SearchFilters): Station[] {
  return stations.filter(station => {
    if (filters.codec && station.codec && station.codec.toLowerCase() !== filters.codec.toLowerCase()) {
      return false;
    }

    if (filters.language && station.language && !station.language.toLowerCase().includes(filters.language.toLowerCase())) {
      return false;
    }

    if (filters.minBitrate && (station.bitrate ?? 0) < filters.minBitrate) {
      return false;
    }

    return true;
  });
}

export function formatFilterLabel(filters: SearchFilters): string {
  const parts = [
    filters.codec ? `codec ${filters.codec}` : undefined,
    filters.language ? `language ${filters.language}` : undefined,
    filters.minBitrate ? `min ${filters.minBitrate} kbps` : undefined
  ].filter(Boolean);

  return parts.join(' · ') || 'none';
}

export function formatTimeLeft(ms: number): string {
  if (ms <= 0) {
    return 'now';
  }

  const minutes = Math.ceil(ms / 60_000);
  return `${minutes}m`;
}

export function nextSleepTimerMinutes(currentMinutes: number | null): SleepTimerMinutes {
  const currentIndex = sleepTimerOptions.findIndex(option => option === currentMinutes);
  const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % sleepTimerOptions.length : 0;
  return sleepTimerOptions[nextIndex] ?? null;
}

export function nextPlaybackBackend(current: AppSettings['preferredBackend']): AppSettings['preferredBackend'] {
  const index = playbackBackendOptions.indexOf(current);
  return playbackBackendOptions[(index + 1) % playbackBackendOptions.length] ?? 'auto';
}

export function moveExploreCursor(cursor: ExploreCursor, direction: ExploreMoveDirection, fast = false): ExploreCursor {
  const latitudeStep = fast ? 6 : 1;
  const longitudeStep = fast ? 12 : 2;
  const latitudeDelta = direction === 'up' ? latitudeStep : direction === 'down' ? -latitudeStep : 0;
  const longitudeDelta = direction === 'right' ? longitudeStep : direction === 'left' ? -longitudeStep : 0;

  return {
    latitude: Math.min(84, Math.max(-84, cursor.latitude + latitudeDelta)),
    longitude: wrapLongitude(cursor.longitude + longitudeDelta)
  };
}

export function formatExploreCursor(cursor: ExploreCursor): string {
  const latitude = `${Math.abs(cursor.latitude).toFixed(1)}${cursor.latitude >= 0 ? 'N' : 'S'}`;
  const longitude = `${Math.abs(cursor.longitude).toFixed(1)}${cursor.longitude >= 0 ? 'E' : 'W'}`;
  return `${latitude}, ${longitude}`;
}

function wrapLongitude(longitude: number): number {
  if (!Number.isFinite(longitude)) {
    return 0;
  }

  let wrapped = longitude;
  while (wrapped > 180) {
    wrapped -= 360;
  }
  while (wrapped < -180) {
    wrapped += 360;
  }
  return wrapped;
}

export function stationApproximateTime(station: Station | null): string {
  if (!station || typeof station.longitude !== 'number') {
    return 'unknown';
  }

  const offsetHours = Math.round(station.longitude / 15);
  const date = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
  const sign = offsetHours >= 0 ? '+' : '';
  return `${date.toISOString().slice(11, 16)} UTC${sign}${offsetHours}`;
}

export function favoriteTarget(screen: Screen, selectedStation: Station | null, playingStation: Station | null): Station | null {
  if (screen === 'now-playing') {
    return playingStation;
  }

  if (screen === 'explore' || screen === 'stations' || screen === 'search' || screen === 'nearby' || screen === 'library') {
    return selectedStation;
  }

  return playingStation;
}

export function shouldSkipAfterTuneError(error: unknown, skipBrokenStreams: boolean, nextStation: Station | undefined): nextStation is Station {
  return Boolean(
    skipBrokenStreams &&
    nextStation &&
    !isPlaybackOutputError(error) &&
    !isProviderUnavailableError(error)
  );
}

export function activeTabForScreen(screen: Screen): Screen {
  if (screen === 'stations' || screen === 'map') {
    return 'countries';
  }

  if (screen === 'airplay-settings' || screen === 'airplay-code') {
    return 'settings';
  }

  if (screen === 'alarms' || screen === 'alarm-editor' || screen === 'alarm-picker' || screen === 'alarm-ringing' || screen === 'games' || screen === 'game') {
    return 'home';
  }

  return screen;
}

export function stationContextKeyForScreen(screen: Screen): StationContextKey | null {
  if (
    screen === 'explore' ||
    screen === 'stations' ||
    screen === 'search' ||
    screen === 'nearby' ||
    screen === 'library'
  ) {
    return screen;
  }

  return null;
}

export function shouldAnimateReceiver(screen: Screen, playback: PlaybackState): boolean {
  return screen === 'now-playing' && playback.state === 'playing' && playback.ready;
}

export function shouldToggleNearbyLocationShortcut(input: string, screen: Screen): boolean {
  return input === 'l' && (screen === 'home' || screen === 'nearby' || screen === 'settings');
}

export function nextReceiverPulse(pulse: number): number {
  return pulse + 1;
}

export function shouldResetReceiverPulse(previous: ReceiverPulseSnapshot | null, current: ReceiverPulseSnapshot): boolean {
  const style = receiverStyleMetadata[current.receiverStyle];
  if (!('resetPulse' in style) || !style.resetPulse) {
    return false;
  }

  const currentActive =
    current.screen === 'now-playing' &&
    current.playbackState === 'playing' &&
    current.playbackReady;
  if (!currentActive) {
    return false;
  }

  // Receivers resume from their frozen pause frame, except the few whose
  // opening is the point: Ultracode's ripple and the tachometer's pull-away.
  if (
    !('restartOnResume' in style && style.restartOnResume) &&
    previous?.screen === 'now-playing' &&
    previous.receiverStyle === current.receiverStyle &&
    previous.playbackState === 'paused' &&
    previous.playbackReady
  ) {
    return false;
  }

  return !(
    previous?.screen === 'now-playing' &&
    previous.receiverStyle === current.receiverStyle &&
    previous.playbackState === 'playing' &&
    previous.playbackReady
  );
}

export function isEditableInput(input: string, key: {backspace?: boolean; delete?: boolean; ctrl?: boolean; meta?: boolean}): boolean {
  return Boolean(key.backspace || key.delete || input);
}

export function applyTextInput(
  value: string,
  input: string,
  key: {backspace?: boolean; delete?: boolean; ctrl?: boolean; meta?: boolean}
): string {
  if (key.backspace || key.delete || (key.ctrl && input === 'h')) {
    return removeLastGrapheme(value);
  }

  if (key.ctrl || key.meta) {
    return value;
  }

  let next = value;
  for (const character of input) {
    if (character === '\u007f' || character === '\b') {
      next = next.slice(0, -1);
    } else if (character >= ' ') {
      next += character;
    }
  }

  return next;
}

export function mediaTransportActionForInput(input: string, mediaKeys: MediaKeyBindings = emptyMediaKeyBindings): MediaTransportAction | null {
  const normalized = normalizeMediaKeyBindings(mediaKeys);
  for (const action of mediaTransportActions) {
    if (new Set(normalized[action]).has(input)) {
      return action;
    }
  }

  const matches = [...input.matchAll(/\u001B\[(18|19|20)(?:;\d+)?~/g)];
  const keyCode = matches.at(-1)?.[1];
  if (keyCode === '18') {
    return 'previous';
  }

  if (keyCode === '19') {
    return 'playPause';
  }

  if (keyCode === '20') {
    return 'next';
  }

  const kittyMatches = [...input.matchAll(/\u001B\[(57428|57429|57430|57431|57433|57434|57435|57436)(?:;\d+(?::(\d+))?(?:;[\d:]+)?)?u/g)];
  const kittyMatch = kittyMatches.at(-1);
  const kittyCode = kittyMatch?.[1];
  const kittyEventType = kittyMatch?.[2];
  if (kittyEventType === '3') {
    return null;
  }

  if (kittyCode === '57431' || kittyCode === '57434' || kittyCode === '57436') {
    return 'previous';
  }

  if (kittyCode === '57428' || kittyCode === '57429' || kittyCode === '57430') {
    return 'playPause';
  }

  if (kittyCode === '57433' || kittyCode === '57435') {
    return 'next';
  }

  const modifiedArrowMatches = [...input.matchAll(/\u001B\[1;[235]([CD])/g)];
  const modifiedArrow = modifiedArrowMatches.at(-1)?.[1];
  if (modifiedArrow === 'D') {
    return 'previous';
  }

  if (modifiedArrow === 'C') {
    return 'next';
  }

  return null;
}

export function shouldHandleKeyboardEvent(eventType: KeyboardEventType | undefined): boolean {
  return eventType !== 'release';
}

export function normalizeMediaKeyBindings(mediaKeys: Partial<MediaKeyBindings> | null | undefined): MediaKeyBindings {
  return {
    previous: uniqueStrings(mediaKeys?.previous ?? []),
    playPause: uniqueStrings(mediaKeys?.playPause ?? []),
    next: uniqueStrings(mediaKeys?.next ?? [])
  };
}

export function addMediaKeyBinding(mediaKeys: MediaKeyBindings, action: MediaTransportAction, input: string): MediaKeyBindings {
  const normalized = normalizeMediaKeyBindings(mediaKeys);
  return {
    ...normalized,
    [action]: uniqueStrings([...normalized[action], input]).slice(-8)
  };
}

export function mediaActionLabel(action: MediaTransportAction): string {
  if (action === 'playPause') {
    return 'play/pause';
  }

  return action;
}

export function parseMediaActionName(value: string): MediaTransportAction | null {
  const normalized = value.toLowerCase().replace(/[^a-z]/g, '');
  if (normalized === 'previous' || normalized === 'prev' || normalized === 'back') {
    return 'previous';
  }

  if (normalized === 'playpause' || normalized === 'pause' || normalized === 'play') {
    return 'playPause';
  }

  if (normalized === 'next' || normalized === 'forward') {
    return 'next';
  }

  return null;
}

export function isPlainPrintableInput(input: string): boolean {
  return input.length > 0 && [...input].every(character => character >= ' ' && character !== '\u007f');
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(value => value.length > 0))];
}
