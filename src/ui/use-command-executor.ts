import {useCallback, type Dispatch, type SetStateAction} from 'react';
import {receiverStyleNames} from '../types.js';
import {receiverDescription, receiverName} from './visualizers/receiver-style-registry.js';
import type {AppSettings, Country, LibraryState, Screen, Station} from '../types.js';
import type {ProviderManager} from '../providers/provider-manager.js';
import type {PlayerController} from '../player/player-controller.js';
import type {LibraryRepository} from '../storage/repository.js';
import type {MediaTransportAction, SearchFilters, NavigationOptions} from './app-state.js';
import {favoriteTarget, normalizeMediaKeyBindings, parseMediaActionName} from './app-state.js';
import {importStreamUrl} from '../streams/import-stream.js';

type SettingsRef = {
  current: AppSettings;
};

export type SettingsUpdate = Partial<AppSettings> | ((settings: Readonly<AppSettings>) => Partial<AppSettings>);

type UseCommandExecutorOptions = {
  beginLearningTransportKey: (action: MediaTransportAction) => void;
  cancelPendingTune: () => void;
  countries: Country[];
  go: (next: Screen, options?: NavigationOptions) => void;
  loadCountry: (country: Country, navigate?: boolean) => Promise<void>;
  openAirPlaySettings: () => void;
  openAirPlayCode: () => void;
  openLibrary: () => void;
  persistLibrary: (write: () => LibraryState | Promise<LibraryState>) => Promise<LibraryState | undefined>;
  player: PlayerController;
  playingStation: Station | null;
  providers: ProviderManager;
  resetLearnedTransportKeys: () => void;
  runSearch: (query?: string) => Promise<void>;
  screen: Screen;
  screenRef: {current: Screen};
  selectedStation: Station | null;
  setCountries: Dispatch<SetStateAction<Country[]>>;
  setFilters: Dispatch<SetStateAction<SearchFilters>>;
  setLibrary: Dispatch<SetStateAction<LibraryState>>;
  setMessage: Dispatch<SetStateAction<string | null>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSleepUntil(until: number | null): void;
  setVolume: (volume: number) => void;
  settingsRef: SettingsRef;
  store: LibraryRepository;
  toggleFavorite: (station: Station | null) => void;
  toggleMute: () => void;
  updateCommand: () => Promise<void>;
  updateSettings: (settings: SettingsUpdate) => Promise<LibraryState>;
};

export function useCommandExecutor({
  beginLearningTransportKey,
  cancelPendingTune,
  countries,
  go,
  loadCountry,
  openAirPlaySettings,
  openAirPlayCode,
  openLibrary,
  persistLibrary,
  player,
  playingStation,
  providers,
  resetLearnedTransportKeys,
  runSearch,
  screen,
  screenRef,
  selectedStation,
  setCountries,
  setFilters,
  setLibrary,
  setMessage,
  setSearchQuery,
  setSleepUntil,
  setVolume,
  settingsRef,
  store,
  toggleFavorite,
  toggleMute,
  updateCommand,
  updateSettings
}: UseCommandExecutorOptions): (rawCommand: string) => Promise<void> {
  return useCallback(
    async (rawCommand: string) => {
      const trimmed = rawCommand.trim();
      if (!trimmed) {
        return;
      }

      const [name = '', ...rest] = trimmed.split(/\s+/);
      const value = trimmed.slice(name.length).trimStart();

      if (name === 'v' || name === 'receiver') {
        const label = value.toLowerCase().replace(/\s+/g, '-').replace(/^#(?=\d)/, '');
        const style = /^\d+$/.test(label) ? receiverStyleNames[Number(label) - 1]
          : receiverStyleNames.find(item => item === label || receiverName(item).toLowerCase().replaceAll(' ', '-') === label);
        if (!style) {
          setMessage(`Use :v 1–${receiverStyleNames.length} or :v starfield`);
          return;
        }
        await updateSettings({receiverStyle: style});
        setMessage(`Receiver style: ${receiverDescription(style)}`);
        return;
      }

      if (name === 'search' || name === 's') {
        setSearchQuery(value);
        go('search');
        await runSearch(value);
        return;
      }

      if (name === 'country' || name === 'c') {
        if (!value.trim()) {
          setMessage('Usage: :country <name or code>');
          return;
        }

        const origin = screenRef.current;
        const availableCountries = countries.length > 0 ? countries : await providers.countries();
        if (countries.length === 0) {
          setCountries(availableCountries);
        }

        const match = availableCountries.find(country =>
          `${country.code} ${country.name}`.toLowerCase().includes(value.toLowerCase())
        );
        if (!match) {
          if (screenRef.current === origin) setMessage(`Country not found: ${value}`);
          return;
        }

        await loadCountry(match, screenRef.current === origin);
        return;
      }

      if (name === 'codec') {
        setFilters(current => ({...current, codec: value && value !== 'any' ? value.toUpperCase() : null}));
        return;
      }

      if (name === 'language' || name === 'lang') {
        setFilters(current => ({...current, language: value && value !== 'any' ? value : null}));
        return;
      }

      if (name === 'bitrate') {
        const bitrate = Number(value);
        setFilters(current => ({...current, minBitrate: Number.isFinite(bitrate) && bitrate > 0 ? bitrate : null}));
        return;
      }

      if (name === 'clear') {
        setFilters({codec: null, language: null, minBitrate: null});
        setMessage('Filters cleared.');
        return;
      }

      if (name === 'vol' || name === 'volume') {
        const volume = Number(value);
        if (Number.isFinite(volume)) {
          setVolume(volume);
        }
        return;
      }

      if (name === 'mute') {
        toggleMute();
        return;
      }

      if (name === 'location') {
        const enabled = value === 'on' || value === 'true' || value === '1';
        await updateSettings({enableNearbyLocation: enabled});
        setMessage(`Nearby location lookup ${enabled ? 'enabled' : 'disabled'}.`);
        return;
      }

      if (name === 'timeout') {
        const seconds = Number(value);
        if (Number.isFinite(seconds)) {
          await updateSettings({tuneTimeoutSeconds: Math.min(45, Math.max(3, seconds))});
        }
        return;
      }

      if (name === 'skip') {
        const enabled = value !== 'off' && value !== 'false' && value !== '0';
        await updateSettings({skipBrokenStreams: enabled});
        return;
      }

      if (name === 'learn' || name === 'bind' || name === 'key') {
        const action = parseMediaActionName(value);
        if (!action) {
          setMessage('Usage: :learn previous, :learn play, or :learn next');
          return;
        }

        beginLearningTransportKey(action);
        return;
      }

      if (name === 'keys') {
        if (value === 'reset' || value === 'clear') {
          resetLearnedTransportKeys();
          return;
        }

        const mediaKeys = normalizeMediaKeyBindings(settingsRef.current.mediaKeys);
        setMessage(`Learned keys: prev ${mediaKeys.previous.length}, play ${mediaKeys.playPause.length}, next ${mediaKeys.next.length}. Use :keys reset to clear.`);
        return;
      }

      if (name === 'airplay-code' || name === 'airplay-passcode') {
        if (!value.trim()) {
          openAirPlayCode();
          return;
        }

        const result = await player.submitAirPlayPasscode(value.trim());
        if (result.message) {
          setMessage(result.message);
        }
        return;
      }

      if (name === 'airplay' || name === 'airplay-settings') {
        openAirPlaySettings();
        return;
      }

      if (name === 'sleep') {
        const minutes = Number(value);
        setSleepUntil(Number.isFinite(minutes) && minutes > 0 ? Date.now() + minutes * 60_000 : null);
        return;
      }

      if (name === 'map') {
        go('map');
        return;
      }

      if (name === 'stats') {
        go('stats');
        return;
      }

      if (name === 'library' || name === 'recent' || name === 'favorites' || name === 'imports') {
        openLibrary();
        return;
      }

      if (name === 'favorite' || name === 'fav') {
        toggleFavorite(favoriteTarget(screen, selectedStation, playingStation));
        return;
      }

      if (name === 'settings') {
        go('settings');
        return;
      }

      if (name === 'export' || name === 'backup') {
        try {
          const backupPath = await store.exportBackup(value || undefined);
          setMessage(`Backup exported: ${backupPath}`);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Could not export the RadioCLI backup.');
        }
        return;
      }

      if (name === 'import') {
        if (!value.trim()) {
          setMessage('Usage: :import <stream-url> [station name]');
          return;
        }

        try {
          const [url = '', ...nameParts] = rest;
          setMessage('Reading stream metadata...');
          const result = await importStreamUrl(url, nameParts.join(' ') || undefined);
          const nextLibrary = await persistLibrary(() => store.addImported([result.station]));
          if (!nextLibrary) return;
          openLibrary();
          setMessage(result.warning
            ? `Imported ${result.station.name}. ${result.warning}`
            : `Imported ${result.station.name}${result.station.codec ? ` · ${result.station.codec}` : ''}${result.station.bitrate ? ` · ${result.station.bitrate} kbps` : ''}.`);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Could not import the radio stream.');
        }
        return;
      }

      if (name === 'restore') {
        if (!value.trim()) {
          setMessage('Usage: :restore <backup.json>');
          return;
        }

        try {
          const result = await store.importBackup(value);
          settingsRef.current = result.state.settings;
          setLibrary(result.state);
          setMessage(
            result.safetyBackupPath
              ? `Backup restored. Previous library saved to ${result.safetyBackupPath}`
              : `Backup restored: ${result.sourcePath}`
          );
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Could not restore the RadioCLI backup.');
        }
        return;
      }

      if (name === 'update') {
        await updateCommand();
        return;
      }

      if (name === 'stop') {
        cancelPendingTune();
        persistLibrary(() => store.finishActiveListeningSession());
        await player.stop();
        return;
      }

      if (name === 'doctor') {
        const backends = player.refreshDetectedBackends();
        setMessage(`Playback backends: ${backends.join(', ') || 'none — install mpv, then run radiocli doctor'}.`);
        return;
      }

      if (name === 'help') {
        go('help');
        return;
      }

      if (name === 'resume' || name === 'ascii' || name === 'motion' || name === 'background') {
        const key =
          name === 'resume'
            ? 'resumeOnLaunch'
            : name === 'ascii'
              ? 'asciiMode'
              : name === 'motion'
                ? 'reduceMotion'
                : 'transparentBackground';
        const saved = await updateSettings(value === ''
          ? current => ({[key]: !current[key]})
          : {[key]: value === 'on' || value === 'true' || value === '1'});
        setMessage(`${name} ${saved.settings[key] ? 'on' : 'off'}.`);
        return;
      }

      setMessage(`Unknown command: ${name}`);
    },
    [
      beginLearningTransportKey,
      cancelPendingTune,
      countries,
      go,
      loadCountry,
      openAirPlaySettings,
  openAirPlayCode,
      openLibrary,
      persistLibrary,
      player,
      playingStation,
      providers,
      resetLearnedTransportKeys,
      runSearch,
      screen,
      screenRef,
      selectedStation,
      setCountries,
      setFilters,
      setLibrary,
      setMessage,
      setSearchQuery,
      setSleepUntil,
      setVolume,
      settingsRef,
      store,
      toggleFavorite,
      toggleMute,
      updateCommand,
      updateSettings
    ]
  );
}
