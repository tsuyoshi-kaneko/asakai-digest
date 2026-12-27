/**
 * ビルドのあとの検査と、特設ページの変換で使う、記事ファイルの読み取り。
 * frontmatter と本文の切り分けは Astro の関数、値の形は本体と同じスキーマ（src/lib/digest-schema.ts）を使う。
 * 本体が受け付ける書き方を、検査だけが違う値に読まないようにする。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFrontmatter } from 'astro/markdown';
import { digestSchema, newestFirst } from '../src/lib/digest-schema.ts';

// Astro が ID を作るのに使っているものを、Astro から見た場所で読む。
const { slug: githubSlug } = await import(pathToFileURL(createRequire(import.meta.resolve('astro/markdown')).resolve('github-slugger')).href);

/** 記事の ID（URL になる）。Astro の glob の既定と同じ。`slug:` があればその値、無ければファイルの場所から。 */
export const digestId = (file, slug) => (slug
  ? String(slug)
  : file.replace(/\.md$/, '').split(sep).map((part) => githubSlug(part)).join('/').replace(/\/index$/, ''));

export function readArticles(dir = 'src/content/digests') {
  return readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith('.md') && !name.split(sep).some((part) => part.startsWith('.')))
    .map((name) => {
      const { frontmatter, content } = parseFrontmatter(readFileSync(join(dir, name), 'utf8'), { frontmatter: 'empty-with-spaces' });
      const { success, data, error } = digestSchema.safeParse(frontmatter);
      assert.ok(success, `${name}: ${error?.message}`);
      return { ...data, file: join(dir, name), id: digestId(name, frontmatter.slug), speakers: data.speakers ?? [], body: content.trim() };
    })
    .sort(newestFirst);
}
