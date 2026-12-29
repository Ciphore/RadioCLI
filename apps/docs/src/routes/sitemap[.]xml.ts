import { createFileRoute } from '@tanstack/react-router';
import { absoluteUrl } from '@/lib/seo';
import { source } from '@/lib/source';

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => {
        const entries = [
          { url: absoluteUrl('/'), changefreq: 'monthly', priority: '1.0' },
          { url: absoluteUrl('/receivers'), changefreq: 'monthly', priority: '0.8' },
          ...source.getPages().map((page) => ({
            url: absoluteUrl(page.url),
            changefreq: page.url === '/docs/changelog' ? 'weekly' : 'monthly',
            priority: page.url === '/docs' ? '0.9' : '0.7',
          })),
        ];

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...entries.map(
            (entry) =>
              `  <url><loc>${escapeXml(entry.url)}</loc><changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`,
          ),
          '</urlset>',
          '',
        ].join('\n');

        return new Response(xml, {
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
            'Content-Type': 'application/xml; charset=utf-8',
          },
        });
      },
    },
  },
});
