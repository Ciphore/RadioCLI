import type { Metadata } from 'next';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { baseOptions } from '@/lib/layout.shared';
import Link from 'next/link';
import { socialImage } from '@/lib/seo';
import { vhsFont } from '@/lib/vhs-font';
import { receiverStyleNames } from '@/lib/receiver-engine';
import './receiver-names.css';
import { ReceiverGallery } from '@/components/receiver-gallery';

export const metadata: Metadata = {
  title: `${receiverStyleNames.length} Receiver Styles`,
  description: `Explore all ${receiverStyleNames.length} RadioCLI receiver styles, with their original palettes and supported theme colors. Animated directly from the terminal renderer.`,
  alternates: { canonical: '/receivers' },
  openGraph: {
    title: 'RadioCLI Receiver Styles',
    url: '/receivers',
    images: [socialImage],
    description: `${receiverStyleNames.length} animated receiver styles, original palettes, and supported theme colors.`,
  },
};

export default function ReceiversPage() {
  return (
    <HomeLayout {...baseOptions()} className="rc-marketing">
      <div className={`rc-home ${vhsFont.variable}`}>
        <div className="rc-shell rc-gallery-page">
          <Link className="rc-text-link" href="/">
            ← RadioCLI
          </Link>
          <ReceiverGallery />
          <div className="rc-gallery-note">
            <Link className="rc-text-link" href="/docs/getting-started/install">
              Install RadioCLI →
            </Link>
          </div>
        </div>
      </div>
    </HomeLayout>
  );
}
