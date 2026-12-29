import type { ReactNode } from 'react';
import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { siteDescription, socialImage } from '@/lib/seo-meta';
import baseCss from '@/src/styles/base.css?url';

const getRootMeta = createServerFn({ method: 'GET' }).handler(async () => {
  const { absoluteUrl } = await import('@/lib/seo');
  return {
    holidaysEnabled: process.env.RADIOCLI_HOLIDAYS === '1',
    googleVerification: process.env.GOOGLE_SITE_VERIFICATION?.trim() || undefined,
    bingVerification: process.env.BING_SITE_VERIFICATION?.trim() || undefined,
    siteUrl: absoluteUrl('/'),
    socialImageUrl: absoluteUrl(socialImage.url),
  };
});

export const Route = createRootRoute({
  loader: () => getRootMeta(),
  head: ({ loaderData }) => {
    const socialImg = loaderData?.socialImageUrl ?? socialImage.url;
    const siteUrl = loaderData?.siteUrl ?? '/';
    const meta: Array<Record<string, string>> = [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'RadioCLI' },
      { name: 'description', content: siteDescription },
      { name: 'application-name', content: 'RadioCLI' },
      { name: 'category', content: 'technology' },
      { name: 'creator', content: 'Ciphore' },
      { name: 'publisher', content: 'Ciphore' },
      { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1' },
      { property: 'og:title', content: 'RadioCLI' },
      { property: 'og:description', content: siteDescription },
      { property: 'og:image', content: socialImg },
      { property: 'og:image:width', content: String(socialImage.width) },
      { property: 'og:image:height', content: String(socialImage.height) },
      { property: 'og:image:alt', content: socialImage.alt },
      { property: 'og:locale', content: 'en_US' },
      { property: 'og:site_name', content: 'RadioCLI' },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: siteUrl },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: 'RadioCLI' },
      { name: 'twitter:description', content: siteDescription },
      { name: 'twitter:image', content: socialImg },
    ];
    if (loaderData?.googleVerification) {
      meta.push({ name: 'google-site-verification', content: loaderData.googleVerification });
    }
    if (loaderData?.bingVerification) {
      meta.push({ name: 'msvalidate.01', content: loaderData.bingVerification });
    }
    return {
      meta,
      links: [
        { rel: 'stylesheet', href: baseCss },
        { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'alternate', type: 'text/plain', href: '/llms.txt' },
      ],
    };
  },
  component: RootComponent,
});

function RootComponent() {
  const { holidaysEnabled } = Route.useLoaderData();
  return (
    <RootDocument holidaysEnabled={holidaysEnabled}>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children, holidaysEnabled }: { children: ReactNode; holidaysEnabled: boolean }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        {holidaysEnabled && <HolidaySnow />}
        <Scripts />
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
