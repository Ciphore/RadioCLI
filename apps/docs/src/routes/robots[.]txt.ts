import { createFileRoute } from '@tanstack/react-router';
import { absoluteUrl } from '@/lib/seo';

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () => {
        const body = [
          'User-Agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /og/',
          `Host: ${absoluteUrl('/')}`,
          `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
          '',
        ].join('\n');

        return new Response(body, {
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
            'Content-Type': 'text/plain; charset=utf-8',
          },
        });
      },
    },
  },
});
