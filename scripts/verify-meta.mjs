import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import sharp from 'sharp';
import { parse as parseYaml } from 'yaml';
import { siteName, summarize } from '../src/lib/meta.ts';

const read = (file) => readFileSync(file, 'utf8');
const parser = new DOMParser();

function localFile(dist, root, url) {
  assert.ok(url.startsWith(root.href), `公開 URL の外です: ${url}`);
  return join(dist, decodeURIComponent(new URL(url).pathname.slice(root.pathname.length)));
}

export function verifySitemap(dist, root, pages) {
  const index = new URL('sitemap-index.xml', root).href;
  const robots = read(join(dist, 'robots.txt'));
  assert.match(robots, /^User-agent:\s*\*\s*$/mi);
  assert.match(robots, /^Allow:\s*\/\s*$/mi);
  assert.deepEqual([...robots.matchAll(/^Sitemap:\s*(\S+)\s*$/gmi)].map((m) => m[1]), [index]);

  function locations(url, selector) {
    const xml = parser.parseFromString(read(localFile(dist, root, url)), 'text/xml');
    const locs = [...xml.querySelectorAll(selector)].map((loc) => loc.textContent.trim());
    assert.ok(locs.length > 0, `空の sitemap: ${url}`);
    return locs;
  }

  const urls = locations(index, 'sitemapindex > sitemap > loc').flatMap((url) =>
    locations(url, 'urlset > url > loc'),
  );
  // 完全一致で、404・余分な URL と、記事・タグ・年ページの漏れをどちらも検出する。
  assert.deepEqual(urls.sort(), [...pages].sort(), 'sitemap と公開ページの URL が一致しません');
}

function readArticles() {
  const dir = 'src/content/digests';
  const articles = new Map();
  for (const file of readdirSync(dir, { recursive: true }).filter((name) => name.endsWith('.md'))) {
    const front = read(join(dir, file)).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    assert.ok(front, `${file}: frontmatter がありません`);
    articles.set(file.split(sep).join('/').slice(0, -3), parseYaml(front[1]));
  }
  return articles;
}

function verifyPage(file, root, route, article) {
  const head = parser.parseFromString(read(file), 'text/html').head;
  function value(selector, attr) {
    const nodes = head.querySelectorAll(selector);
    assert.equal(nodes.length, 1, `${file}: ${selector}`);
    const content = attr ? nodes[0].getAttribute(attr) : nodes[0].textContent;
    assert.ok(content?.trim(), `${file}: 空の ${selector}`);
    return content;
  }
  const property = (key) => value(`meta[property="${key}"]`, 'content');
  const meta = (key) => value(`meta[name="${key}"]`, 'content');
  const link = (rel) => value(`link[rel="${rel}"]`, 'href');
  const url = new URL(route, root).href;
  const title = value('title');
  const description = meta('description');
  assert.equal(link('canonical'), url);
  assert.equal(property('og:url'), url);
  assert.equal(property('og:locale'), 'ja_JP');
  assert.equal(property('og:type'), article ? 'article' : 'website');
  assert.equal(property('og:site_name'), siteName);
  assert.equal(property('og:title'), title);
  assert.equal(property('og:description'), description);
  assert.equal(meta('twitter:card'), 'summary_large_image');
  assert.equal(meta('twitter:title'), title);
  assert.equal(meta('twitter:description'), description);
  assert.equal(meta('theme-color'), '#fafbfb');
  assert.ok(!head.querySelector('meta[name="twitter:site"]'));

  let imagePath = 'og.png';
  if (article) {
    assert.ok(title.includes(article.title), `${file}: 記事タイトル`);
    assert.equal(description, summarize(article.lead));
    assert.ok(property('og:image:alt').includes(article.title));
    assert.equal(property('article:published_time'), article.date);
    imagePath = `og/${route.slice('digests/'.length, -1)}.png`;
  }
  if (route === '2026/') {
    imagePath = '2026/og.png';
    assert.ok(property('og:image:alt').includes('2026年の振り返り'), `${file}: 特設の代替文`);
  }
  const image = new URL(imagePath, root).href;
  assert.equal(property('og:image'), image);
  assert.equal(meta('twitter:image'), image);
  assert.equal(property('og:image:width'), '1200');
  assert.equal(property('og:image:height'), '630');
  assert.equal(meta('twitter:image:alt'), property('og:image:alt'));

  for (const [selector, filename] of [
    ['link[rel="icon"][type="image/svg+xml"]', 'favicon.svg'],
    ['link[rel="icon"][type="image/png"][sizes="32x32"]', 'favicon-32.png'],
    ['link[rel="apple-touch-icon"]', 'apple-touch-icon.png'],
    ['link[rel="manifest"]', 'site.webmanifest'],
  ]) {
    assert.equal(new URL(value(selector, 'href'), url).href, new URL(filename, root).href);
  }
  return image;
}

async function verifyPng(file, width, height, opaque = false) {
  const info = await sharp(file).metadata();
  assert.deepEqual([info.format, info.width, info.height], ['png', width, height], file);
  if (opaque) assert.ok(!info.hasAlpha || (await sharp(file).stats()).isOpaque, file);
}

async function main() {
  const dist = 'dist';
  const base = (process.env.BASE || '/').replace(/\/$/, '');
  const root = new URL(`${base}/`, process.env.SITE || 'https://asakai.kaneko.work');
  const articles = readArticles();
  const pages = new Set();
  const images = new Set();
  for (const file of readdirSync(dist, { recursive: true }).filter((name) => name.endsWith('.html'))) {
    const is404 = file === '404.html';
    const route = file.split(sep).join('/').replace(/index\.html$/, '');
    const id = route.match(/^digests\/(.+)\/$/)?.[1];
    const article = articles.get(id);
    if (id) assert.ok(article, `${file}: 対応する記事がありません`);
    images.add(verifyPage(join(dist, file), root, route, article));
    if (!is404) pages.add(new URL(route, root).href);
  }
  const expected = new Set(['', 'tags/', '2026/']);
  for (const [id, article] of articles) {
    expected.add(`digests/${id}/`);
    expected.add(`years/${article.date.slice(0, 4)}/`);
    for (const tag of article.tags) expected.add(`tags/${encodeURIComponent(tag)}/`);
  }
  for (const route of expected) assert.ok(pages.has(new URL(route, root).href), `未出力: ${route}`);
  for (const image of images) await verifyPng(localFile(dist, root, image), 1200, 630);
  await verifyPng(join(dist, 'favicon-32.png'), 32, 32);
  await verifyPng(join(dist, 'apple-touch-icon.png'), 180, 180, true);
  assert.ok(existsSync(join(dist, 'favicon.svg')));

  const manifestUrl = new URL('site.webmanifest', root);
  const manifest = JSON.parse(read(localFile(dist, root, manifestUrl.href)));
  assert.equal(new URL(manifest.start_url, manifestUrl).href, root.href);
  assert.equal(manifest.name, siteName);
  assert.ok(manifest.short_name);
  assert.equal(manifest.lang, 'ja');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#fafbfb');
  assert.equal(manifest.background_color, '#fafbfb');
  assert.ok(manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    const [width, height] = icon.sizes.split('x').map(Number);
    await verifyPng(localFile(dist, root, new URL(icon.src, manifestUrl).href), width, height);
  }

  verifySitemap(dist, root, pages);
  console.log(`検証成功: 公開 ${pages.size} ページ、記事 ${articles.size} 本、OGP ${images.size} 枚、アイコン、manifest、robots、sitemap (${root.href})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
