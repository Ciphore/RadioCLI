import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RootProvider } from 'fumadocs-ui/provider/next';
import { getSiteUrl, siteDescription } from '@/lib/seo';
import './global.css';

const holidaysEnabled = process.env.RADIOCLI_HOLIDAYS === '1';

export const metadata: Metadata = {
  title: {
    default: 'RadioCLI',
    template: '%s | RadioCLI',
  },
  description: siteDescription,
  metadataBase: getSiteUrl(),
  applicationName: 'RadioCLI',
  category: 'technology',
  creator: 'Ciphore',
  publisher: 'Ciphore',
  manifest: '/manifest.webmanifest',
  alternates: {
    types: {
      'text/plain': '/llms.txt',
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION
      ? { google: process.env.GOOGLE_SITE_VERIFICATION }
      : {}),
    ...(process.env.BING_SITE_VERIFICATION
      ? {
          other: {
            'msvalidate.01': process.env.BING_SITE_VERIFICATION,
          },
        }
      : {}),
  },
  openGraph: {
    title: 'RadioCLI',
    description:
      siteDescription,
    images: ['/demo/radiocli-fullscreen.png'],
    locale: 'en_US',
    siteName: 'RadioCLI',
    type: 'website',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RadioCLI',
    description:
      siteDescription,
    images: ['/demo/radiocli-fullscreen.png'],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider theme={{ defaultTheme: 'dark', enableSystem: true }}>
          {children}
        </RootProvider>
        {holidaysEnabled && <HolidaySnow />}
      </body>
    </html>
  );
}

function HolidaySnow() {
  return (
    <div className="rc-snow" aria-hidden="true">
      {Array.from({ length: 56 }, (_, i) => (
        // Stagger each flake mid-fall with stable positions across renders.
        <i
          key={i}
          style={{
            left: `${(i * 61.8) % 100}%`,
            animationDuration: `${16 + (i % 9)}s`,
            animationDelay: `-${(i * 7.3) % 23}s`,
          }}
        />
      ))}
    </div>
  );
}
