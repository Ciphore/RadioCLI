import * as fs from 'node:fs';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {JsonLibraryStore} from './store.js';
import * as paths from '../platform/paths.js';
import {AlarmPowerGuardStore} from '../alarms/power-guard-store.js';
import {defaultReceiverStyle, receiverStyleNames, themeNames, type AlarmCreateInput, type Station} from '../types.js';

const roots: string[] = [];
const originalRadioCliHome = process.env.RADIOCLI_HOME;
const originalRadioAtlasHome = process.env.RADIO_ATLAS_HOME;
// Windows ACLs and a privileged POSIX user do not enforce these chmod fixtures.
const nativePermissions = process.platform !== 'win32' && process.getuid?.() !== 0;

vi.mock('node:fs', async importOriginal => ({...await importOriginal<typeof import('node:fs')>()}));
vi.mock('../platform/paths.js', async importOriginal => ({...await importOriginal<typeof import('../platform/paths.js')>()}));

describe('JsonLibraryStore', () => {
  it('merges unrelated nested preference edits from independent writers', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-settings-merge-')); roots.push(root);
    const path = join(root, 'library.json'); const a = new JsonLibraryStore(path); const b = new JsonLibraryStore(path);
    a.updateSettings({agentControl: {...a.settings().agentControl!, openUiOnPlay: false}});
    b.updateSettings({agentControl: {...b.settings().agentControl!, focusNowPlaying: false}});
    expect(new JsonLibraryStore(path).settings().agentControl).toMatchObject({openUiOnPlay: false, focusNowPlaying: false});
  });

  it.each([
    ['theme.json', {version: 1, libraryTheme: 'green'}],
    ['receiver-v2.json', {version: 1, libraryReceiverStyle: 'ultracode'}]
  ])('recovers only the known missing-field %s sidecar without losing the library', (suffix, preference) => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-preference-recovery-')); roots.push(root);
    const file = join(root, 'library.json'); const store = new JsonLibraryStore(file);
    store.toggleFavorite({id: 'saved', provider: 'playlist', name: 'Saved', tags: []});
    writeFileSync(`${file}.${suffix}`, JSON.stringify(preference));
    const reopened = new JsonLibraryStore(file);
    expect(reopened.snapshot().favorites[0]?.name).toBe('Saved');
    expect(existsSync(`${file}.${suffix}`)).toBe(false);
    expect(new JsonLibraryStore(file).settings().theme).toBe('green');
  });

  it('preserves omitted settings and rejects invalid merged preferences before writing', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-settings-patch-')); roots.push(root);
    const file = join(root, 'library.json'); const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'ruby'});
    store.updateSettings({theme: undefined, receiverStyle: 'fire'});
    expect(new JsonLibraryStore(file).settings()).toMatchObject({theme: 'ruby', receiverStyle: 'fire'});
    const bytes = readFileSync(file, 'utf8');
    expect(() => store.updateSettings({theme: 'invalid' as never})).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(bytes);
    expect(existsSync(`${file}.theme.json`)).toBe(false);
  });

  it('keeps overlapping alarm and ordinary listening sessions independent', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-owned-history-')); roots.push(root);
    const store = new JsonLibraryStore(join(root, 'library.json'));
    const station: Station = {id: 'a', provider: 'playlist', name: 'A', tags: []};
    const at = new Date('2030-01-01T00:00:00Z');
    store.startListeningSession(station, at, 'alarm-a');
    store.startListeningSession(station, at, 'alarm-b');
    store.startListeningSession(station, at);
    store.checkpointActiveListeningSession(new Date(at.getTime() + 60_000), 'alarm-a');
    store.finishActiveListeningSession(new Date(at.getTime() + 120_000), 'alarm-b');
    const sessions = store.snapshot().activity.sessions;
    expect(sessions.find(session => session.owner === 'alarm-a')?.listenedSeconds).toBe(60);
    expect(sessions.find(session => session.owner === 'alarm-a')?.endedAt).toBeUndefined();
    expect(sessions.find(session => session.owner === 'alarm-b')).toMatchObject({listenedSeconds: 120, endedAt: expect.any(String)});
    expect(sessions.find(session => !session.owner)?.listenedSeconds).toBe(0);
    expect(sessions.find(session => !session.owner)?.endedAt).toBeUndefined();
    expect(new JsonLibraryStore(store.filePath).snapshot().activity.sessions).toEqual(sessions);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const root of roots.splice(0)) {
      rmSync(root, {recursive: true, force: true});
    }

    restoreEnv('RADIOCLI_HOME', originalRadioCliHome);
    restoreEnv('RADIO_ATLAS_HOME', originalRadioAtlasHome);
  });

  it('enables nearby location lookup by default for new stores', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');

    const settings = new JsonLibraryStore(file).snapshot().settings;
    expect(settings.enableNearbyLocation).toBe(true);
    expect(settings.mouseSupport).toBe(true);
    expect(settings.agentControl?.openUiOnPlay).toBe(true);
    expect(new JsonLibraryStore(file).snapshot().alarms).toEqual([]);
  });

  it('migrates legacy libraries without alarms to an empty alarm collection', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(file, JSON.stringify({settings: {theme: 'amber'}}), 'utf8');

    expect(new JsonLibraryStore(file).snapshot().alarms).toEqual([]);
  });

  it('creates, updates, toggles, records, snoozes, lists, and removes alarms', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file, {
      idGenerator: () => 'alarm-id',
      now: () => new Date('2026-08-22T12:00:00.000Z')
    });

    const created = store.addAlarm(exampleAlarm());
    expect(created.id).toBe('alarm-id');
    expect(created.createdAt).toBe('2026-08-22T12:00:00.000Z');
    expect(store.getAlarm('alarm-id')?.label).toBe('Morning radio');
    expect(store.listAlarms()).toHaveLength(1);

    store.updateAlarm('alarm-id', {label: 'Workday wake-up', playback: {...created.playback, volume: 41}});
    expect(store.getAlarm('alarm-id')).toMatchObject({label: 'Workday wake-up', playback: {volume: 41}});
    store.toggleAlarm('alarm-id', false);
    expect(store.getAlarm('alarm-id')?.enabled).toBe(false);

    store.snoozeAlarm('alarm-id', new Date('2026-08-22T12:10:00.000Z'));
    expect(store.getAlarm('alarm-id')?.nextOverride?.at).toBe('2026-08-22T12:10:00.000Z');
    store.recordAlarmOutcome('alarm-id', {
      status: 'played',
      scheduledAt: '2026-08-22T12:10:00.000Z',
      firedAt: '2026-08-22T12:10:01.000Z',
      finishedAt: '2026-08-22T12:40:00.000Z',
      message: 'Completed normally'
    });
    expect(store.getAlarm('alarm-id')?.lastRun).toMatchObject({status: 'played', message: 'Completed normally'});
    expect(store.getAlarm('alarm-id')?.nextOverride).toBeUndefined();

    expect(store.removeAlarm('alarm-id')).toBe(true);
    expect(store.removeAlarm('missing')).toBe(false);
    expect(new JsonLibraryStore(file).snapshot().alarms).toEqual([]);
  });

  it('merges independent alarm writers, including deletion', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const initial = new JsonLibraryStore(file, {idGenerator: () => 'shared'});
    initial.addAlarm(exampleAlarm());

    const first = new JsonLibraryStore(file, {idGenerator: () => 'first'});
    const second = new JsonLibraryStore(file, {idGenerator: () => 'second'});
    first.addAlarm({...exampleAlarm(), label: 'First writer'});
    second.addAlarm({...exampleAlarm(), label: 'Second writer'});
    expect(new JsonLibraryStore(file).snapshot().alarms.map(alarm => alarm.id).sort())
      .toEqual(['first', 'second', 'shared']);

    const updater = new JsonLibraryStore(file);
    const remover = new JsonLibraryStore(file);
    updater.updateAlarm('shared', {label: 'Changed concurrently'});
    remover.removeAlarm('shared');

    expect(new JsonLibraryStore(file).snapshot().alarms.map(alarm => alarm.id).sort())
      .toEqual(['first', 'second']);
  });

  it('records a stale runner outcome without overwriting newer TUI edits', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    new JsonLibraryStore(file, {idGenerator: () => 'shared'}).addAlarm(exampleAlarm());
    const runner = new JsonLibraryStore(file, {now: () => new Date('2026-08-24T13:30:00.000Z')});
    const tui = new JsonLibraryStore(file, {now: () => new Date('2026-08-24T13:05:00.000Z')});

    tui.updateAlarm('shared', {
      label: 'Edited in TUI',
      playback: {...exampleAlarm().playback, volume: 62}
    });
    runner.recordAlarmOutcome('shared', {
      status: 'played',
      scheduledAt: '2026-08-24T13:00:00.000Z',
      firedAt: '2026-08-24T13:00:01.000Z',
      finishedAt: '2026-08-24T13:30:00.000Z'
    });

    expect(new JsonLibraryStore(file).getAlarm('shared')).toMatchObject({
      label: 'Edited in TUI',
      playback: {volume: 62},
      lastRun: {status: 'played'}
    });
  });

  it('does not resurrect an alarm deleted while a stale runner was active', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    new JsonLibraryStore(file, {idGenerator: () => 'shared'}).addAlarm(exampleAlarm());
    const runner = new JsonLibraryStore(file);
    const tui = new JsonLibraryStore(file);
    tui.removeAlarm('shared');

    expect(() => runner.recordAlarmOutcome('shared', {
      status: 'failed',
      scheduledAt: '2026-08-24T13:00:00.000Z',
      message: 'Stream failed'
    })).toThrow(/not found/i);
    expect(() => runner.snoozeAlarm('shared', new Date(Date.now() + 60_000))).toThrow(/not found/i);
    expect(new JsonLibraryStore(file).snapshot().alarms).toEqual([]);
  });

  it('rechecks generated alarm IDs under the store lock and retries collisions', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const first = new JsonLibraryStore(file, {idGenerator: () => 'collision'});
    const generated = ['collision', 'second-id'];
    const second = new JsonLibraryStore(file, {idGenerator: () => generated.shift() ?? 'second-id'});

    first.addAlarm(exampleAlarm());
    expect(second.addAlarm({...exampleAlarm(), label: 'Second'}).id).toBe('second-id');
    expect(new JsonLibraryStore(file).snapshot().alarms.map(alarm => alarm.id).sort())
      .toEqual(['collision', 'second-id']);
  });

  it('round-trips alarm definitions, history, and snooze through backup v1', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const sourceFile = join(root, 'source.json');
    const destinationFile = join(root, 'destination.json');
    const backupFile = join(root, 'alarms-backup.json');
    const guardFile = join(root, 'runtime', 'alarm-power-guards.json');
    const source = new JsonLibraryStore(sourceFile, {
      idGenerator: () => 'portable-alarm',
      now: () => new Date('2026-08-24T13:00:00.000Z')
    });
    source.addAlarm(exampleAlarm());
    source.snoozeAlarm('portable-alarm', new Date('2026-08-24T13:10:00.000Z'));
    source.recordAlarmOutcome('portable-alarm', {
      status: 'failed',
      scheduledAt: '2026-08-21T13:00:00.000Z',
      firedAt: '2026-08-21T13:00:05.000Z',
      finishedAt: '2026-08-21T13:00:06.000Z',
      message: 'Stream unavailable'
    }, {clearNextOverride: false});
    new AlarmPowerGuardStore(guardFile).request('portable-alarm', '2026-08-24T13:00:00.000Z');
    source.exportBackup(backupFile);

    const imported = new JsonLibraryStore(destinationFile).importBackup(backupFile).state;
    expect(imported.alarms).toHaveLength(1);
    expect(imported.alarms[0]).toMatchObject({
      id: 'portable-alarm',
      lastRun: {status: 'failed', message: 'Stream unavailable'},
      nextOverride: {at: '2026-08-24T13:10:00.000Z'}
    });
    expect(new AlarmPowerGuardStore(guardFile).get('portable-alarm')?.status).toBe('requested');
    expect(JSON.stringify(JSON.parse(readFileSync(backupFile, 'utf8')))).not.toMatch(/powerGuard|processId|ipc/i);
  });

  it('rejects malformed alarm time, timezone, and weekdays without writing', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);

    expect(() => store.addAlarm({...exampleAlarm(), schedule: {
      type: 'recurring', time: '25:00', weekdays: [1], timezone: 'UTC'
    }})).toThrow(/time/i);
    expect(() => store.addAlarm({...exampleAlarm(), schedule: {
      type: 'recurring', time: '06:00', weekdays: [1], timezone: 'Mars/Olympus_Mons'
    }})).toThrow(/timezone/i);
    expect(() => store.addAlarm({...exampleAlarm(), schedule: {
      type: 'recurring', time: '06:00', weekdays: [] as never, timezone: 'UTC'
    }})).toThrow(/weekday/i);
    expect(store.snapshot().alarms).toEqual([]);
  });

  it('rejects snoozing at or before the current time', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file, {
      idGenerator: () => 'alarm-id',
      now: () => new Date('2026-08-24T13:00:00.000Z')
    });
    store.addAlarm(exampleAlarm());

    expect(() => store.snoozeAlarm('alarm-id', new Date('2026-08-24T13:00:00.000Z'))).toThrow(/future/i);
    expect(() => store.snoozeAlarm('alarm-id', new Date('2026-08-24T12:59:59.000Z'))).toThrow(/future/i);
    expect(store.getAlarm('alarm-id')?.nextOverride).toBeUndefined();
  });

  it('normalizes alarm time, weekdays, and timezone when reading legacy data', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const seed = new JsonLibraryStore(file, {idGenerator: () => 'normalized'});
    seed.addAlarm(exampleAlarm());
    const raw = JSON.parse(readFileSync(file, 'utf8')) as {alarms: Array<Record<string, unknown>>};
    raw.alarms[0] = {
      ...raw.alarms[0],
      schedule: {type: 'recurring', time: '6:00', weekdays: [5, 1, 1], timezone: 'US/Pacific'}
    };
    writeFileSync(file, JSON.stringify(raw), 'utf8');

    expect(new JsonLibraryStore(file).snapshot().alarms[0]?.schedule).toEqual({
      type: 'recurring', time: '06:00', weekdays: [1, 5], timezone: 'America/Los_Angeles'
    });
  });

  it('rejects backup imports containing duplicate alarm IDs', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const backupFile = join(root, 'duplicate.json');
    const store = new JsonLibraryStore(file, {idGenerator: () => 'kept'});
    store.addAlarm(exampleAlarm());
    store.exportBackup(backupFile);
    const backup = JSON.parse(readFileSync(backupFile, 'utf8')) as {library: {alarms: unknown[]}};
    backup.library.alarms.push(structuredClone(backup.library.alarms[0]));
    writeFileSync(backupFile, JSON.stringify(backup), 'utf8');

    expect(() => store.importBackup(backupFile)).toThrow(/duplicate alarm id/i);
    expect(store.snapshot().alarms.map(alarm => alarm.id)).toEqual(['kept']);
  });

  it('accepts 500 alarms but rejects a 501st on import and create without data loss', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const sourceFile = join(root, 'source.json');
    const destinationFile = join(root, 'destination.json');
    const backupFile = join(root, 'maximum.json');
    const source = new JsonLibraryStore(sourceFile, {idGenerator: () => 'template'});
    source.addAlarm(exampleAlarm());
    source.exportBackup(backupFile);
    const backup = JSON.parse(readFileSync(backupFile, 'utf8')) as {library: {alarms: Array<Record<string, unknown>>}};
    const template = backup.library.alarms[0] ?? {};
    backup.library.alarms = Array.from({length: 500}, (_, index) => ({...template, id: `alarm-${index}`}));
    writeFileSync(backupFile, JSON.stringify(backup), 'utf8');

    const destination = new JsonLibraryStore(destinationFile, {idGenerator: () => 'alarm-500'});
    expect(destination.importBackup(backupFile).state.alarms).toHaveLength(500);
    expect(() => destination.addAlarm(exampleAlarm())).toThrow(/500/);
    expect(destination.snapshot().alarms).toHaveLength(500);

    backup.library.alarms.push({...template, id: 'alarm-500'});
    writeFileSync(backupFile, JSON.stringify(backup), 'utf8');
    expect(() => destination.importBackup(backupFile)).toThrow(/500/);
    expect(new JsonLibraryStore(destinationFile).snapshot().alarms).toHaveLength(500);
  });

  it('persists recents, favorites, and settings', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const station: Station = {
      id: 'station-1',
      provider: 'radio-browser',
      name: 'Test FM',
      tags: ['test']
    };

    const store = new JsonLibraryStore(file);
    store.addRecent(station);
    store.startListeningSession(station, new Date('2026-05-24T12:00:00.000Z'));
    store.finishActiveListeningSession(new Date('2026-05-24T12:05:00.000Z'));
    store.toggleFavorite(station);
    store.addImported([{...station, id: 'custom-1', provider: 'playlist', streamUrl: 'https://example.com/live'}]);
    const activeSession = store.updateSettings({
      theme: 'amber',
      receiverStyle: 'mesh',
      preferredBackend: 'airplay',
      preferredAirPlayDevice: '5CAAFD0046D4@Office',
      mediaKeys: {previous: ['prev'], playPause: ['pause'], next: ['next']}
    });
    expect(activeSession.settings.preferredBackend).toBe('airplay');

    const reloaded = new JsonLibraryStore(file).snapshot();
    expect(reloaded.recent[0]?.station.name).toBe('Test FM');
    expect(reloaded.activity.sessions[0]?.listenedSeconds).toBe(300);
    expect(reloaded.favorites[0]?.id).toBe('station-1');
    expect(reloaded.imported[0]?.id).toBe('custom-1');
    expect(reloaded.settings.theme).toBe('amber');
    expect(reloaded.settings.receiverStyle).toBe('mesh');
    expect(reloaded.settings.receiverStyleVersion).toBe(2);
    expect(reloaded.settings.preferredBackend).toBe('auto');
    expect(reloaded.settings.preferredAirPlayDevice).toBe('5CAAFD0046D4@Office');
    expect(reloaded.settings.mediaKeys.next).toEqual(['next']);
    expect(reloaded.settings.automaticUpdateChecks).toBe(true);
  });

  it('places newly imported stations before older imports', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-import-order-'));
    roots.push(root);
    const store = new JsonLibraryStore(join(root, 'library.json'));
    const custom = (id: string): Station => ({
      id,
      provider: 'playlist',
      name: id,
      tags: ['custom'],
      streamUrl: `https://example.com/${id}`
    });

    store.addImported([custom('older')]);
    store.addImported([custom('newest'), custom('second-newest')]);
    expect(store.snapshot().imported.map(item => item.id)).toEqual(['newest', 'second-newest', 'older']);

    store.addImported([custom('older')]);
    expect(store.snapshot().imported.map(item => item.id)).toEqual(['older', 'newest', 'second-newest']);
  });

  it('persists the automatic update check preference', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');

    const store = new JsonLibraryStore(file);
    store.updateSettings({automaticUpdateChecks: false});

    expect(new JsonLibraryStore(file).snapshot().settings.automaticUpdateChecks).toBe(false);
  });

  it('recovers interrupted listening at the last heartbeat instead of the next launch', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const firstStation: Station = {id: 'first', provider: 'radio-browser', name: 'First FM', tags: []};
    const nextStation: Station = {id: 'next', provider: 'radio-browser', name: 'Next FM', tags: []};
    const store = new JsonLibraryStore(file);

    store.startListeningSession(firstStation, new Date('2026-08-09T12:00:00.000Z'));
    store.checkpointActiveListeningSession(new Date('2026-08-09T12:04:00.000Z'));
    store.startListeningSession(nextStation, new Date('2026-08-09T20:00:00.000Z'));

    const recovered = store.snapshot().activity.sessions[1];
    expect(recovered?.endedAt).toBe('2026-08-09T12:04:00.000Z');
    expect(recovered?.lastActiveAt).toBe('2026-08-09T12:04:00.000Z');
    expect(recovered?.listenedSeconds).toBe(240);
  });

  it('exports and restores the complete preferences and library backup', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const backupFile = join(root, 'portable-backup.json');
    const station: Station = {id: 'favorite', provider: 'radio-browser', name: 'Favorite FM', tags: ['jazz']};
    const store = new JsonLibraryStore(file);

    store.toggleFavorite(station);
    store.addRecent(station);
    store.addImported([{...station, id: 'custom', provider: 'playlist', streamUrl: 'https://example.com/live'}]);
    store.recordTrack(station, 'Artist - Track');
    store.addSearch('late night jazz');
    store.startListeningSession(station, new Date('2026-07-20T20:00:00.000Z'));
    store.finishActiveListeningSession(new Date('2026-07-20T20:05:00.000Z'));
    store.updateSettings({theme: 'ruby', receiverStyle: 'manhattan-harbor', volume: 42});

    expect(() => store.exportBackup(`${file}.lock`)).toThrow(/active RadioCLI library/);
    expect(store.exportBackup(backupFile)).toBe(backupFile);
    expect(() => store.exportBackup(backupFile)).toThrow(/already exists/);
    expect(JSON.parse(readFileSync(backupFile, 'utf8'))).toMatchObject({
      format: 'radiocli-backup',
      version: 1,
      library: {settings: {theme: 'ruby', receiverStyle: 'manhattan-harbor', volume: 42}}
    });

    store.toggleFavorite(station);
    store.updateSettings({theme: 'green', volume: 70});
    const imported = store.importBackup(backupFile);

    expect(imported.state.favorites.map(item => item.id)).toContain('favorite');
    expect(imported.state.imported.map(item => item.id)).toContain('custom');
    expect(imported.state.trackHistory[0]?.title).toBe('Artist - Track');
    expect(imported.state.searchHistory).toContain('late night jazz');
    expect(imported.state.activity.sessions[0]?.listenedSeconds).toBe(300);
    expect(imported.state.settings).toMatchObject({theme: 'ruby', receiverStyle: 'manhattan-harbor', volume: 42});
    expect(imported.safetyBackupPath && existsSync(imported.safetyBackupPath)).toBe(true);
    expect(new JsonLibraryStore(file).snapshot().favorites.map(item => item.id)).toContain('favorite');
  });

  it('backs up the latest concurrent library before replacing it on restore', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli restore café '));
    roots.push(root);
    const file = join(root, 'library.json');
    const backupFile = join(root, 'portable backup.json');
    const restoring = new JsonLibraryStore(file);
    restoring.updateSettings({theme: 'ruby'});
    restoring.exportBackup(backupFile);

    const writer = new JsonLibraryStore(file);
    const station: Station = {id: 'new-favorite', provider: 'radio-browser', name: 'New Favorite', tags: []};
    writer.toggleFavorite(station);
    writer.savePreset('new', station);
    writer.updateSettings({theme: 'amber', receiverStyle: 'mesh'});

    const result = restoring.importBackup(backupFile);
    const safety = new JsonLibraryStore(result.safetyBackupPath!).snapshot();
    expect(safety.favorites.map(item => item.id)).toEqual(['new-favorite']);
    expect(safety.presets?.[0]?.station.id).toBe('new-favorite');
    expect(safety.settings).toMatchObject({theme: 'amber', receiverStyle: 'mesh'});
    expect(result.state.favorites).toEqual([]);
    expect(result.state.settings.theme).toBe('ruby');
    expect(new JsonLibraryStore(file).snapshot().settings.theme).toBe('ruby');
  });

  it('rejects invalid imports without replacing the current library', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const backupFile = join(root, 'invalid-backup.json');
    const station: Station = {id: 'kept', provider: 'radio-browser', name: 'Keep FM', tags: []};
    const store = new JsonLibraryStore(file);
    store.toggleFavorite(station);
    writeFileSync(backupFile, JSON.stringify({not: 'a RadioCLI backup'}), 'utf8');

    expect(() => store.importBackup(backupFile)).toThrow();
    expect(store.snapshot().favorites.map(item => item.id)).toEqual(['kept']);
    expect(new JsonLibraryStore(file).snapshot().favorites.map(item => item.id)).toEqual(['kept']);
  });

  it('merges independent writers without losing library or setting changes', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const first = new JsonLibraryStore(file);
    const second = new JsonLibraryStore(file);
    const jazz: Station = {id: 'jazz', provider: 'radio-browser', name: 'Jazz FM', tags: []};
    const news: Station = {id: 'news', provider: 'radio-browser', name: 'News FM', tags: []};

    first.toggleFavorite(jazz);
    second.toggleFavorite(news);
    first.updateSettings({theme: 'amber'});
    second.updateSettings({volume: 35});

    const merged = new JsonLibraryStore(file).snapshot();
    expect(merged.favorites.map(station => station.id).sort()).toEqual(['jazz', 'news']);
    expect(merged.settings.theme).toBe('amber');
    expect(merged.settings.volume).toBe(35);
  });

  it('preserves saved alarms when agent-control settings are enabled or disabled', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file, {idGenerator: () => 'kept-alarm'});
    store.addAlarm(exampleAlarm());

    store.updateSettings({agentControl: {...store.snapshot().settings.agentControl!, enabled: true}});
    store.updateSettings({agentControl: {...store.snapshot().settings.agentControl!, enabled: false}});

    expect(new JsonLibraryStore(file).listAlarms().map(alarm => alarm.id)).toEqual(['kept-alarm']);
  });

  it('records track history per station, deduping consecutive repeats, and persists it', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const station: Station = {id: 'station-1', provider: 'radio-browser', name: 'Test FM', tags: []};
    const other: Station = {id: 'station-2', provider: 'radio-browser', name: 'Other FM', tags: []};

    const store = new JsonLibraryStore(file);
    store.recordTrack(station, 'Artist - Song One');
    store.recordTrack(station, 'Artist - Song One');
    store.recordTrack(station, '   ');
    store.recordTrack(other, 'Different - Track');
    const latest = store.recordTrack(station, 'Artist - Song Two');

    expect(latest.trackHistory.map(track => track.title)).toEqual([
      'Artist - Song Two',
      'Different - Track',
      'Artist - Song One'
    ]);

    const reloaded = new JsonLibraryStore(file).snapshot();
    expect(reloaded.trackHistory).toHaveLength(3);
    expect(reloaded.trackHistory[0]?.stationName).toBe('Test FM');
  });

  it('records search history newest-first, deduped and capped', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');

    const store = new JsonLibraryStore(file);
    store.addSearch('jazz');
    store.addSearch('   ');
    store.addSearch('tokyo');
    const latest = store.addSearch('jazz');

    expect(latest.searchHistory).toEqual(['jazz', 'tokyo']);
    expect(new JsonLibraryStore(file).snapshot().searchHistory).toEqual(['jazz', 'tokyo']);
  });

  it('treats AirPlay as a session output and restarts on automatic local playback', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(
      file,
      JSON.stringify({
        recent: [],
        favorites: [],
        imported: [],
        activity: {sessions: []},
        settings: {
          theme: 'ruby',
          receiverStyle: 'mesh',
          receiverStyleVersion: 2,
          volume: 70,
          enableRadioGarden: false,
          enableNearbyLocation: false,
          preferredBackend: 'airplay',
          preferredAirPlayDevice: '5CAAFD0046D4@Office',
          tuneTimeoutSeconds: 12,
          skipBrokenStreams: true
        }
      }),
      'utf8'
    );

    const state = new JsonLibraryStore(file).snapshot();

    expect(state.settings.preferredBackend).toBe('auto');
    expect(state.settings.preferredAirPlayDevice).toBe('5CAAFD0046D4@Office');
  });

  it('backs up corrupt store files before resetting', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(file, '{not json', 'utf8');
    const store = new JsonLibraryStore(file);
    expect(store.snapshot().settings.theme).toBe('green');
    expect(store.snapshot().settings.receiverStyle).toBe(defaultReceiverStyle);
    expect(store.snapshot().activity.sessions).toEqual([]);
    const backup = readdirSync(root).find(name => name.startsWith('library.json.bad-'));
    expect(backup).toBeDefined();
    expect(readFileSync(join(root, backup!), 'utf8')).toBe('{not json');
  });

  it('preserves an intact library with a receiver style from a newer build', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-newer-style-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    const station: Station = {id: 'retained', provider: 'playlist', name: 'Retained station', tags: []};
    store.toggleFavorite(station);
    const saved = store.snapshot();
    const contents = JSON.stringify({...saved, settings: {...saved.settings, receiverStyle: 'future-scene'}});
    writeFileSync(file, contents);

    expect(() => store.snapshot()).toThrow(/Restart RadioCLI and its MCP clients/);
    expect(() => new JsonLibraryStore(file)).toThrow(/receiver style this process does not support/);
    expect(readFileSync(file, 'utf8')).toBe(contents);
    expect(readdirSync(root).filter(name => name.startsWith('library.json.bad-'))).toEqual([]);
  });

  it.skipIf(!nativePermissions)('keeps a readable library usable in a read-only directory and preserves it after a failed commit', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli library café '));
    roots.push(root);
    const file = join(root, '音楽 library.json');
    const original = JSON.stringify({settings: {theme: 'amber'}});
    writeFileSync(file, original);
    chmodSync(root, 0o500);
    try {
      const store = new JsonLibraryStore(file);
      const before = store.snapshot();
      expect(before.settings.theme).toBe('amber');
      expect(() => store.updateSettings({theme: 'ruby'})).toThrow(/RADIOCLI_HOME.*writable/i);
      expect(store.snapshot()).toEqual(before);
      expect(readFileSync(file, 'utf8')).toBe(original);
      expect(readdirSync(root)).toEqual(['音楽 library.json']);
    } finally {
      chmodSync(root, 0o700);
    }
  });

  it.skipIf(!nativePermissions)('does not replace a read-only library through an otherwise writable directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli readonly café '));
    roots.push(root);
    const file = join(root, 'library.json');
    const original = JSON.stringify({settings: {theme: 'amber'}});
    writeFileSync(file, original);
    chmodSync(file, 0o400);
    try {
      const store = new JsonLibraryStore(file);
      const before = store.snapshot();
      expect(() => store.updateSettings({theme: 'ruby'})).toThrow(/RADIOCLI_HOME.*writable/i);
      expect(store.snapshot()).toEqual(before);
      expect(readFileSync(file, 'utf8')).toBe(original);
      expect(readdirSync(root)).toEqual(['library.json']);
    } finally {
      chmodSync(file, 0o600);
    }
  });

  it.skipIf(!nativePermissions)('does not rename an unreadable intact library as corrupt or return empty defaults', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli unreadable café '));
    roots.push(root);
    const file = join(root, 'private library.json');
    const original = JSON.stringify({settings: {theme: 'amber'}});
    writeFileSync(file, original);
    chmodSync(file, 0);
    try {
      let failure: unknown;
      try { new JsonLibraryStore(file); } catch (error) { failure = error; }
      expect(failure).toMatchObject({code: 'EACCES', cause: {code: 'EACCES'}});
      expect((failure as Error).message).toMatch(/read.*RADIOCLI_HOME.*writable/i);
      expect((failure as Error).message).not.toContain(root);
      expect(readdirSync(root)).toEqual(['private library.json']);
    } finally {
      chmodSync(file, 0o600);
    }
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it.skipIf(!nativePermissions)('does not interpret an inaccessible ancestor as an absent library', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli inaccessible café '));
    roots.push(root);
    const parent = join(root, 'private');
    const file = join(parent, 'library.json');
    mkdirSync(parent);
    writeFileSync(file, '{"settings":{"theme":"amber"}}');
    chmodSync(parent, 0);
    try {
      expect(() => new JsonLibraryStore(file)).toThrow(/read.*RADIOCLI_HOME.*writable/i);
    } finally {
      chmodSync(parent, 0o700);
    }
    expect(readFileSync(file, 'utf8')).toBe('{"settings":{"theme":"amber"}}');
    expect(readdirSync(parent)).toEqual(['library.json']);
  });

  it.skipIf(!nativePermissions)('does not switch to an older library when the preferred directory is inaccessible', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli migration café '));
    roots.push(root);
    const parent = join(root, 'current data');
    const file = join(parent, 'library.json');
    const legacy = join(root, 'legacy.json');
    mkdirSync(parent);
    writeFileSync(file, '{"settings":{"theme":"ruby"}}');
    writeFileSync(legacy, '{"settings":{"theme":"amber"}}');
    vi.spyOn(paths, 'platformPaths').mockReturnValue({...paths.platformPaths(), library: file, legacyLibrary: legacy});
    chmodSync(parent, 0);
    try {
      expect(() => new JsonLibraryStore()).toThrow(/read.*RADIOCLI_HOME.*writable/i);
    } finally {
      chmodSync(parent, 0o700);
    }
    expect(readFileSync(file, 'utf8')).toBe('{"settings":{"theme":"ruby"}}');
    expect(readFileSync(legacy, 'utf8')).toBe('{"settings":{"theme":"amber"}}');
  });

  it.skipIf(!nativePermissions)('preserves corrupt data when a backup cannot be written', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli corrupt café '));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(file, '{not json');
    chmodSync(root, 0o500);
    try {
      expect(() => new JsonLibraryStore(file)).toThrow(/corrupt.*RADIOCLI_HOME.*writable/i);
      expect(readFileSync(file, 'utf8')).toBe('{not json');
      expect(readdirSync(root)).toEqual(['library.json']);
    } finally {
      chmodSync(root, 0o700);
    }
  });

  it('retains I/O failure details without classifying the library as corrupt', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(file, '{"settings":{"theme":"amber"}}');
    const failure = Object.assign(new Error(`disk failure at ${file}`), {code: 'EIO'});
    vi.spyOn(fs, 'readFileSync').mockImplementationOnce(() => { throw failure; });

    let reported: unknown;
    try { new JsonLibraryStore(file); } catch (error) { reported = error; }
    expect(reported).toMatchObject({code: 'EIO', cause: failure});
    expect((reported as Error).message).not.toContain(file);
    expect(readFileSync(file, 'utf8')).toBe('{"settings":{"theme":"amber"}}');
    expect(readdirSync(root)).toEqual(['library.json']);
  });

  it('preserves committed data and the original write failure when temporary and lock cleanup also fail', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'amber'});
    const before = store.snapshot();
    const original = readFileSync(file, 'utf8');
    const failure = Object.assign(new Error(`rename failed at ${file}`), {code: 'ENOSPC'});
    const cleanup = Object.assign(new Error('cleanup failed'), {code: 'EACCES'});
    vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => { throw failure; });
    vi.spyOn(fs, 'rmSync').mockImplementation(() => { throw cleanup; });

    let reported: unknown;
    try { store.updateSettings({theme: 'ruby'}); } catch (error) { reported = error; }
    expect(reported).toMatchObject({code: 'ENOSPC', cause: failure});
    expect((reported as Error).message).toMatch(/RADIOCLI_HOME.*writable/i);
    expect((reported as Error).message).not.toContain(file);
    expect(store.snapshot()).toEqual(before);
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('reports a busy library without revealing the private path or changing state', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli busy café '));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'amber'});
    const before = store.snapshot();
    const original = readFileSync(file, 'utf8');
    mkdirSync(`${file}.lock`);

    let reported: unknown;
    try { store.updateSettings({theme: 'ruby'}); } catch (error) { reported = error; }
    expect((reported as Error).message).toMatch(/busy/i);
    expect((reported as Error).message).not.toContain(root);
    expect(store.snapshot()).toEqual(before);
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('preserves the library if setting private temporary-file permissions fails', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'amber'});
    const before = store.snapshot();
    const original = readFileSync(file, 'utf8');
    const failure = Object.assign(new Error('chmod failed'), {code: 'EPERM'});
    const chmod = vi.spyOn(fs, 'chmodSync').mockImplementationOnce(() => { throw failure; });

    if (process.platform === 'win32') {
      store.updateSettings({theme: 'ruby'});
      expect(chmod).not.toHaveBeenCalled();
      expect(new JsonLibraryStore(file).snapshot().settings.theme).toBe('ruby');
    } else {
      expect(() => store.updateSettings({theme: 'ruby'})).toThrow(expect.objectContaining({code: 'EPERM', cause: failure}));
      expect(store.snapshot()).toEqual(before);
      expect(readFileSync(file, 'utf8')).toBe(original);
    }
    expect(readdirSync(root)).toEqual(['library.json']);
  });

  it('keeps the saved state accurate if lock release fails after a successful replacement', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    vi.spyOn(fs, 'rmSync').mockImplementationOnce(() => { throw Object.assign(new Error('release failed'), {code: 'EACCES'}); });

    expect(store.updateSettings({theme: 'ruby'}).settings.theme).toBe('ruby');
    expect(new JsonLibraryStore(file).snapshot().settings.theme).toBe('ruby');
  });

  it('reports lock-inspection failures without retrying them as a missing lock', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'amber'});
    const before = store.snapshot();
    const original = readFileSync(file, 'utf8');
    const lockPath = `${file}.lock`;
    mkdirSync(lockPath);
    const failure = Object.assign(new Error(`lock inspection failed at ${lockPath}`), {code: 'EIO'});
    const readDirectory = fs.readdirSync;
    let inspected = false;
    vi.spyOn(fs, 'readdirSync').mockImplementation(((...args: Parameters<typeof fs.readdirSync>) => {
      if (args[0] === lockPath && !inspected) {
        inspected = true;
        throw failure;
      }
      return readDirectory(...args);
    }) as typeof fs.readdirSync);

    expect(() => store.updateSettings({theme: 'ruby'})).toThrow(expect.objectContaining({code: 'EIO', cause: failure}));
    expect(store.snapshot()).toEqual(before);
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('preserves both disk and memory when flushing the temporary data fails', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-')); roots.push(root);
    const file = join(root, 'library.json'); const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'amber'}); const before = readFileSync(file, 'utf8');
    vi.spyOn(fs, 'fsyncSync').mockImplementationOnce(() => { throw Object.assign(new Error('flush failed'), {code: 'EIO'}); });
    expect(() => store.updateSettings({theme: 'ruby'})).toThrow(expect.objectContaining({code: 'EIO'}));
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(store.cachedSnapshot().settings.theme).toBe('amber');
    expect(readdirSync(root)).toEqual(['library.json']);
  });

  it('keeps a committed replacement in memory when the filesystem cannot sync directories', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-')); roots.push(root);
    const file = join(root, 'library.json'); const store = new JsonLibraryStore(file);
    const original = fs.fsyncSync; let syncs = 0;
    vi.spyOn(fs, 'fsyncSync').mockImplementation(fd => { if (++syncs === 2) throw Object.assign(new Error('directory sync unsupported'), {code: 'EINVAL'}); original(fd); });
    expect(store.updateSettings({theme: 'ruby'}).settings.theme).toBe('ruby');
    expect(new JsonLibraryStore(file).settings().theme).toBe('ruby');
  });

  it.each(['scope', 'spectrum', 'oscilloscope', 'motion-bars', 'radar', 'dual-ripple', 'perspective-floor', 'bloom-bars', 'running-horse', 'starlink', 'tuning-dial', 'cassette', `${'term'}${'flix'}-plasma`, 'sierpinksi', 'voronoi', 'orbits', 'chromatic', 'ferro-crown', 'origami-tide', 'tv-static', 'sunspot', 'plasma', 'metaballs', 'motion-blob', 'clifford', 'mirror', 'paris', 'kyoto', 'sahara'])(
    'migrates removed receiver style %s to the default receiver style',
    receiverStyle => {
      const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
      roots.push(root);
      const file = join(root, 'library.json');
      writeFileSync(
        file,
        JSON.stringify({
          recent: [],
          favorites: [],
          imported: [],
          activity: {sessions: []},
          settings: {
            theme: 'ruby',
            receiverStyle,
            volume: 70,
            enableRadioGarden: false,
            enableNearbyLocation: false,
            preferredBackend: 'auto',
            tuneTimeoutSeconds: 12,
            skipBrokenStreams: true
          }
        }),
        'utf8'
      );

      const state = new JsonLibraryStore(file).snapshot();
      expect(state.settings.theme).toBe('ruby');
      expect(state.settings.receiverStyle).toBe(defaultReceiverStyle);
      expect(state.settings.receiverStyleVersion).toBe(2);
      expect(state.settings.mediaKeys).toEqual({previous: [], playPause: [], next: []});
    }
  );

  it.each(['sumi-mountains', 'moonlit-tide'])(
    'migrates replaced receiver style %s to sumi-ocean',
    receiverStyle => {
      const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
      roots.push(root);
      const file = join(root, 'library.json');
      writeFileSync(
        file,
        JSON.stringify({
          recent: [],
          favorites: [],
          imported: [],
          activity: {sessions: []},
          settings: {receiverStyle, receiverStyleVersion: 2}
        }),
        'utf8'
      );

      expect(new JsonLibraryStore(file).snapshot().settings.receiverStyle).toBe('sumi-ocean');
    }
  );

  it('falls back to Ultracode for a saved equalizer receiver', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(
      file,
      JSON.stringify({
        recent: [],
        favorites: [],
        imported: [],
        activity: {sessions: []},
        settings: {
          theme: 'violet',
          receiverStyle: 'equalizer',
          receiverStyleVersion: 2,
          volume: 70,
          enableRadioGarden: false,
          enableNearbyLocation: false,
          preferredBackend: 'auto',
          tuneTimeoutSeconds: 12,
          skipBrokenStreams: true
        }
      }),
      'utf8'
    );

    const state = new JsonLibraryStore(file).snapshot();
    expect(state.settings.theme).toBe('violet');
    expect(state.settings.receiverStyle).toBe(defaultReceiverStyle);
    expect(state.settings.receiverStyleVersion).toBe(2);
  });

  it('defaults missing preferred AirPlay device to undefined', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(
      file,
      JSON.stringify({
        recent: [],
        favorites: [],
        imported: [],
        activity: {sessions: []},
        settings: {
          theme: 'ruby',
          receiverStyle: 'mesh',
          volume: 70,
          enableRadioGarden: false,
          enableNearbyLocation: false,
          preferredBackend: 'auto',
          tuneTimeoutSeconds: 12,
          skipBrokenStreams: true
        }
      }),
      'utf8'
    );

    expect(new JsonLibraryStore(file).snapshot().settings.preferredAirPlayDevice).toBeUndefined();
  });

  it('ignores unknown station metadata instead of resetting the whole library', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    writeFileSync(
      file,
      JSON.stringify({
        recent: [
          {
            station: {
              id: 'station-with-extra-field',
              provider: 'radio-browser',
              name: 'Extra Field FM',
              tags: [],
              experimentalDirectoryField: 'kept out of app state'
            },
            playedAt: new Date(2026, 6, 3).toISOString()
          }
        ],
        favorites: [],
        imported: [],
        activity: {sessions: []},
        settings: {
          theme: 'green',
          receiverStyle: 'pulse-grid',
          volume: 70,
          enableRadioGarden: false,
          preferredBackend: 'auto',
          tuneTimeoutSeconds: 12,
          skipBrokenStreams: true
        }
      }),
      'utf8'
    );

    const state = new JsonLibraryStore(file).snapshot();

    expect(state.recent[0]?.station.name).toBe('Extra Field FM');
    expect(state.settings.enableNearbyLocation).toBe(true);
  });

  it('persists every receiver style exposed by the UI cycle', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);

    for (const receiverStyle of receiverStyleNames) {
      store.updateSettings({receiverStyle});
      expect(new JsonLibraryStore(file).snapshot().settings.receiverStyle).toBe(receiverStyle);
    }
  }, 60_000);

  it.each([
    ['receiver.json', 'tracker'],
    ['receiver-v2.json', 'tracker'],
    ['receiver-v2.json', 'orbit-rings'],
    ['receiver-v2.json', 'nixie-deck'],
    ['receiver-v2.json', 'breathe']
  ])('opens a library with a retired receiver in %s (%s)', (suffix, receiverStyle) => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.toggleFavorite(exampleAlarm().station);
    store.updateSettings({theme: 'amber', volume: 37});
    writeFileSync(`${file}.${suffix}`, JSON.stringify({
      version: 1, receiverStyle, libraryReceiverStyle: 'ultracode'
    }));
    const reopened = new JsonLibraryStore(file);
    expect(reopened.snapshot().settings).toMatchObject({receiverStyle: defaultReceiverStyle, theme: 'amber', volume: 37});
    expect(reopened.snapshot().favorites).toEqual(store.snapshot().favorites);
  });

  it.each([
    ...['braille-wave', 'torus-knot', 'harmonograph', 'lorenz', 'caustics', 'kaleidoscope'].map(id => [id, defaultReceiverStyle]),
    ...['golden-gate', 'golden-gate-fog', 'golden-gate-sunset', 'golden-gate-night'].map(id => [id, 'golden-gate-live']),
    ...['manhattan', 'skyline', 'skyline-dawn'].map(id => [id, 'manhattan-harbor']),
    ['skyline-rain', 'seattle-drizzle']
  ])('migrates the retired %s selection in the shared library', (receiverStyle, replacement) => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.toggleFavorite(exampleAlarm().station);
    store.updateSettings({theme: 'amber', volume: 37});
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    saved.settings.receiverStyle = receiverStyle;
    writeFileSync(file, JSON.stringify(saved));

    const reopened = new JsonLibraryStore(file);
    expect(reopened.snapshot().settings).toMatchObject({receiverStyle: replacement, theme: 'amber', volume: 37});
    expect(reopened.snapshot().favorites).toEqual(store.snapshot().favorites);
  });

  // This matrix performs durable filesystem commits for every receiver.
  it('preserves every supported receiver and favorites through background writes', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.toggleFavorite(exampleAlarm().station);
    const observer = new JsonLibraryStore(file);
    const legacyReceiverStyles = new Set([
      'ultracode', 'pulse-grid', 'hex-pulse', 'moire', 'galaxy', 'cyclone', 'nebula', 'lava-lamp',
      'gallop-fine', 'motion-contour', 'ribbon', 'braille-wave', 'silk', 'lissajous', 'harmonograph',
      'spirograph', 'goniometer', 'radial-eq', 'spectrogram', 'caustics', 'ripple-tank', 'leds',
      'matrix', 'cascade', 'ordered-dither', 'xor-texture', 'pixel-crush', 'copper-bars',
      'rotozoomer', 'mesh', 'hologram', 'equalizer', 'tunnel', 'kaleidoscope', 'phosphene',
      'phyllotaxis', 'chladni', 'newton', 'cube', 'spinning-donut', 'tesseract', 'torus-knot',
      'twister', 'lorenz', 'fern', 'fractal-tree', 'julia', 'neural-net', 'constellation',
      'starfield', 'fireworks', 'fire', 'aurora', 'stormfront', 'planetarium', 'sumi-ocean',
      'liftoff', 'flyover', 'skyline', 'golden-gate', 'manhattan', 'alpine', 'crossfade'
    ]);
    for (const receiverStyle of receiverStyleNames) {
      store.updateSettings({receiverStyle});
      const legacy = JSON.parse(readFileSync(file, 'utf8'));
      expect(legacy.settings.receiverStyle).toBe(legacyReceiverStyles.has(receiverStyle) ? receiverStyle : 'ultracode');
      expect(existsSync(`${file}.receiver.json`)).toBe(false);
      // Old stores rewrite only the fields they know, leaving the sidecar alone.
      legacy.settings.volume = 39;
      writeFileSync(file, JSON.stringify(legacy));
      expect(observer.snapshot().settings).toMatchObject({receiverStyle, volume: 39});
      expect(observer.snapshot().favorites).toHaveLength(1);
    }
    store.updateSettings({receiverStyle: 'ultracode'});
    expect(existsSync(`${file}.receiver.json`)).toBe(false);
    expect(existsSync(`${file}.receiver-v2.json`)).toBe(false);
    expect(observer.snapshot().settings.receiverStyle).toBe('ultracode');
    expect(readdirSync(root).some(name => name.includes('.bad-'))).toBe(false);
  }, 60_000);

  it('keeps Boat Lake out of the 0.2.5 preference namespace and honors explicit legacy selections', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const writer = new JsonLibraryStore(file);
    writer.toggleFavorite(exampleAlarm().station);
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'mesh', libraryReceiverStyle: 'ultracode'}));
    writer.updateSettings({receiverStyle: 'boat-lake'});
    expect(existsSync(`${file}.receiver.json`)).toBe(false);
    expect(JSON.parse(readFileSync(`${file}.receiver-v2.json`, 'utf8'))).toEqual({version: 1, receiverStyle: 'boat-lake', libraryReceiverStyle: 'ultracode'});
    const legacy = JSON.parse(readFileSync(file, 'utf8'));
    expect(legacy.settings.receiverStyle).toBe('ultracode');
    const observer = new JsonLibraryStore(file);
    legacy.settings.volume = 39;
    writeFileSync(file, JSON.stringify(legacy));
    expect(observer.settings()).toMatchObject({receiverStyle: 'boat-lake', volume: 39});
    const backup = writer.exportBackup(join(root, 'backup.json'));
    expect(JSON.parse(readFileSync(backup, 'utf8')).library.settings.receiverStyle).toBe('boat-lake');
    legacy.settings.receiverStyle = 'galaxy';
    writeFileSync(file, JSON.stringify(legacy));
    expect(observer.settings().receiverStyle).toBe('galaxy');
    writer.updateSettings({volume: 40});
    expect(existsSync(`${file}.receiver-v2.json`)).toBe(false);
    expect(observer.settings().receiverStyle).toBe('galaxy');
    writer.importBackup(backup);
    expect(observer.settings().receiverStyle).toBe('boat-lake');
    expect(observer.snapshot().favorites).toHaveLength(1);
  });

  it('moves a preview Boat Lake preference out of the legacy namespace on opening', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    new JsonLibraryStore(file).toggleFavorite(exampleAlarm().station);
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'boat-lake', libraryReceiverStyle: 'ultracode'}));
    const store = new JsonLibraryStore(file);
    expect(store.settings().receiverStyle).toBe('boat-lake');
    expect(existsSync(`${file}.receiver.json`)).toBe(false);
    expect(JSON.parse(readFileSync(`${file}.receiver-v2.json`, 'utf8')).receiverStyle).toBe('boat-lake');
    expect(JSON.parse(readFileSync(file, 'utf8')).settings.receiverStyle).toBe('ultracode');
    expect(store.snapshot().favorites).toHaveLength(1);
  });

  it('refreshes changes confined to the new preference and prefers it over a stale legacy file', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({receiverStyle: 'ultracode'});
    writeFileSync(`${file}.receiver-v2.json`, JSON.stringify({version: 1, receiverStyle: 'boat-lake', libraryReceiverStyle: 'ultracode'}));
    expect(store.settings().receiverStyle).toBe('boat-lake');
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'mesh', libraryReceiverStyle: 'ultracode'}));
    expect(store.settings().receiverStyle).toBe('boat-lake');
    store.updateSettings({volume: 40});
    expect(existsSync(`${file}.receiver.json`)).toBe(false);
    rmSync(`${file}.receiver-v2.json`);
    expect(store.settings().receiverStyle).toBe('ultracode');
  });

  it('moves holiday preferences from the preview namespace before a released client reads them', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-preview-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({volume: 45});
    writeFileSync(`${file}.receiver-v2.json`, JSON.stringify({version: 1, receiverStyle: 'christmas-tree', libraryReceiverStyle: 'ultracode'}));
    expect(new JsonLibraryStore(file).settings()).toMatchObject({receiverStyle: 'christmas-tree', volume: 45});
    expect(existsSync(`${file}.receiver-v2.json`)).toBe(false);
    expect(JSON.parse(readFileSync(`${file}.receiver-v3.json`, 'utf8')).receiverStyle).toBe('christmas-tree');
    expect(store.settings().receiverStyle).toBe('christmas-tree');
  });

  it('refreshes receiver-only changes and exports and restores the actual selection', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const writer = new JsonLibraryStore(file);
    writer.updateSettings({receiverStyle: 'ultracode'});
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'mesh', libraryReceiverStyle: 'ultracode'}));
    const observer = new JsonLibraryStore(file);
    const backup = writer.exportBackup(join(root, 'backup.json'));
    expect(JSON.parse(readFileSync(backup, 'utf8')).library.settings.receiverStyle).toBe('mesh');
    // Simulate another owner atomically replacing only the preference file.
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'galaxy', libraryReceiverStyle: 'ultracode'}));
    expect(observer.snapshot().settings.receiverStyle).toBe('galaxy');
    writer.importBackup(backup);
    expect(observer.snapshot().settings.receiverStyle).toBe('mesh');
  });

  it.each(['synthwave-sun', 'neon-alley', 'safari-dusk', 'hot-air-balloons', 'deep-sea-whale', 'meteor-shower', 'volcano', 'desert-highway', 'firefly-grove', 'cherry-blossom', 'event-horizon', 'fireworks', 'moon-phases'])('migrates retired %s selections without resetting library data', receiverStyle => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const writer = new JsonLibraryStore(file);
    writer.toggleFavorite(exampleAlarm().station);
    writer.addRecent(exampleAlarm().station);
    const saved = writer.snapshot();
    const previous = {...saved, settings: {...saved.settings, receiverStyle}};
    writeFileSync(file, JSON.stringify(previous));
    const store = new JsonLibraryStore(file);
    expect(store.settings().receiverStyle).toBe('ultracode');
    expect(store.snapshot().favorites).toEqual(saved.favorites);
    expect(store.snapshot().recent).toEqual(saved.recent);
    store.updateSettings({volume: 38});
    expect(JSON.parse(readFileSync(file, 'utf8')).settings.receiverStyle).toBe('ultracode');
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle, libraryReceiverStyle: 'ultracode'}));
    expect(new JsonLibraryStore(file).settings().receiverStyle).toBe('ultracode');
    const backup = join(root, 'preview-backup.json');
    writeFileSync(backup, JSON.stringify(previous));
    store.importBackup(backup);
    expect(store.settings().receiverStyle).toBe('ultracode');
    expect(store.snapshot().favorites).toEqual(saved.favorites);
    expect(store.snapshot().recent).toEqual(saved.recent);
    expect(readdirSync(root).some(name => name.includes('.bad-'))).toBe(false);
  });

  it.each(['mesh', 'galaxy', 'ultracode', 'boat-lake'] as const)('rolls back a legacy receiver preference if the library replacement fails (%s)', receiverStyle => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    new JsonLibraryStore(file).updateSettings({receiverStyle: 'ultracode'});
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'mesh', libraryReceiverStyle: 'ultracode'}));
    const store = new JsonLibraryStore(file);
    const library = readFileSync(file, 'utf8');
    const preference = readFileSync(`${file}.receiver.json`, 'utf8');
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === file) throw Object.assign(new Error('replacement failed'), {code: 'EIO'});
      return rename(from, to);
    });
    expect(() => store.updateSettings({receiverStyle, volume: 40})).toThrow(/write/);
    expect(readFileSync(file, 'utf8')).toBe(library);
    expect(readFileSync(`${file}.receiver.json`, 'utf8')).toBe(preference);
    expect(existsSync(`${file}.receiver-v2.json`)).toBe(false);
    expect(store.settings().receiverStyle).toBe('mesh');
  });

  it.each(['receiver.json', 'receiver-v2.json', 'receiver-v3.json'])('preserves the library when %s contains an unsupported receiver', suffix => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({receiverStyle: 'ultracode'});
    const library = readFileSync(file, 'utf8');
    const preference = JSON.stringify({version: 1, receiverStyle: 'future-scene', libraryReceiverStyle: 'ultracode'});
    writeFileSync(`${file}.${suffix}`, preference);
    expect(() => store.updateSettings({volume: 25})).toThrow(/library has been preserved/);
    expect(readFileSync(file, 'utf8')).toBe(library);
    expect(readFileSync(`${file}.${suffix}`, 'utf8')).toBe(preference);
    expect(readdirSync(root).some(name => name.includes('.bad-'))).toBe(false);
  });

  it.each(['boat-lake', 'ultracode'] as const)('rolls back both new appearance preferences after a failed library save (%s)', receiverStyle => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({receiverStyle: 'boat-lake', theme: 'jade'});
    const paths = [file, `${file}.receiver-v2.json`, `${file}.theme.json`];
    const before = paths.map(path => readFileSync(path, 'utf8'));
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === file) throw Object.assign(new Error('replacement failed'), {code: 'EIO'});
      return rename(from, to);
    });
    expect(() => store.updateSettings({receiverStyle, theme: 'pine'})).toThrow(/write/);
    expect(paths.map(path => readFileSync(path, 'utf8'))).toEqual(before);
    expect(store.settings()).toMatchObject({receiverStyle: 'boat-lake', theme: 'jade'});
  });

  it('persists every display color exposed by the UI cycle', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);

    for (const theme of themeNames) {
      store.updateSettings({theme});
      expect(new JsonLibraryStore(file).snapshot().settings.theme).toBe(theme);
    }
  });

  it('preserves all display colors and favorites when legacy playback writers save', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    // Freeze the enum understood by already-running pre-palette processes.
    const legacyThemes = ['green', 'amber', 'blue', 'ruby', 'ice', 'teal', 'violet', 'copper', 'cyan', 'lime', 'coral', 'rose', 'slate', 'mono'];
    const writer = new JsonLibraryStore(file);
    writer.toggleFavorite(exampleAlarm().station);
    const observer = new JsonLibraryStore(file);
    for (const theme of themeNames) {
      writer.updateSettings({theme});
      const legacy = JSON.parse(readFileSync(file, 'utf8'));
      expect(legacyThemes, theme).toContain(legacy.settings.theme);
      legacy.settings.volume = 39;
      writeFileSync(file, JSON.stringify(legacy));
      expect(observer.snapshot().settings).toMatchObject({theme, volume: 39});
      expect(observer.snapshot().favorites).toHaveLength(1);
    }
    writer.updateSettings({theme: 'amber'});
    expect(existsSync(`${file}.theme.json`)).toBe(false);
    expect(observer.settings().theme).toBe('amber');
    expect(readdirSync(root).some(name => name.includes('.bad-'))).toBe(false);
  });

  it('normalizes an inline preview color before legacy readers see it again', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const original = new JsonLibraryStore(file).toggleFavorite(exampleAlarm().station);
    writeFileSync(file, JSON.stringify({...original, settings: {...original.settings, theme: 'jade'}}));
    expect(new JsonLibraryStore(file).settings().theme).toBe('jade');
    expect(JSON.parse(readFileSync(file, 'utf8')).settings.theme).toBe('green');
    expect(new JsonLibraryStore(file).snapshot().favorites).toHaveLength(1);
  });

  it('refreshes theme-only changes and backs up the actual selection', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const writer = new JsonLibraryStore(file);
    writer.updateSettings({theme: 'jade'});
    const observer = new JsonLibraryStore(file);
    const backup = writer.exportBackup(join(root, 'backup.json'));
    expect(JSON.parse(readFileSync(backup, 'utf8')).library.settings.theme).toBe('jade');
    writeFileSync(`${file}.theme.json`, JSON.stringify({version: 1, theme: 'pine', libraryTheme: 'green'}));
    expect(observer.settings().theme).toBe('pine');
    writer.importBackup(backup);
    expect(observer.settings().theme).toBe('jade');
    // An explicit legacy selection takes precedence over a stale preference.
    const legacy = JSON.parse(readFileSync(file, 'utf8'));
    legacy.settings.theme = 'blue';
    writeFileSync(file, JSON.stringify(legacy));
    expect(observer.settings().theme).toBe('blue');
  });

  it.each(['jade', 'cobalt', 'amber'] as const)('rolls back the display color when the library save fails (%s)', theme => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.updateSettings({theme: 'jade'});
    const library = readFileSync(file, 'utf8');
    const preference = readFileSync(`${file}.theme.json`, 'utf8');
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === file) throw Object.assign(new Error('replacement failed'), {code: 'EIO'});
      return rename(from, to);
    });
    expect(() => store.updateSettings({theme, volume: 40})).toThrow(/write/);
    expect(readFileSync(file, 'utf8')).toBe(library);
    expect(readFileSync(`${file}.theme.json`, 'utf8')).toBe(preference);
    expect(store.settings().theme).toBe('jade');
  });

  it.each(['library', 'preference'])('preserves data when a future display color is unsupported in the %s', location => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    const store = new JsonLibraryStore(file);
    store.toggleFavorite(exampleAlarm().station);
    if (location === 'library') {
      const library = JSON.parse(readFileSync(file, 'utf8'));
      library.settings.theme = 'future-color';
      writeFileSync(file, JSON.stringify(library));
    } else {
      writeFileSync(`${file}.theme.json`, JSON.stringify({version: 1, theme: 'future-color', libraryTheme: 'green'}));
    }
    const library = readFileSync(file, 'utf8');
    expect(() => store.updateSettings({volume: 25})).toThrow(/display color/);
    expect(readFileSync(file, 'utf8')).toBe(library);
    expect(readdirSync(root).some(name => name.includes('.bad-'))).toBe(false);
  });

  it.each(['ultracode', 'boat-lake'] as const)('restores receiver preferences when saving a display color preference fails (%s)', receiverStyle => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    const file = join(root, 'library.json');
    new JsonLibraryStore(file).updateSettings({theme: 'jade', receiverStyle: 'ultracode'});
    writeFileSync(`${file}.receiver.json`, JSON.stringify({version: 1, receiverStyle: 'mesh', libraryReceiverStyle: 'ultracode'}));
    const store = new JsonLibraryStore(file);
    const paths = [file, `${file}.receiver.json`, `${file}.theme.json`];
    const before = paths.map(path => readFileSync(path, 'utf8'));
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === `${file}.theme.json`) throw Object.assign(new Error('replacement failed'), {code: 'EIO'});
      return rename(from, to);
    });
    expect(() => store.updateSettings({theme: 'cobalt', receiverStyle})).toThrow(/write/);
    expect(paths.map(path => readFileSync(path, 'utf8'))).toEqual(before);
    expect(existsSync(`${file}.receiver-v2.json`)).toBe(false);
    expect(store.settings()).toMatchObject({theme: 'jade', receiverStyle: 'mesh'});
  });

  it('uses the new RADIOCLI_HOME override', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    process.env.RADIOCLI_HOME = root;

    const store = new JsonLibraryStore();
    expect(store.filePath).toBe(join(root, 'radiocli.json'));
  });

  it('still accepts the old RADIO_ATLAS_HOME override for existing setups', () => {
    const root = mkdtempSync(join(tmpdir(), 'radiocli-'));
    roots.push(root);
    process.env.RADIO_ATLAS_HOME = root;

    const store = new JsonLibraryStore();
    expect(store.filePath).toBe(join(root, 'radio-atlas.json'));
  });

});

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

function exampleAlarm(): AlarmCreateInput {
  return {
    label: 'Morning radio',
    enabled: true,
    station: {id: 'morning', provider: 'radio-browser', name: 'Morning FM', tags: ['news']},
    schedule: {
      type: 'recurring',
      time: '06:00',
      weekdays: [1, 2, 3, 4, 5],
      timezone: 'America/Los_Angeles'
    },
    playback: {
      volume: 35,
      fadeSeconds: 30,
      stopAfterMinutes: 60,
      fallbackStation: {id: 'fallback', provider: 'radio-browser', name: 'Backup FM', tags: []}
    },
    reliability: {missedRunGraceMinutes: 10, wakeIfSupported: false}
  };
}
