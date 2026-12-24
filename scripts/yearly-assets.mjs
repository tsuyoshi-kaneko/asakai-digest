/**
 * ページが読み込むテキストのファイル（JS・CSS・SVG・manifest など）を、参照をたどって集める。
 * ファイル名の字面ではなく、参照を URL として解決し、dist/ にあるかどうかで見る。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DOMParser } from 'linkedom';

const BINARY = /\.(?:png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mp[34]|webm|pdf|zip)$/i;
const NAME = /[\w./@-]+\.\w+/g;

/** あ、\u{3042}、CSS の \3042 と、\/ を文字に戻す。 */
export const decodeEscapes = (code) => code
  .replace(/\\(?:u\{?)?([0-9a-f]{4,6})\}?/gi, (raw, hex) => (parseInt(hex, 16) <= 0x10FFFF ? String.fromCodePoint(parseInt(hex, 16)) : raw))
  .replaceAll('\\/', '/');

/** コードの中で、ファイルを指していそうな文字。引用符と url( ) の中身は、空白を含んでいてもそのまま候補にする。 */
function referencesIn(code) {
  const text = decodeEscapes(code);
  const quoted = [/["'`]/, '"', "'", '`'].flatMap((mark) => text.split(mark));
  const urls = [...text.matchAll(/url\(\s*["']?([^"')]+)/g)].map(([, url]) => url);
  return [...quoted, ...urls, ...(text.match(NAME) ?? [])].filter((item) => item.length <= 300 && item.includes('.') && !item.includes('\n'));
}

function referencesInHtml(html) {
  const document = new DOMParser().parseFromString(html, 'text/html');
  return [...document.querySelectorAll('*')].flatMap((element) => [
    // <a> の行き先は読み込まれない。
    ...[...element.attributes].filter(({ name }) => !(element.nodeName === 'A' && name === 'href')).flatMap(({ name, value }) =>
      (name === 'srcset' || name === 'imagesrcset' ? value.split(',').map((item) => item.trim().split(/\s+/)[0]) : [value, ...referencesIn(value)])),
    ...(element.nodeName === 'SCRIPT' || element.nodeName === 'STYLE' ? referencesIn(element.textContent) : []),
  ]);
}

/** route のページから、読み込みをたどって着くファイル。 */
function reachable(dist, base, route) {
  const page = join(dist, route, 'index.html');
  const html = readFileSync(page, 'utf8');
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const origin = canonical ? new URL(canonical).origin : 'https://site.invalid';
  const pageUrl = `${origin}${base}/${route}/`;
  const found = new Set();
  const visit = (references, from) => {
    for (const reference of new Set(references)) {
      // JS の中の相対の参照は、そのファイルからのことも、ページからのこともある。
      for (const start of new Set([from, pageUrl])) {
        const url = URL.parse(reference, start);
        if (!url || url.origin !== origin) continue;
        let path;
        try { path = decodeURIComponent(url.pathname); } catch { continue; }
        for (const local of new Set([path, path.startsWith(`${base}/`) ? path.slice(base.length) : path])) {
          const target = join(dist, local);
          if (found.has(target) || target === page || target.includes('\0') || BINARY.test(target) || !existsSync(target) || !statSync(target).isFile()) continue;
          found.add(target);
          visit(referencesIn(readFileSync(target, 'utf8')), url.href);
        }
      }
    }
  };
  visit(referencesInHtml(html), pageUrl);
  return found;
}

/** 特設が読むファイルと、特設のフォルダーに置かれたファイル。shared は、年一覧も読む共通のもの。 */
export function yearlyAssets(dist, base, year = '2026') {
  const shared = reachable(dist, base, `years/${year}`);
  const beside = readdirSync(join(dist, year), { recursive: true })
    .map((name) => join(dist, year, name))
    .filter((file) => statSync(file).isFile() && !BINARY.test(file) && file !== join(dist, year, 'index.html'));
  return [...new Set([...reachable(dist, base, year), ...beside])]
    .map((file) => ({ name: relative(dist, file), text: readFileSync(file, 'utf8'), shared: shared.has(file) }));
}
