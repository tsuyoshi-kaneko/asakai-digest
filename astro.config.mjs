// @ts-check
import { defineConfig } from 'astro/config';

// GitHub プロジェクトページ: https://tsuyoshi-kaneko.github.io/asakai-digest/
// site はオリジンだけ。base が /asakai-digest を足す。
const site = process.env.SITE || 'https://tsuyoshi-kaneko.github.io';
const base = process.env.BASE || '/asakai-digest';

export default defineConfig({
  site,
  base,
  // ディレクトリ index にする。GitHub Pages は /digests/2026-11-18/ を index.html で返す。
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
