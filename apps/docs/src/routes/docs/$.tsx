import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { useFumadocsLoader } from 'fumadocs-core/source/client';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { baseOptions } from '@/lib/layout.shared';
import { FumadocsShell } from '@/src/components/fumadocs-shell';
import { docsClientLoader } from '@/src/components/docs-client-loader';
import globalCss from '@/src/styles/global.css?url';

const serverLoader = createServerFn({ method: 'GET' })
  .validator((slugs: string[]) => slugs)
  .handler(async ({ data: slugs }) => {
    const [{ getPageImage, getPageMarkdownUrl, source }, { absoluteUrl, getDocsJsonLd, getPageSeoTitle, serializeJsonLd }] =
      await Promise.all([import('@/lib/source'), import('@/lib/seo')]);
    const page = source.getPage(slugs.length ? slugs : undefined);
    if (!page) throw notFound();

    const seoTitle = getPageSeoTitle(page.url, page.data.title);
    const markdownUrl = getPageMarkdownUrl(page).url;
    const imageUrl = getPageImage(page).url;

    return {
      path: page.path,
      url: page.url,
      seoTitle,
      description: page.data.description ?? '',
      markdownUrl,
      imageUrl,
      absoluteImageUrl: absoluteUrl(imageUrl),
      canonical: absoluteUrl(page.url),
      jsonLd: serializeJsonLd(getDocsJsonLd(page)),
      pageTree: await source.serializePageTree(source.getPageTree()),
    };
  });

export const Route = createFileRoute('/docs/$')({
  loader: async ({ params }) => {
    const slugs = params._splat ? params._splat.split('/').filter(Boolean) : [];
    const [data, { docsClientLoader: clientLoader }] = await Promise.all([
      serverLoader({ data: slugs }),
      import('@/src/components/docs-client-loader'),
    ]);
    await clientLoader.preload(data.path);
    return data;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const fullTitle = `${loaderData.seoTitle} | RadioCLI`;
    return {
      meta: [
        { title: fullTitle },
        { name: 'description', content: loaderData.description },
        { property: 'og:title', content: loaderData.seoTitle },
        { property: 'og:description', content: loaderData.description },
        { property: 'og:image', content: loaderData.absoluteImageUrl },
        { property: 'og:type', content: 'article' },
        { property: 'og:url', content: loaderData.canonical },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: loaderData.seoTitle },
        { name: 'twitter:description', content: loaderData.description },
        { name: 'twitter:image', content: loaderData.absoluteImageUrl },
      ],
      links: [
        { rel: 'canonical', href: loaderData.canonical },
        { rel: 'stylesheet', href: globalCss },
        { rel: 'alternate', type: 'text/markdown', href: loaderData.markdownUrl },
      ],
    };
  },
  component: DocsPageComponent,
});

function DocsPageComponent() {
  const data = useFumadocsLoader(Route.useLoaderData());
  const Content = docsClientLoader.getComponent(data.path);

  return (
    <FumadocsShell>
      <DocsLayout tree={data.pageTree} {...baseOptions()}>
        <Content path={data.path} markdownUrl={data.markdownUrl} jsonLd={data.jsonLd} />
      </DocsLayout>
    </FumadocsShell>
  );
}
