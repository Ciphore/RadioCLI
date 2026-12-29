import { gitConfig } from './shared';

export const siteName = 'RadioCLI';
export const socialImage = {
  url: '/radiocli-og.png',
  width: 1200,
  height: 630,
  alt: 'RadioCLI — Internet radio for your terminal. Green ASCII wordmark above a spectrum display.',
};
export const siteDescription =
  'Internet radio for your terminal. Discover stations worldwide, save favorites, view listening stats, set alarms, and control playback from your CLI or AI assistant.';
export const repositoryUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;
export const licenseUrl = `${repositoryUrl}/blob/${gitConfig.branch}/LICENSE`;

const pageSeoTitles: Record<string, string> = {
  '/docs': 'Terminal Internet Radio Player Documentation',
  '/docs/getting-started/install': 'Install RadioCLI on macOS, Linux, and Windows',
  '/docs/getting-started/cli': 'RadioCLI Commands and CLI Usage',
  '/docs/getting-started/tui-controls': 'RadioCLI Terminal UI Controls',
  '/docs/architecture': 'RadioCLI Architecture',
  '/docs/reliability': 'Internet Radio Playback Reliability',
  '/docs/privacy-security': 'RadioCLI Privacy and Security',
  '/docs/contributing': 'Contribute to RadioCLI',
};

export function getPageSeoTitle(url: string, fallback: string) {
  return pageSeoTitles[url] ?? fallback;
}

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
