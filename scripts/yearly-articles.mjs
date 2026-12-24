/** 特設ページの変換・検査で使う、記事ファイルの読み取り。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';

export function readArticles(dir = 'src/content/digests') {
  return readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const source = readFileSync(join(dir, name), 'utf8');
      const [, front] = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      const data = parseYaml(front);
      return { ...data, id: name.split(sep).join('/').slice(0, -3), speakers: data.speakers ?? [], body: source };
    });
}
