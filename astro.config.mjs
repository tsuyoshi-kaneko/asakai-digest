// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

// GitHub Pages の独自ドメイン直下で公開する。
const site = process.env.SITE || 'https://asakai.kaneko.work';
const base = process.env.BASE || '/';

export default defineConfig({
  site,
  base,
  integrations: [sitemap()],
  // ディレクトリ index にする。GitHub Pages は /digests/2026-11-18/ を index.html で返す。
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
