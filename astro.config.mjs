// @ts-check
import { defineConfig } from 'astro/config';
import remarkCallouts from './src/plugins/remark-callouts.mjs';
import rehypeExternalLinks from './src/plugins/rehype-external-links.mjs';

const site = process.env.SITE_URL ?? 'https://mechwii.github.io';
const base = process.env.BASE_PATH ?? '/mechops';

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  markdown: {
    remarkPlugins: [remarkCallouts],
    rehypePlugins: [[rehypeExternalLinks, { base }]],
    shikiConfig: {
      themes: { light: 'github-light', dark: 'vesper' },
      wrap: false,
    },
  },
  build: { format: 'directory' },
});
