import {createHash, randomBytes} from 'node:crypto';
import {parseRadioCommand, parseRadioRequest} from './command-schema.js';
import {chmodSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname} from 'node:path';
import {listenLoopback} from '../platform/loopback.js';
import {
  connectRadioSession,
  processAlive,
  radioSessionMayBeActive,
  radioSessionPath,
  removeIfOwned,
  removeOwner,
  type RadioSessionClient,
  type RadioSessionCommand,
  type RadioSessionResult,
  type RadioSessionStatus,
  type SessionClientOptions,
  type SessionDiscovery
} from './session-client.js';

export {
  connectRadioSession,
  radioSessionMayBeActive,
  type RadioSessionClient,
  type RadioSessionCommand,
  type RadioSessionResult,
  type RadioSessionStatus
};

/** The wire protocol accepts appearance/MCP preferences, never experimental-output consent. */
export function allowedRadioSessionSettings(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => ['theme', 'receiverStyle', 'agentControl'].includes(key));
}

/** Resolve desktop intent at the owner queue boundary, after earlier commands
 * have completed. In particular, Play/PlayPause must not use a stale snapshot. */
export function resolveDesktopTransport(action: Extract<RadioSessionCommand, {type: 'desktop-transport'}>['action'], status: RadioSessionStatus): Exclude<RadioSessionCommand, {type: 'desktop-transport'}> | null {
  const {playback, station, queue} = status;
  const stopped = ['idle', 'stopped'].includes(playback.state);
  if (action === 'play') {
    if (playback.state === 'paused') return {type: 'resume'};
    return stopped && station ? {type: 'resume', restartStopped: true} : null;
  }
  if (action === 'pause') return playback.state === 'playing' && playback.backend === 'mpv' ? {type: 'pause'} : null;
  if (action === 'toggle') {
    if (!station || playback.backend !== 'mpv') throw new Error('This output cannot toggle pause.');
    return playback.state === 'playing' ? {type: 'pause'} : playback.state === 'paused' ? {type: 'resume'} : stopped ? {type: 'resume', restartStopped: true} : null;
  }
  // Even an idle backend can have an unresolved tune or delayed retry to cancel.
  if (action === 'stop') return {type: 'stop', retainSelection: true};
  return station && queue.length > 1 && (stopped || playback.state === 'playing' || playback.state === 'paused')
    ? {type: action, preservePause: true, preserveStop: true} : null;
}

/** Agent and desktop controls must use the same owner queue. A failed command
 * cannot strand the queue or allow a later command to overtake an active one. */
export function serializeRadioCommands(
  handle: (command: RadioSessionCommand, signal?: AbortSignal) => Promise<RadioSessionResult>,
  options: {responsive?: boolean; limit?: number} = {}
): (command: RadioSessionCommand, permitted?: () => boolean | Promise<boolean>) => Promise<RadioSessionResult> {
  let pending = Promise.resolve();
  let tuning = Promise.resolve();
  let admitted = 0;
  const tunes = new Set<AbortController>();
  return (input, permitted) => {
    let command: RadioSessionCommand;
    try { command = parseRadioCommand(input); } catch (error) { return Promise.reject(error); }
    const priority = command.type === 'stop' || command.type === 'alarm-preempt' || command.type === 'tui-cancel'
      || command.type === 'desktop-transport' && command.action === 'stop';
    const checkPermission = async () => { if (permitted && !await permitted()) throw new Error('Desktop media controls are suspended.'); };
    if (options.responsive && command.type === 'status') return Promise.resolve().then(async () => { await checkPermission(); return handle(command); });
    if (options.responsive && priority) {
      const interrupted = [...tunes];
      const priorPending = pending;
      const priorTuning = tuning;
      const work = checkPermission().then(() => {
        for (const controller of interrupted) controller.abort(new DOMException('Tuning canceled by Stop or alarm.', 'AbortError'));
        return handle(command);
      });
      pending = work.then(() => undefined, () => priorPending);
      tuning = work.then(() => undefined, () => priorTuning);
      return work;
    }
    if (admitted >= (options.limit ?? 128)) return Promise.reject(new Error('RadioCLI control queue is busy. Status and Stop remain available.'));
    admitted++;
    const replacesTune = ['play', 'airplay-select', 'airplay-local'].includes(command.type);
    const transport = replacesTune || ['pause', 'resume', 'next', 'previous', 'desktop-transport'].includes(command.type);
    const long = options.responsive && (['play', 'resume', 'next', 'previous', 'airplay-select', 'airplay-local'].includes(command.type) || command.type === 'desktop-transport' && ['play', 'next', 'previous'].includes(command.action));
    const replaced = options.responsive && replacesTune ? [...tunes] : [];
    const priorTuning = tuning;
    let executing = false;
    const controller = new AbortController();
    if (options.responsive && transport) tunes.add(controller);
    const fence = options.responsive && transport && !replacesTune ? Promise.all([pending, tuning]).then(() => undefined) : pending;
    const start = abortableControl(fence, controller.signal).then(async () => {
      await checkPermission(); controller.signal.throwIfAborted();
      for (const earlier of replaced) earlier.abort(new DOMException('Tuning canceled by a replacement.', 'AbortError'));
      executing = true;
      const result = handle(command, controller.signal);
      return {result};
    });
    const result = abortableControl(start.then(({result}) => result), controller.signal).finally(() => { admitted--; tunes.delete(controller); });
    // Tune completion is separate from command admission. A later tune replaces
    // an active one, while Stop and status bypass both queues entirely.
    pending = (long ? start : result).then(() => undefined, () => undefined);
    if (long) tuning = result.then(() => undefined, () => executing ? undefined : priorTuning);
    // Cancellation is an expected control outcome. Keep the rejection available
    // to the caller without leaking it while another transport action is awaited.
    void result.catch(() => undefined);
    return result;
  };
}

function abortableControl<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
    signal.addEventListener('abort', abort, {once: true});
    void work.then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}
/** Use queue: 'owner' only when handle submits directly to the owner's shared
 * serialized dispatcher. Other callers retain the session's own FIFO. */
export async function startRadioSession(
  handle: (command: RadioSessionCommand, source?: 'agent' | 'cli') => Promise<RadioSessionResult>,
  filePath = radioSessionPath(),
  options: {queue?: 'session' | 'owner'} = {}
): Promise<{close(): Promise<void>}> {
  const ownerPath = `${filePath}.owner`;
  acquireOwner(ownerPath);
  const token = randomBytes(32).toString('hex');
  let serial = Promise.resolve();
  const requests = new Map<string, {fingerprint: string; result: Promise<RadioSessionResult>; settledAt?: number}>();
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.statusCode = 401;
      res.end('{}');
      return;
    }
    if (req.method !== 'POST' || req.url !== '/command') {
      res.statusCode = 404;
      res.end('{}');
      return;
    }
    let isStatus = false;
    const accept = async () => {
      const body = await readBody(req);
      const {command, requestId} = parseRadioRequest(JSON.parse(body));
      isStatus = command.type === 'status';
      const execute = () => handle(command, req.headers['x-radiocli-client'] === 'cli' ? 'cli' : 'agent');
      if (!requestId || isStatus) return execute();
      const fingerprint = createHash('sha256').update(JSON.stringify(command)).digest('hex');
      const existing = requests.get(requestId);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw new Error('This request ID was already used for a different command.');
        return existing.result;
      }
      for (const [id, entry] of requests) if (entry.settledAt && (Date.now() - entry.settledAt > 300_000 || requests.size >= 256)) requests.delete(id);
      if (requests.size >= 256) {
        // Stop/preemption are intrinsically idempotent and must remain available
        // even when ordinary requests occupy the entire bounded outcome cache.
        if (command.type === 'stop' || command.type === 'alarm-preempt' || command.type === 'desktop-transport' && command.action === 'stop') return execute();
        throw new Error('RadioCLI has too many active control requests.');
      }
      const entry: {fingerprint: string; result: Promise<RadioSessionResult>; settledAt?: number} = {fingerprint, result: Promise.resolve().then(execute)};
      requests.set(requestId, entry);
      void entry.result.then(() => { entry.settledAt = Date.now(); }, () => { entry.settledAt = Date.now(); });
      return entry.result;
    };
    // An owner shared with desktop controls already serializes accepted work.
    // Submit each authenticated, complete request directly to that queue so a
    // later desktop action cannot overtake an earlier HTTP request here.
    const work = options.queue === 'owner' ? accept() : serial.then(accept);
    if (options.queue !== 'owner') serial = work.then(() => undefined, () => undefined);
    void work.then(result => {
      const serialized = JSON.stringify(result);
      if (isStatus) {
        const etag = `"${createHash('sha1').update(serialized).digest('base64url')}"`;
        res.setHeader('etag', etag);
        if (req.headers['if-none-match'] === etag) {
          res.statusCode = 304;
          res.end();
          return;
        }
      }
      res.end(serialized);
    }).catch(error => {
      res.statusCode = 400;
      res.end(JSON.stringify({error: error instanceof Error ? error.message : 'Radio control failed.'}));
    });
  });
  try {
    const address = await listenLoopback(server);
    const discovery: SessionDiscovery = {
      version: 1,
      protocol: 2,
      host: address.host,
      port: address.port,
      token,
      pid: process.pid,
      createdAt: new Date().toISOString()
    };
    writePrivateJson(filePath, discovery);
    return {
      async close() {
        await new Promise<void>(resolve => {
          server.close(() => resolve());
          server.closeIdleConnections?.();
        });
        removeIfOwned(filePath, discovery);
        removeOwner(ownerPath, process.pid);
      }
    };
  } catch (error) {
    removeOwner(ownerPath, process.pid);
    await new Promise<void>(resolve => server.close(() => resolve()));
    throw error;
  }
}

export async function ensureRadioSession(start: () => Promise<void>, timeoutMs = 15_000, options: SessionClientOptions = {}): Promise<RadioSessionClient> {
  options.signal?.throwIfAborted();
  const existing = await connectRadioSession(undefined, options);
  options.signal?.throwIfAborted();
  if (existing) return existing;
  const lockPath = `${radioSessionPath()}.launch`;
  let ownsLaunch = false;
  try {
    acquireOwner(lockPath);
    ownsLaunch = true;
    const appeared = await connectRadioSession(undefined, options);
    options.signal?.throwIfAborted();
    if (appeared) return appeared;
    await start();
    options.signal?.throwIfAborted();
    return await waitForSession(timeoutMs, options);
  } catch (error) {
    if (ownsLaunch || !(error instanceof Error) || !error.message.includes('already active')) throw error;
    return waitForSession(timeoutMs, options);
  } finally {
    if (ownsLaunch) removeOwner(lockPath, process.pid);
  }
}

async function waitForSession(timeoutMs: number, options: SessionClientOptions): Promise<RadioSessionClient> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    options.signal?.throwIfAborted();
    const client = await connectRadioSession(undefined, options);
    options.signal?.throwIfAborted();
    if (client) return client;
    await controlPollDelay(options.signal);
  }
  throw new Error('RadioCLI was launched but its control session did not become ready.');
}

function controlPollDelay(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal?.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, 100);
    signal?.addEventListener('abort', abort, {once: true});
  });
}

function acquireOwner(path: string): void {
  mkdirSync(dirname(path), {recursive: true, mode: 0o700});
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(path, 'wx', 0o600);
      writeFileSync(fd, `${process.pid}\n`);
      closeSync(fd);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const pid = Number(readFileSync(path, 'utf8').trim());
      if (processAlive(pid)) throw new Error('Another RadioCLI playback session is already active.');
      rmSync(path, {force: true});
    }
  }
  throw new Error('Could not claim the RadioCLI playback session.');
}

function writePrivateJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), {recursive: true, mode: 0o700});
  const temp = `${path}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`;
  writeFileSync(temp, `${JSON.stringify(value)}\n`, {mode: 0o600});
  renameSync(temp, path);
  if (process.platform !== 'win32') chmodSync(path, 0o600);
}

function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', value => {
      body += String(value);
      if (Buffer.byteLength(body) > 4 * 1024 * 1024) req.destroy(new Error('Request too large.'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
