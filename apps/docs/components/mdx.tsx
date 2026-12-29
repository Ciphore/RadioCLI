import type { ComponentProps } from 'react';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';

function resolveRelativeDocHref(href: string | undefined, pagePath: string): string | undefined {
  if (!href || !href.startsWith('.')) return href;
  try {
    const resolved = new URL(href, `https://docs.local/docs/${pagePath}`);
    let pathname = resolved.pathname.replace(/\.mdx?$/i, '');
    if (pathname.endsWith('/index')) pathname = pathname.slice(0, -'/index'.length) || '/docs';
    return `${pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return href;
  }
}

export function createDocsLink(pagePath: string) {
  const BaseLink = defaultMdxComponents.a;
  return function DocsRelativeLink({ href, ...props }: ComponentProps<'a'>) {
    return <BaseLink {...props} href={resolveRelativeDocHref(href, pagePath)} />;
  };
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    ...components,
  } satisfies MDXComponents;
}

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
