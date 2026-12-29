import { createFileRoute } from '@tanstack/react-router';
import { createFromSource } from 'fumadocs-core/search/server';
import { source } from '@/lib/source';

const server = createFromSource(source, {
  language: 'english',
});

export const Route = createFileRoute('/api/search')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.has('query')) {
          const response = await server.GET(request);
          const headers = new Headers(response.headers);
          headers.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
          return new Response(response.body, { status: response.status, headers });
        }
        const response = await server.staticGET();
        const headers = new Headers(response.headers);
        headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
        return new Response(response.body, { status: response.status, headers });
      },
    },
  },
});
