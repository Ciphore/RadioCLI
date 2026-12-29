import { createFileRoute } from '@tanstack/react-router';
import { generateOGImage } from 'fumadocs-ui/og/takumi';
import { source } from '@/lib/source';
import { appName } from '@/lib/shared';

export const Route = createFileRoute('/og/docs/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const segments = params._splat ? params._splat.split('/').filter(Boolean) : [];
        const slugs = segments.at(-1) === 'image.png' ? segments.slice(0, -1) : segments;
        const page = source.getPage(slugs.length ? slugs : undefined);
        if (!page) return new Response('Not found', { status: 404 });

        const image = generateOGImage({
          title: page.data.title,
          description: page.data.description,
          site: appName,
          width: 1200,
          height: 630,
          format: 'png',
        });
        const headers = new Headers(image.headers);
        headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
        return new Response(image.body, { status: image.status, headers });
      },
    },
  },
});
