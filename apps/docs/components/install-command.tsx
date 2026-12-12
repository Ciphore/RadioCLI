'use client';

import { useEffect, useRef, useState } from 'react';

export function InstallCommand({ inline, command }: { inline?: boolean; command: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timeout.current), []);

  async function copy() {
    clearTimeout(timeout.current);
    try {
      await navigator.clipboard.writeText(command);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
    timeout.current = setTimeout(() => setStatus('idle'), 2000);
  }

  return (
    <div className={inline ? 'cmd' : 'term commands'}>
      <span>{command}</span>
      <button type="button" className={inline ? undefined : 'copy'} onClick={copy} aria-live="polite">
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : 'Copy'}
      </button>
    </div>
  );
}
