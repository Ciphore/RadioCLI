import { createMiddleware, createStart } from '@tanstack/react-start';
import { isMarkdownPreferred } from 'fumadocs-core/negotiation';
import { docsRoute } from '@/lib/shared';
import { getLLMText, source } from '@/lib/source';

const markdownHeaders = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400',
  'Content-Type': 'text/markdown; charset=utf-8',
};

function slugsFromDocsPath(pathname: string): string[] | null {
  if (pathname === docsRoute || pathname === `${docsRoute}/`) return [];
  if (!pathname.startsWith(`${docsRoute}/`)) return null;
  return pathname
    .slice(docsRoute.length + 1)
    .replace(/\/$/, '')
    .split('/')
    .filter(Boolean);
}

const markdownNegotiation = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname.startsWith(`${docsRoute}/`) && pathname.endsWith('.md')) {
    const stripped = pathname.slice(0, -'.md'.length);
    const slugs = slugsFromDocsPath(stripped);
    if (slugs !== null) {
      const page = source.getPage(slugs.length ? slugs : undefined);
      if (page) return new Response(await getLLMText(page), { headers: markdownHeaders });
    }
  }

  if (pathname === `${docsRoute}.md`) {
    const page = source.getPage(undefined);
    if (page) return new Response(await getLLMText(page), { headers: markdownHeaders });
  }

  if (isMarkdownPreferred(request)) {
    const slugs = slugsFromDocsPath(pathname);
    if (slugs !== null) {
      const page = source.getPage(slugs.length ? slugs : undefined);
      if (page) return new Response(await getLLMText(page), { headers: markdownHeaders });
    }
  }

  return next();
});

export const startInstance = createStart(() => ({
  requestMiddleware: [markdownNegotiation],
}));
