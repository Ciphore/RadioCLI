import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/docs/page';
import browserCollections from 'collections/browser';
import { createDocsLink, getMDXComponents } from '@/components/mdx';
import { gitConfig } from '@/lib/shared';

export const docsClientLoader = browserCollections.docs.createClientLoader({
  id: 'docs',
  component(
    { toc, frontmatter, default: MdxContent },
    props: { path: string; markdownUrl: string; jsonLd: string },
  ) {
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: props.jsonLd }} />
        <DocsPage toc={toc} full={frontmatter.full}>
          <DocsTitle>{frontmatter.title}</DocsTitle>
          <DocsDescription className="mb-0">{frontmatter.description}</DocsDescription>
          <div className="flex flex-row items-center gap-2 border-b pb-6">
            <MarkdownCopyButton markdownUrl={props.markdownUrl} />
            <ViewOptionsPopover
              markdownUrl={props.markdownUrl}
              githubUrl={`https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/docs/content/docs/${props.path}`}
            />
          </div>
          <DocsBody>
            <MdxContent
              components={getMDXComponents({
                a: createDocsLink(props.path),
              })}
            />
          </DocsBody>
        </DocsPage>
      </>
    );
  },
});
