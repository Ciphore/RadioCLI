import { createFileRoute } from '@tanstack/react-router';
import { getLLMText, source } from '@/lib/source';
import { absoluteUrl, repositoryUrl, siteDescription } from '@/lib/seo';

export const Route = createFileRoute('/llms-full.txt')({
  server: {
    handlers: {
      GET: async () => {
        const scanned = await Promise.all(source.getPages().map(getLLMText));
        const introduction = `# RadioCLI — complete documentation

> ${siteDescription}

- Website: ${absoluteUrl('/')}
- Repository: ${repositoryUrl}
- Documentation index: ${absoluteUrl('/llms.txt')}`;

        return new Response([introduction, ...scanned].join('\n\n---\n\n'), {
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400',
            'Content-Type': 'text/plain; charset=utf-8',
          },
        });
      },
    },
  },
});
