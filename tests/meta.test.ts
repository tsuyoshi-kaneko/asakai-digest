import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { articleImagePath, summarize } from '../src/lib/meta.ts';
import { verifySitemap } from '../scripts/verify-meta.mjs';

test('article image paths are files, with a URL-encoded slug', () => {
  assert.equal(articleImagePath('2026-11-25'), '/og/2026-11-25.png');
  assert.equal(articleImagePath('朝 会'), '/og/%E6%9C%9D%20%E4%BC%9A.png');
});

test('meta descriptions flatten whitespace and truncate long leads', () => {
  assert.equal(summarize('  朝会の\n 話。 '), '朝会の 話。');
  assert.equal(summarize('話'.repeat(140)), '話'.repeat(140));
  assert.equal(summarize('話'.repeat(141)), `${'話'.repeat(139)}…`);
});

for (const base of ['/', '/archive/']) {
  test(`sitemap follows robots and includes exactly the published URLs under ${base}`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'digest-sitemap-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const root = new URL(base, 'https://example.org');
    const article = new URL('digests/2026-11-25/', root).href;
    const pages = new Set([root.href, article]);
    const robots = (url: string) => writeFileSync(join(dir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${url}\n`);
    const sitemap = (...urls: string[]) => writeFileSync(join(dir, 'sitemap-0.xml'),
      `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`);
    robots(new URL('sitemap-index.xml', root).href);
    writeFileSync(join(dir, 'sitemap-index.xml'),
      `<sitemapindex><sitemap><loc>${root.href}sitemap-0.xml</loc></sitemap></sitemapindex>`);
    sitemap(root.href, article);
    assert.doesNotThrow(() => verifySitemap(dir, root, pages));
    for (const urls of [[root.href], [root.href, article, `${root.href}404/`], [root.href, '/digests/2026-11-25/']]) {
      sitemap(...urls);
      assert.throws(() => verifySitemap(dir, root, pages));
    }
    sitemap(root.href, article);
    robots(new URL('wrong-index.xml', root).href);
    assert.throws(() => verifySitemap(dir, root, pages));
  });
}
