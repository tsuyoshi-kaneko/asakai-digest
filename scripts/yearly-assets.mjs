/**
 * dist/ のうち、ページ（HTML）でないテキストのファイルを全部集め、特設との関係で分ける。
 *   own    特設だけが読むものと、特設のフォルダーに置かれたもの
 *   shared 年一覧も読む、サイト共通のもの
 *   other  どちらからの参照も見つからないもの
 * 拡張子では選ばない。画像などは、中身がテキストかどうかで外す。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { DOMParser } from 'linkedom';

/** \u3042、\u{3042}、\x41、CSS の \3042 と、\/ を文字に戻す。 */
export const decodeEscapes = (code) => code
  .replace(/\\x([0-9a-f]{2})/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/\\(?:u\{?)?([0-9a-f]{4,6})\}?/gi, (raw, hex) => (parseInt(hex, 16) <= 0x10FFFF ? String.fromCodePoint(parseInt(hex, 16)) : raw))
  .replaceAll('\\/', '/');

/** 中身が UTF-8 のテキストなら文字、画像や書体などなら undefined。 */
export function textOf(buffer) {
  if (buffer.includes(0)) return undefined;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { return undefined; }
}

/** コードの中で、ファイルを指していそうな文字。引用符と url( ) の中身は、拡張子が無くても、空白を含んでいても候補にする。 */
function referencesIn(code) {
  const text = decodeEscapes(code).replace(/\$\{[^{}]*\}/g, '`');
  const quoted = [/["'`]/, '"', "'", '`'].flatMap((mark) => text.split(mark));
  const urls = [...text.matchAll(/url\(\s*["']?([^"')]+)/g)].map(([, url]) => url);
  return [...quoted, ...urls, ...(text.match(/[\w./@-]+\.\w+/g) ?? [])].filter((item) => item && item.length <= 300 && !item.includes('\n'));
}

function referencesInHtml(html) {
  const document = new DOMParser().parseFromString(html, 'text/html');
  return [...document.querySelectorAll('*')].flatMap((element) => [
    ...[...element.attributes].flatMap(({ name, value }) =>
      (name === 'srcset' || name === 'imagesrcset' ? value.split(',').map((item) => item.trim().split(/\s+/)[0]) : [value, ...referencesIn(value)])),
    ...(element.nodeName === 'SCRIPT' || element.nodeName === 'STYLE' ? referencesIn(element.textContent) : []),
  ]);
}

/** route のページから、参照をたどって着くファイルの名前。参照は URL として解決し、files にあるかどうかで見る。 */
function reachable(files, dist, base, route) {
  const html = readFileSync(join(dist, route, 'index.html'), 'utf8');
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
          const name = local.slice(1);
          if (found.has(name) || !files.has(name)) continue;
          found.add(name);
          visit(referencesIn(files.get(name)), url.href);
        }
      }
    }
  };
  visit(referencesInHtml(html), pageUrl);
  return found;
}

export function yearlyAssets(dist, base, year = '2026') {
  const files = new Map(readdirSync(dist, { recursive: true })
    .filter((name) => !name.endsWith('.html') && statSync(join(dist, name)).isFile())
    .map((name) => [name.split(sep).join('/'), textOf(readFileSync(join(dist, name)))])
    .filter(([, text]) => text !== undefined));
  const shared = reachable(files, dist, base, `years/${year}`);
  const own = reachable(files, dist, base, year);
  return [...files].map(([name, text]) => ({
    name, text, scope: shared.has(name) ? 'shared' : own.has(name) || name.startsWith(`${year}/`) ? 'own' : 'other',
  }));
}
