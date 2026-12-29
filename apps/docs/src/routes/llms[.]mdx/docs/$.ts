import { createFileRoute } from '@tanstack/react-router';
import { getLLMText, source } from '@/lib/source';

export const Route = createFileRoute('/llms.mdx/docs/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const segments = params._splat ? params._splat.split('/').filter(Boolean) : [];
        const slugs = segments.at(-1) === 'content.md' ? segments.slice(0, -1) : segments;
        const page = source.getPage(slugs.length ? slugs : undefined);
        if (!page) return new Response('Not found', { status: 404 });

        return new Response(await getLLMText(page), {
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
            'Content-Type': 'text/markdown; charset=utf-8',
          },
        });
      },
    },
  },
});
