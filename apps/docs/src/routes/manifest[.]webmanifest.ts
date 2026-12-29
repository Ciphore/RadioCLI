import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/manifest.webmanifest')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          JSON.stringify({
            name: 'RadioCLI Documentation',
            short_name: 'RadioCLI',
            description:
              'Documentation for the open-source RadioCLI terminal internet radio receiver.',
            start_url: '/',
            display: 'standalone',
            background_color: '#080808',
            theme_color: '#080808',
            icons: [
              {
                src: '/favicon.ico',
                sizes: 'any',
                type: 'image/x-icon',
              },
            ],
          }),
          {
            headers: {
              'Cache-Control': 'public, max-age=3600, s-maxage=86400',
              'Content-Type': 'application/manifest+json; charset=utf-8',
            },
          },
        ),
    },
  },
});
