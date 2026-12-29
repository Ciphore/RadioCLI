import type { ReactNode } from 'react';
import { RootProvider } from 'fumadocs-ui/provider/tanstack';

export function FumadocsShell({ children }: { children: ReactNode }) {
  return (
    <RootProvider
      theme={{ defaultTheme: 'dark', enableSystem: true }}
      search={{ options: { type: 'fetch', api: '/api/search' } }}
    >
      {children}
    </RootProvider>
  );
}
