import { defineConfig } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import mdx from 'fumadocs-mdx/vite';
import { nitro } from 'nitro/vite';
import * as MdxConfig from './source.config.ts';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    mdx(MdxConfig),
    tailwindcss(),
    tanstackStart({
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: true,
        crawlLinks: true,
        filter: ({ path }) => !path.includes('#'),
      },
      pages: [
        { path: '/' },
        { path: '/receivers' },
        { path: '/docs' },
        { path: '/llms.txt' },
        { path: '/llms-full.txt' },
        { path: '/llms.mdx' },
        { path: '/robots.txt' },
        { path: '/sitemap.xml' },
        { path: '/manifest.webmanifest' },
      ],
    }),
    nitro(),
    react(),
  ],
});
