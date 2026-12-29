import {statSync} from 'node:fs';
import {platformPaths} from '../platform/paths.js';

class LibraryStorageError extends Error {
  readonly code?: string;
  readonly errno?: number;

  constructor(operation: string, cause: unknown) {
    const code = (cause as NodeJS.ErrnoException | undefined)?.code;
    const detail = typeof code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
    super(code === 'EBUSY'
      ? 'The RadioCLI library is busy. Retry after the other writer finishes, or set RADIOCLI_HOME to a private writable directory. If no RadioCLI process is running, a crash left its lock behind: run radiocli check for the library location and remove the .lock folder beside it.'
      : `Unable to ${operation}${detail}. Check storage permissions or set RADIOCLI_HOME to a private writable directory.`, {cause});
    this.name = 'LibraryStorageError';
    this.code = code;
    this.errno = (cause as NodeJS.ErrnoException | undefined)?.errno;
  }
}

export function storageError(operation: string, cause: unknown): LibraryStorageError {
  return cause instanceof LibraryStorageError ? cause : new LibraryStorageError(operation, cause);
}

export function defaultLibraryPath(options: Parameters<typeof platformPaths>[0] = {}): string {
  const {library, legacyLibrary} = platformPaths(options);
  for (const filePath of [library, legacyLibrary]) {
    try {
      statSync(filePath);
      return filePath;
    } catch (error) {
      // A permission failure must not select an older library or empty defaults.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw storageError('read the RadioCLI library', error);
      }
    }
  }
  return library;
}
