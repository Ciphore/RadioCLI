import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { baseOptions } from '@/lib/layout.shared';
import { socialImage } from '@/lib/seo-meta';
import { receiverStyleNames } from '@/lib/receiver-meta';
import { ReceiverGallery } from '@/components/receiver-gallery';
import { FumadocsShell } from '@/src/components/fumadocs-shell';
import globalCss from '@/src/styles/global.css?url';
import receiverNamesCss from '@/src/styles/receiver-names.css?url';

const getReceiversMeta = createServerFn({ method: 'GET' }).handler(async () => {
  const { absoluteUrl } = await import('@/lib/seo');
  return {
    canonical: absoluteUrl('/receivers'),
    socialImageUrl: absoluteUrl(socialImage.url),
  };
});

export const Route = createFileRoute('/receivers')({
  loader: () => getReceiversMeta(),
  head: ({ loaderData }) => {
    const title = `${receiverStyleNames.length} Receiver Styles | RadioCLI`;
    const description = `Explore all ${receiverStyleNames.length} RadioCLI receiver styles, with their original palettes and supported theme colors. Animated directly from the terminal renderer.`;
    const canonical = loaderData?.canonical ?? '/receivers';
    const image = loaderData?.socialImageUrl ?? socialImage.url;
    return {
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:title', content: 'RadioCLI Receiver Styles' },
        { property: 'og:url', content: canonical },
        { property: 'og:image', content: image },
        {
          property: 'og:description',
          content: `${receiverStyleNames.length} animated receiver styles, original palettes, and supported theme colors.`,
        },
      ],
      links: [
        { rel: 'canonical', href: canonical },
        { rel: 'stylesheet', href: globalCss },
        { rel: 'stylesheet', href: receiverNamesCss },
        {
          rel: 'preload',
          href: '/fonts/VT323-Regular.woff2',
          as: 'font',
          type: 'font/woff2',
          crossOrigin: 'anonymous',
        },
      ],
    };
  },
  component: ReceiversPage,
});

function ReceiversPage() {
  return (
    <FumadocsShell>
      <HomeLayout {...baseOptions()} className="rc-marketing">
        <div className="rc-home">
          <div className="rc-shell rc-gallery-page">
            <Link className="rc-text-link" to="/">
              ← RadioCLI
            </Link>
            <ReceiverGallery />
            <div className="rc-gallery-note">
              <Link className="rc-text-link" to="/docs/$" params={{ _splat: 'getting-started/install' }}>
                Install RadioCLI →
              </Link>
            </div>
          </div>
        </div>
      </HomeLayout>
    </FumadocsShell>
  );
}
