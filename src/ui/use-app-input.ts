import {useCallback, useEffect} from 'react';
import {useInput, usePaste, type Key} from 'ink';
import type {Dispatch, SetStateAction} from 'react';
import type {Country, Screen, Station, AppSettings} from '../types.js';
import type {PlayerController} from '../player/player-controller.js';
import {homeItems, settingsItemsForPage, settingsPageForRootItem, type SettingsPage} from './screen-items.js';
import {
  applyTextInput,
  favoriteTarget,
  isEditableInput,
  isPlainPrintableInput,
  isSearchFavoriteShortcut,
  mediaTransportActionForInput,
  searchEditingArrowAction,
  shouldHandleKeyboardEvent,
  shouldTuneSearchResult,
  shouldToggleNearbyLocationShortcut,
  type ExploreMoveDirection,
  type MediaTransportAction
} from './app-state.js';
import {parseTerminalMouseEvents, primaryMousePress, wheelScrollDelta} from './terminal-mouse.js';
import {completeCommand, commandNamesForAirPlay} from './help-content.js';
import {commitImmediateSelection} from './selection-state.js';
import {sanitizeTerminalText} from '../safety.js';

type CurrentRef<T> = {
  current: T;
};

type InputSource = {
  on(event: 'data', listener: (data: Buffer | string) => void): unknown;
  off(event: 'data', listener: (data: Buffer | string) => void): unknown;
};

type AppInputOptions = {
  adjustVolume: (delta: number) => void;
  airPlayCode: string;
  canEnterAirPlayCode: boolean;
  airPlaySupported: boolean;
  cancelPendingAutoSkip: () => void;
  beginLearningTransportKey: (action: MediaTransportAction) => void;
  capturingTransportAction: MediaTransportAction | null;
  commandMode: boolean;
  commandText: string;
  confirmCtrlCExit: () => void;
  copyStationUrl: (station: Station | null) => Promise<void>;
  openStationHomepage: (station: Station | null) => Promise<void>;
  currentItemCount: (screen: Screen) => number;
  cycleDisplayColor: () => void;
  cycleAudioOutput: () => void;
  cycleReceiverStyle: () => void;
  cycleSleepTimer: () => void;
  editingCountryFilter: boolean;
  editingSearch: boolean;
  executeCommand: (rawCommand: string) => Promise<void>;
  filteredCountries: Country[];
  go: (screen: Screen) => void;
  lastRawTransportAtRef: CurrentRef<number>;
  lastSubmittedSearchRef: CurrentRef<string>;
  loadCountry: (country: Country) => Promise<void>;
  openAdjacentTab: (direction: 1 | -1) => void;
  openAirPlayCode: () => void;
  openAirPlaySettings: () => void;
  openSettingsPage: (page: SettingsPage) => void;
  closeSettingsPage: () => void;
  openScreen: (screen: Screen) => void;
  handleAlarmInput: (input: string, key: Record<string, unknown>) => boolean;
  handleGameInput: (input: string, key: Key) => boolean;
  openAlarmForStation: (station?: Station | null) => void;
  openActiveAlarms: () => void;
  playAdjacent: (direction: 1 | -1) => void;
  playStation: (station: Station) => Promise<unknown>;
  player: PlayerController;
  recallSearchHistory: (direction: 'older' | 'newer') => void;
  playingStation: Station | null;
  moveExploreCursor: (direction: ExploreMoveDirection, fast?: boolean) => void;
  moveExploreCursorToCell: (x: number, y: number) => void;
  refreshAirPlayTargets: () => void;
  refreshProviderHealth: () => void;
  resetLearnedTransportKeys: () => void;
  repairMcpIntegrations: () => Promise<void>;
  setAgentIntegrationEnabled: () => Promise<void>;
  runSearch: () => Promise<void>;
  saveLearnedTransportKey: (action: MediaTransportAction, input: string) => void;
  screen: Screen;
  screenRef: CurrentRef<Screen>;
  settingsPageRef: CurrentRef<SettingsPage>;
  searchQuery: string;
  selectedRef: CurrentRef<number>;
  selectedStationForInput: () => Station | null;
  selectAirPlayDeviceAt: (index: number) => void;
  setCapturingTransportAction: Dispatch<SetStateAction<MediaTransportAction | null>>;
  setAirPlayCode: Dispatch<SetStateAction<string>>;
  setCommandMode: Dispatch<SetStateAction<boolean>>;
  setCommandText: Dispatch<SetStateAction<string>>;
  setCountryFilter: Dispatch<SetStateAction<string>>;
  setEditingCountryFilter: Dispatch<SetStateAction<boolean>>;
  setEditingSearch: Dispatch<SetStateAction<boolean>>;
  setMessage: Dispatch<SetStateAction<string | null>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSelected: Dispatch<SetStateAction<number>>;
  setShowDiagnostics: Dispatch<SetStateAction<boolean>>;
  submitAirPlayCode: (code: string) => void;
  settingsRef: CurrentRef<AppSettings>;
  shutdown: () => void;
  stdin: InputSource;
  toggleFavorite: (station: Station | null) => void;
  toggleMute: () => void;
  togglePause: () => void;
  toggleSetting: (key: 'resumeOnLaunch' | 'transparentBackground' | 'asciiMode' | 'reduceMotion' | 'mouseSupport' | 'automaticUpdateChecks') => void;
  toggleAgentSetting: (key: 'openUiOnPlay' | 'focusNowPlaying') => void;
  toggleNearbyLocation: () => void;
  toggleDirectoryVoting: () => void;
  toggleRadioGarden: () => void;
  toggleSkipBrokenStreams: () => void;
  updateFromSettings: () => Promise<void>;
};

export function useAppInput({
  adjustVolume,
  airPlayCode,
  canEnterAirPlayCode,
  airPlaySupported,
  cancelPendingAutoSkip,
  beginLearningTransportKey,
  capturingTransportAction,
  commandMode,
  commandText,
  confirmCtrlCExit,
  copyStationUrl,
  openStationHomepage,
  currentItemCount,
  cycleDisplayColor,
  cycleAudioOutput,
  cycleReceiverStyle,
  cycleSleepTimer,
  editingCountryFilter,
  editingSearch,
  executeCommand,
  filteredCountries,
  go,
  lastRawTransportAtRef,
  lastSubmittedSearchRef,
  loadCountry,
  openAdjacentTab,
  openAirPlayCode,
  openAirPlaySettings,
  openSettingsPage,
  closeSettingsPage,
  openScreen,
  handleAlarmInput,
  handleGameInput,
  openAlarmForStation,
  openActiveAlarms,
  playAdjacent,
  playStation,
  player,
  playingStation,
  recallSearchHistory,
  moveExploreCursor,
  moveExploreCursorToCell,
  refreshAirPlayTargets,
  refreshProviderHealth,
  resetLearnedTransportKeys,
  repairMcpIntegrations,
  setAgentIntegrationEnabled,
  runSearch,
  saveLearnedTransportKey,
  screen,
  screenRef,
  settingsPageRef,
  searchQuery,
  selectedRef,
  selectedStationForInput,
  selectAirPlayDeviceAt,
  setCapturingTransportAction,
  setAirPlayCode,
  setCommandMode,
  setCommandText,
  setCountryFilter,
  setEditingCountryFilter,
  setEditingSearch,
  setMessage,
  setSearchQuery,
  setSelected,
  setShowDiagnostics,
  submitAirPlayCode,
  settingsRef,
  shutdown,
  stdin,
  toggleFavorite,
  toggleMute,
  togglePause,
  toggleSetting,
  toggleAgentSetting,
  toggleNearbyLocation,
  toggleDirectoryVoting,
  toggleRadioGarden,
  toggleSkipBrokenStreams,
  updateFromSettings
}: AppInputOptions): void {
  const reportInputError = useCallback((error: unknown) => {
    setMessage(sanitizeTerminalText(error instanceof Error ? error.message : String(error)) ?? 'Could not complete this action.');
  }, [setMessage]);
  const commitSelection = (next: number): void => {
    commitImmediateSelection(selectedRef, setSelected, next, currentItemCount(screenRef.current));
  };
  const moveSelection = (delta: number): void => {
    if (hasStationSelection(screenRef.current)) cancelPendingAutoSkip();
    commitSelection(selectedRef.current + delta);
  };

  useEffect(() => {
    const handleData = (data: Buffer | string) => {
      const screen = screenRef.current;
      const rawInput = String(data);
      if (capturingTransportAction) {
        if (rawInput === '\u001B') {
          setCapturingTransportAction(null);
          setMessage('Media key learning canceled.');
          return;
        }

        if (rawInput === '\u0003' || rawInput.length === 0) {
          return;
        }

        saveLearnedTransportKey(capturingTransportAction, rawInput);
        return;
      }

      const mouseEvents = parseTerminalMouseEvents(data);
      if (mouseEvents.length > 0) {
        const wheelDelta = wheelScrollDelta(mouseEvents);
        const click = primaryMousePress(mouseEvents);
        lastRawTransportAtRef.current = Date.now();
        if (wheelDelta !== 0 && shouldScrollSelectionWithWheel(screen, commandMode, editingCountryFilter)) {
          if (handleAlarmInput('', {scrollDelta: wheelDelta * 3})) return;
          moveSelection(wheelDelta * 3);
          return;
        }

        if (!commandMode && screen === 'explore' && click) {
          moveExploreCursorToCell(click.x, click.y);
        }
        return;
      }

      const action = mediaTransportActionForInput(rawInput, settingsRef.current.mediaKeys);
      if (
        isPlainPrintableInput(rawInput) &&
        (commandMode || (screen === 'search' && editingSearch) || ((screen === 'countries' || screen === 'map') && editingCountryFilter))
      ) {
        return;
      }

      if (action === 'previous') {
        lastRawTransportAtRef.current = Date.now();
        playAdjacent(-1);
      } else if (action === 'next') {
        lastRawTransportAtRef.current = Date.now();
        playAdjacent(1);
      } else if (action === 'playPause') {
        lastRawTransportAtRef.current = Date.now();
        togglePause();
      }
    };

    const onData = (data: Buffer | string) => {
      try { handleData(data); } catch (error) { reportInputError(error); }
    };

    stdin.on('data', onData);
    return () => {
      stdin.off('data', onData);
    };
  }, [
    cancelPendingAutoSkip,
    capturingTransportAction,
    commandMode,
    currentItemCount,
    editingCountryFilter,
    editingSearch,
    handleAlarmInput,
    lastRawTransportAtRef,
    playAdjacent,
    player,
    reportInputError,
    moveExploreCursorToCell,
    saveLearnedTransportKey,
    screen,
    screenRef,
    selectedRef,
    setCapturingTransportAction,
    setMessage,
    setSelected,
    settingsRef,
    stdin,
    togglePause
  ]);

  const handleInput = async (input: string, key: Key): Promise<void> => {
    const screen = screenRef.current;
    const settingsPage = settingsPageRef.current;
    if (key.ctrl && input === 'c') {
      confirmCtrlCExit();
      return;
    }

    if (!shouldHandleKeyboardEvent(key.eventType)) {
      // A game wants to know when a key comes up; nothing else does.
      if (screen === 'game') handleGameInput(input, key);
      return;
    }

    if (capturingTransportAction) {
      return;
    }

    // Suppress only the mouse/media event already handled by the raw listener.
    // Other keys in the same chunk (or immediately afterward) must still work.
    const editingPlainText = isPlainPrintableInput(input) && (
      commandMode || (screen === 'search' && editingSearch) || ((screen === 'countries' || screen === 'map') && editingCountryFilter)
    );
    if (!editingPlainText && Date.now() - lastRawTransportAtRef.current < 50 && isRawInputEcho(input, key, settingsRef.current)) {
      return;
    }

    if (commandMode) {
      if (key.return) {
        setCommandText('');
        setCommandMode(false);
        await executeCommand(commandText);
        return;
      }

      if (key.escape) {
        setCommandText('');
        setCommandMode(false);
        return;
      }

      if (key.tab) {
        // Complete the command name only while still typing it (no args yet).
        setCommandText(value => (/\s/.test(value) ? value : completeCommand(value, commandNamesForAirPlay(airPlaySupported))));
        return;
      }

      if (isEditableInput(input, key)) {
        setCommandText(value => applyTextInput(value, input, key));
      }

      return;
    }

    if (handleAlarmInput(input, key)) {
      return;
    }

    if (handleGameInput(input, key)) {
      return;
    }

    // An active text field owns ordinary keystrokes before app-wide shortcuts.
    // Dedicated modified shortcuts are handled here so plain query characters
    // never trigger actions or leave Search.
    if (screen === 'search' && editingSearch) {
      if (isSearchFavoriteShortcut(input, key)) {
        toggleFavorite(favoriteTarget(screen, selectedStationForInput(), playingStation));
        return;
      }

      if (key.return) {
        const inputStation = selectedStationForInput();
        if (inputStation && shouldTuneSearchResult(searchQuery, lastSubmittedSearchRef.current)) {
          await playStation(inputStation);
        } else {
          await runSearch();
        }
        return;
      }

      if (key.escape) {
        setEditingSearch(false);
        return;
      }

      const arrowAction = searchEditingArrowAction(key, currentItemCount('search') > 0);
      if (arrowAction) {
        if (arrowAction === 'history-older') {
          recallSearchHistory('older');
        } else if (arrowAction === 'history-newer') {
          recallSearchHistory('newer');
        } else if (arrowAction === 'select-previous') {
          moveSelection(-1);
        } else {
          moveSelection(1);
        }
        return;
      }

      if (isEditableInput(input, key)) {
        setSearchQuery(value => applyTextInput(value, input, key));
        setEditingSearch(true);
        return;
      }
    }

    const editingTextField = screen === 'airplay-code' || ((screen === 'countries' || screen === 'map') && editingCountryFilter);
    if (!editingTextField && (input === '!' || (input === 'A' && screen !== 'explore'))) {
      openActiveAlarms();
      return;
    }

    if (input === 'a' && ['stations', 'search', 'nearby', 'library', 'now-playing'].includes(screen)) {
      openAlarmForStation(favoriteTarget(screen, selectedStationForInput(), playingStation));
      return;
    }

    if (key.shift && key.leftArrow) {
      playAdjacent(-1);
      return;
    }

    if (key.shift && key.rightArrow) {
      playAdjacent(1);
      return;
    }

    if (key.tab) {
      openAdjacentTab(key.shift ? -1 : 1);
      return;
    }

    if (key.rightArrow) {
      openAdjacentTab(1);
      return;
    }

    if (key.leftArrow) {
      openAdjacentTab(-1);
      return;
    }

    if ((screen === 'countries' || screen === 'map') && editingCountryFilter) {
      if (key.return || key.escape) {
        setEditingCountryFilter(false);
        commitSelection(0);
        return;
      }

      if (isEditableInput(input, key)) {
        setCountryFilter(value => applyTextInput(value, input, key));
      }

      return;
    }

    if (screen === 'airplay-code') {
      if (key.return) {
        submitAirPlayCode(airPlayCode);
        return;
      }

      if (key.escape) {
        setAirPlayCode('');
        go('airplay-settings');
        return;
      }

      if (isEditableInput(input, key)) {
        setAirPlayCode(value => applyTextInput(value, input, key).slice(0, 64));
      }

      return;
    }

    if (screen === 'explore') {
      const exploreMove = exploreMoveForInput(input);
      if (exploreMove) {
        moveExploreCursor(exploreMove.direction, exploreMove.fast);
        return;
      }
    }

    if (input === 'q') {
      shutdown();
      return;
    }

    if (input === '?') {
      go(screen === 'help' ? 'home' : 'help');
      return;
    }

    if (input.startsWith(':')) {
      const seed = input.slice(1).replace(/[\r\n]+$/g, '');
      if (/[\r\n]/.test(input)) {
        await executeCommand(seed);
      } else {
        setCommandMode(true);
        setCommandText(seed);
      }
      return;
    }

    if (input === '+' || input === '=') {
      adjustVolume(5);
      return;
    }

    if (input === '-') {
      adjustVolume(-5);
      return;
    }

    if (input === 'm') {
      toggleMute();
      return;
    }

    if (input === ',' || input === '<') {
      playAdjacent(-1);
      return;
    }

    if (input === '.' || input === '>') {
      playAdjacent(1);
      return;
    }

    if (input === 't') {
      cycleDisplayColor();
      return;
    }

    if (input === 'v') {
      cycleReceiverStyle();
      return;
    }

    if (input === 'o') {
      cycleAudioOutput();
      return;
    }

    if (input === 'a' && screen === 'settings') {
      openAirPlaySettings();
      return;
    }

    if (input === 'c' && screen === 'airplay-settings' && canEnterAirPlayCode) {
      openAirPlayCode();
      return;
    }

    if (input === 'g' && screen === 'settings') {
      toggleRadioGarden();
      return;
    }

    if (shouldToggleNearbyLocationShortcut(input, screen)) {
      toggleNearbyLocation();
      return;
    }

    if (input === 'x' && screen === 'settings') {
      toggleSkipBrokenStreams();
      return;
    }

    if (input === 'r' && screen === 'airplay-settings') {
      refreshAirPlayTargets();
      return;
    }

    if (input === 'r') {
      refreshProviderHealth();
      setMessage('Provider health refreshed.');
      return;
    }

    if (input === 's' && screen === 'now-playing') {
      cycleSleepTimer();
      return;
    }

    if (input === 'd' && screen === 'now-playing') {
      setShowDiagnostics(value => !value);
      return;
    }

    if (input === ']') {
      moveSelection(10);
      return;
    }

    if (input === '[') {
      moveSelection(-10);
      return;
    }

    if (screen === 'home' && /^[0-9]$/.test(input)) {
      // Ten entries on a row of ten digit keys: 0 is the tenth.
      const menuIndex = (Number(input) + 9) % 10;
      commitSelection(menuIndex);
      const target = homeItems[menuIndex]?.screen;
      if (target) {
        openScreen(target);
      }
      return;
    }

    if ((input === 'b' || key.escape) && screen === 'airplay-settings') {
      go('settings');
      return;
    }

    if ((input === 'b' || key.escape) && screen === 'settings') {
      closeSettingsPage();
      return;
    }

    if (input === 'b' || key.escape) {
      if (screen === 'stations') {
        go('countries');
        return;
      }

      go('home');
      return;
    }

    if (input === '/') {
      if (screen === 'search') {
        setEditingSearch(true);
      }
      if (screen === 'countries' || screen === 'map') {
        setEditingCountryFilter(true);
      }
      return;
    }

    if (input === 'w' && screen === 'countries') {
      go('map');
      return;
    }

    if (input === 'w' && screen === 'map') {
      go('countries');
      return;
    }

    if (input === 'f') {
      toggleFavorite(favoriteTarget(screen, selectedStationForInput(), playingStation));
      return;
    }

    if (input === 'O') {
      await openStationHomepage(favoriteTarget(screen, selectedStationForInput(), playingStation));
      return;
    }

    if (input === 'y') {
      await copyStationUrl(favoriteTarget(screen, selectedStationForInput(), playingStation));
      return;
    }

    if (input === ' ') {
      togglePause();
      return;
    }

    if (input === 'n' && screen === 'now-playing') {
      playAdjacent(1);
      return;
    }

    if (input === 'p' && screen === 'now-playing') {
      playAdjacent(-1);
      return;
    }

    if (input === 'n') {
      moveSelection(1);
      return;
    }

    if (input === 'p') {
      moveSelection(-1);
      return;
    }

    if (key.downArrow) {
      moveSelection(1);
      return;
    }

    if (key.upArrow) {
      moveSelection(-1);
      return;
    }

    if (key.return) {
      if (screen === 'home') {
        const target = homeItems[selectedRef.current]?.screen;
        if (target) {
          openScreen(target);
        }
        return;
      }

      if (screen === 'countries') {
        const country = filteredCountries[selectedRef.current];
        if (country) {
          await loadCountry(country);
        }
        return;
      }

      if (screen === 'settings') {
        const item = settingsItemsForPage(settingsPage, airPlaySupported)[selectedRef.current];
        if (settingsPage === 'root') {
          const targetPage = settingsPageForRootItem(item);
          if (targetPage) {
            openSettingsPage(targetPage);
          }
          return;
        }
        if (item === 'Cycle display color') {
          cycleDisplayColor();
        } else if (item === 'Toggle Radio Garden experimental adapter') {
          toggleRadioGarden();
        } else if (item === 'Cycle receiver style') {
          cycleReceiverStyle();
        } else if (item === 'Toggle nearby location lookup') {
          toggleNearbyLocation();
        } else if (item === 'Share favorite votes with Radio Browser') {
          toggleDirectoryVoting();
        } else if (item === 'Audio output') {
          cycleAudioOutput();
        } else if (item === 'AirPlay receiver') {
          openAirPlaySettings();
        } else if (item === 'Volume up') {
          adjustVolume(5);
        } else if (item === 'Volume down') {
          adjustVolume(-5);
        } else if (item === 'Mute or unmute') {
          toggleMute();
        } else if (item === 'Toggle skip broken streams') {
          toggleSkipBrokenStreams();
        } else if (item === 'Resume last station on launch') {
          toggleSetting('resumeOnLaunch');
        } else if (item === 'Transparent background') {
          toggleSetting('transparentBackground');
        } else if (item === 'ASCII-safe display') {
          toggleSetting('asciiMode');
        } else if (item === 'Reduce motion') {
          toggleSetting('reduceMotion');
        } else if (item === 'Mouse and trackpad scrolling') {
          toggleSetting('mouseSupport');
        } else if (item === 'Automatically check for updates') {
          toggleSetting('automaticUpdateChecks');
        } else if (item === 'Allow local agent control') {
          await setAgentIntegrationEnabled();
        } else if (item === 'Install or repair MCP integrations') {
          await repairMcpIntegrations();
        } else if (item === 'Open TUI for agent playback') {
          toggleAgentSetting('openUiOnPlay');
        } else if (item === 'Show Now Playing for agent playback') {
          toggleAgentSetting('focusNowPlaying');
        } else if (item === 'Export preferences and library') {
          setCommandText('export ');
          setCommandMode(true);
        } else if (item === 'Restore preferences and library') {
          setCommandText('restore ');
          setCommandMode(true);
        } else if (item === 'Check for updates') {
          await updateFromSettings();
        } else if (item === 'Refresh provider health') {
          refreshProviderHealth();
          setMessage('Provider health refreshed.');
        } else if (item === 'Learn previous media key') {
          beginLearningTransportKey('previous');
        } else if (item === 'Learn play/pause media key') {
          beginLearningTransportKey('playPause');
        } else if (item === 'Learn next media key') {
          beginLearningTransportKey('next');
        } else if (item === 'Reset learned media keys') {
          resetLearnedTransportKeys();
        }
        return;
      }

      if (screen === 'airplay-settings') {
        selectAirPlayDeviceAt(selectedRef.current);
        return;
      }

      if (screen === 'map') {
        const country = filteredCountries[selectedRef.current];
        if (country) {
          await loadCountry(country);
        }
        return;
      }

      const inputStation = selectedStationForInput();
      if (inputStation) {
        await playStation(inputStation);
      }
    }
  };

  useInput((input, key) => {
    // Ink preserves non-escape text chunks for paste, including repeated Tab
    // bytes. Only a chunk consisting entirely of Tabs represents navigation.
    if (/^\t{2,}$/.test(input)) {
      for (let index = 0; index < input.length; index += 1) {
        void handleInput('', {...key, tab: true}).catch(reportInputError);
      }
      return;
    }
    void handleInput(input, key).catch(reportInputError);
  });
  // Keep bracketed paste on its own channel so pasted Tabs stay text. The
  // existing text/command handling still receives each complete pasted string.
  usePaste(input => {
    void handleInput(input, pasteInputKey).catch(reportInputError);
  });
}

const pasteInputKey: Key = {
  upArrow: false, downArrow: false, leftArrow: false, rightArrow: false,
  pageDown: false, pageUp: false, home: false, end: false,
  return: false, escape: false, ctrl: false, shift: false, tab: false,
  backspace: false, delete: false, meta: false,
  super: false, hyper: false, capsLock: false, numLock: false
};

function isRawInputEcho(input: string, key: Key, settings: AppSettings): boolean {
  return Boolean(
    mediaTransportActionForInput(input, settings.mediaKeys) ||
    mediaTransportActionForInput(`\u001B${input}`, settings.mediaKeys) ||
    ((key.shift || key.ctrl || key.meta) && (key.leftArrow || key.rightArrow)) ||
    /^\[<\d+;\d+;\d+[Mm]$/.test(input) ||
    input.startsWith('[M')
  );
}

function shouldScrollSelectionWithWheel(screen: Screen, commandMode: boolean, editingCountryFilter: boolean): boolean {
  if (commandMode || editingCountryFilter) {
    return false;
  }

  return [
    'home', 'countries', 'map', 'stations', 'search', 'nearby', 'explore',
    'library', 'settings', 'help', 'airplay-settings', 'alarms', 'alarm-editor', 'alarm-picker', 'alarm-ringing', 'games'
  ].includes(screen);
}

function hasStationSelection(screen: Screen): boolean {
  return ['stations', 'search', 'nearby', 'explore', 'library'].includes(screen);
}

function exploreMoveForInput(input: string): {direction: ExploreMoveDirection; fast: boolean} | null {
  const normalized = input.toLowerCase();
  if (normalized === 'w') {
    return {direction: 'up', fast: input === 'W'};
  }

  if (normalized === 's') {
    return {direction: 'down', fast: input === 'S'};
  }

  if (normalized === 'a') {
    return {direction: 'left', fast: input === 'A'};
  }

  if (normalized === 'd') {
    return {direction: 'right', fast: input === 'D'};
  }

  return null;
}
