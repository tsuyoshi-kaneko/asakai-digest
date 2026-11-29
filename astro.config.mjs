// @ts-check
import { defineConfig } from 'astro/config';

// 公開URL。Cloudflare Pages / Vercel / GitHub Pages では環境変数 SITE を設定する。
const site = process.env.SITE || 'https://inhouse-asa.pages.dev';
// プロジェクトページ（https://user.github.io/repo/）のときだけ BASE=/repo/ を渡す。
const base = process.env.BASE || '/';

export default defineConfig({
  site,
  base,
  trailingSlash: 'never',
});
