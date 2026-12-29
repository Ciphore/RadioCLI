import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync, rmSync} from 'node:fs';
import {Agent, request} from 'node:http';
import {join} from 'node:path';
import {isLoopbackHost, type LoopbackHost} from '../platform/loopback.js';
import {platformPaths} from '../platform/paths.js';
import type {AirPlayDevice, AppSettings, IcyNowPlaying, PlaybackDiagnostics, PlaybackState, Station} from '../types.js';

export type RadioSessionStatus = {
  persistenceWarning?: string;
  owner: 'tui' | 'headless';
  playback: PlaybackState;
  station: Station | null;
  nowPlaying?: IcyNowPlaying | null;
  queue: Station[];
  output?: Pick<AppSettings, 'preferredBackend' | 'preferredAirPlayDevice'>;
  tui?: {
    tuningStation: Station | null;
    message?: string;
    focusNowPlaying?: number;
    sleepUntil?: number | null;
    diagnostics: PlaybackDiagnostics;
    devices: AirPlayDevice[];
    selectionRequired: boolean;
    desktopMediaCompatible: boolean;
  };
};

export type RadioSessionCommand =
  | {type: 'desktop-transport'; action: 'play' | 'pause' | 'toggle' | 'stop' | 'next' | 'previous'}
  | {type: 'status'}
  | {type: 'play'; station: Station; queue?: Station[]; openNowPlaying?: boolean; ifPlaying?: 'keep' | 'replace'; startPaused?: boolean}
  | {type: 'tui-attach'; pid: number; clientId: string}
  | {type: 'tui-detach'; clientId: string}
  | {type: 'tui-cancel'}
  | {type: 'tui-select'; station: Station; queue: Station[]}
  | {type: 'tui-output'; deviceId: string | null}
  | {type: 'tui-refresh'}
  | {type: 'tui-sleep'; until: number | null}
  | {type: 'tui-adjust-volume'; delta: number}
  | {type: 'tui-toggle-muted'}
  | {type: 'tui-toggle-pause'}
  | {type: 'pause'}
  | {type: 'resume'; restartStopped?: boolean}
  | {type: 'stop'; retainSelection?: boolean}
  | {type: 'alarm-preempt'}
  | {type: 'next'; preservePause?: boolean; preserveStop?: boolean}
  | {type: 'previous'; preservePause?: boolean; preserveStop?: boolean}
  | {type: 'set-volume'; volume: number; unmute?: boolean; allowStopped?: boolean}
  | {type: 'set-muted'; muted: boolean; allowStopped?: boolean}
  | {type: 'set-favorite'; favorite: boolean; station?: Station}
  | {type: 'airplay-list'}
  | {type: 'airplay-select'; deviceId: string}
  | {type: 'airplay-local'}
  | {type: 'airplay-passcode'; code: string}
  | {type: 'update-settings'; settings: Partial<Pick<AppSettings, 'theme' | 'receiverStyle' | 'agentControl'>>};

export type RadioSessionResult = {ok: boolean; message: string; status: RadioSessionStatus; data?: AirPlayDevice[]};

export type SessionDiscovery = {version: 1; protocol?: 2; host: LoopbackHost; port: number; token: string; pid: number; createdAt: string};

export type RadioSessionClient = {
  call(command: RadioSessionCommand, requestId?: string): Promise<RadioSessionResult>;
  status(): Promise<RadioSessionStatus>;
  close?(): void;
};

export type SessionClientOptions = {source?: 'agent' | 'cli'; signal?: AbortSignal; keepAlive?: boolean};

let commandSchemaPromise: Promise<typeof import('./command-schema.js')> | undefined;
function loadCommandSchema(): Promise<typeof import('./command-schema.js')> {
  return (commandSchemaPromise ??= import('./command-schema.js'));
}

function isPlainStatusCommand(value: unknown): value is {type: 'status'} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === 'type' && (value as {type?: unknown}).type === 'status';
}

export function radioSessionPath(): string {
  return join(platformPaths().runtime, 'agent-session.json');
}

export async function connectRadioSession(filePath = radioSessionPath(), options: SessionClientOptions = {}): Promise<RadioSessionClient | null> {
  options.signal?.throwIfAborted();
  if (!existsSync(filePath)) return null;
  let discovery: SessionDiscovery;
  try {
    discovery = JSON.parse(readFileSync(filePath, 'utf8')) as SessionDiscovery;
    if (discovery.version !== 1 || !isLoopbackHost(discovery.host) || !Number.isInteger(discovery.port) || !discovery.token) {
      throw new Error('invalid');
    }
  } catch {
    rmSync(filePath, {force: true});
    return null;
  }
  const httpAgent = options.keepAlive ? new Agent({keepAlive: true, keepAliveMsecs: 15_000, maxSockets: 4}) : undefined;
  let cachedStatus: {etag: string; result: RadioSessionResult} | undefined;
  const call = async (command: RadioSessionCommand, requestId = randomUUID()): Promise<RadioSessionResult> => {
    const validated: RadioSessionCommand = isPlainStatusCommand(command)
      ? {type: 'status'}
      : (await loadCommandSchema()).parseRadioCommand(command);
    const payload = JSON.stringify(discovery.protocol === 2 ? {version: 2, requestId, command: validated} : validated);
    const headers: Record<string, string | number> = {
      authorization: `Bearer ${discovery.token}`,
      'x-radiocli-client': options.source ?? 'agent',
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(payload)
    };
    if (validated.type === 'status' && cachedStatus) headers['if-none-match'] = cachedStatus.etag;
    return new Promise<RadioSessionResult>((resolve, reject) => {
      const req = request({
        host: discovery.host,
        // Local control tokens must never be forwarded by an environment proxy.
        agent: httpAgent ?? false,
        signal: options.signal,
        port: discovery.port,
        path: '/command',
        method: 'POST',
        headers
      }, res => {
        if (res.statusCode === 304 && validated.type === 'status' && cachedStatus) {
          res.resume();
          resolve(cachedStatus.result);
          return;
        }
        let text = '';
        res.setEncoding('utf8');
        res.on('data', value => { text += String(value); if (Buffer.byteLength(text) > 8 * 1024 * 1024) res.destroy(new Error('RadioCLI response too large.')); });
        res.once('error', reject);
        res.on('end', () => {
          try {
            if (res.statusCode && res.statusCode < 300) {
              const parsed = JSON.parse(text) as RadioSessionResult;
              if (typeof parsed.ok !== 'boolean' || typeof parsed.message !== 'string' || !parsed.status?.playback || !Array.isArray(parsed.status.queue)) throw new Error('Invalid RadioCLI control response.');
              if (validated.type === 'status' && typeof res.headers.etag === 'string') {
                cachedStatus = {etag: res.headers.etag, result: parsed};
              }
              resolve(parsed);
            } else reject(new Error(parseError(text)));
          } catch (error) { reject(error); }
        });
      });
      req.once('error', reject);
      const timeout = validated.type === 'status' ? 5000 : ['stop', 'alarm-preempt'].includes(validated.type) ? 15_000 : 120_000;
      req.setTimeout(timeout, () => req.destroy(new Error(`RadioCLI control request timed out. Request ID: ${requestId}. Retry with the same ID to retrieve its outcome.`)));
      req.end(payload);
    });
  };
  try {
    await call({type: 'status'});
    options.signal?.throwIfAborted();
    return {call, status: async () => (await call({type: 'status'})).status, close: httpAgent ? () => httpAgent.destroy() : undefined};
  } catch {
    httpAgent?.destroy();
    options.signal?.throwIfAborted();
    // A slow command does not prove that a playback host is dead. Retain both
    // ownership records while its PID is alive so a second host cannot start.
    if (!processAlive(discovery.pid)) {
      removeIfOwned(filePath, discovery);
      removeOwner(`${filePath}.owner`, discovery.pid);
    }
    return null;
  }
}

/** Optional terminal recovery may fall back to inline playback only when no
 * live or unknown owner could already be using this library's audio session. */
export function radioSessionMayBeActive(): boolean {
  for (const path of [`${radioSessionPath()}.owner`, `${radioSessionPath()}.launch`, radioSessionPath()]) {
    try {
      const text = readFileSync(path, 'utf8');
      const pid = path.endsWith('.json') ? (JSON.parse(text) as SessionDiscovery).pid : Number(text.trim());
      if (!Number.isSafeInteger(pid) || pid <= 0 || processAlive(pid)) return true;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return true; }
  }
  return false;
}

export function removeOwner(path: string, pid: number): void {
  try {
    if (Number(readFileSync(path, 'utf8').trim()) === pid) rmSync(path, {force: true});
  } catch {}
}

export function removeIfOwned(path: string, owner: SessionDiscovery): void {
  try {
    const current = JSON.parse(readFileSync(path, 'utf8')) as Partial<SessionDiscovery>;
    if (current.pid === owner.pid && current.token === owner.token && current.port === owner.port) rmSync(path, {force: true});
  } catch {}
}

export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}

function parseError(text: string): string {
  try {
    const parsed = JSON.parse(text) as {error?: unknown};
    return typeof parsed.error === 'string' ? parsed.error : 'RadioCLI control request failed.';
  } catch {
    return 'RadioCLI control request failed.';
  }
}
