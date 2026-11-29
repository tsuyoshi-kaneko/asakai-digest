import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CATEGORIES, RULES, TAGS, TAG_NAMES, categoryOf, tagOrder } from '../src/data/tags.ts';

const digestsDir = join(import.meta.dirname, '../src/content/digests');

/** フロントマターの tags: だけを読む（YAMLのブロック形式のリスト）。 */
function tagsIn(markdown: string): string[] {
  const front = markdown.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(front, 'フロントマターがありません');
  const lines = front[1].split('\n');
  const start = lines.findIndex((line) => /^tags:\s*$/.test(line));
  assert.notEqual(start, -1, 'tags: がありません');
  const tags: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const item = line.match(/^\s+-\s+(.+?)\s*$/);
    if (!item) break;
    tags.push(item[1].replace(/^(["'])(.*)\1$/, '$2'));
  }
  return tags;
}

const articles = readdirSync(digestsDir)
  .filter((file) => file.endsWith('.md'))
  .map((file) => ({ file, tags: tagsIn(readFileSync(join(digestsDir, file), 'utf8')) }));

test('categories have unique ids and labels', () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.id)).size, CATEGORIES.length);
  assert.equal(new Set(CATEGORIES.map((c) => c.label)).size, CATEGORIES.length);
});

test('every tag belongs to exactly one defined category', () => {
  const ids = new Set(CATEGORIES.map((c) => c.id));
  for (const tag of TAGS) {
    assert.equal(typeof tag.category, 'string', `${tag.name}: category は1つだけ`);
    assert.ok(ids.has(tag.category), `${tag.name}: 未定義の大分類 ${tag.category}`);
    assert.equal(categoryOf(tag.name)?.id, tag.category);
  }
});

test('tag names are unique, even ignoring case and spaces', () => {
  const normalized = TAG_NAMES.map((name) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ''));
  assert.equal(new Set(normalized).size, TAG_NAMES.length, '同じ名前のタグが2つあります');
  assert.ok(!(CATEGORIES.map((c) => c.label) as string[]).some((label) => TAG_NAMES.includes(label)),
    '大分類の名前をそのままタグにしない');
});

test('every tag has a definition and criteria', () => {
  for (const tag of TAGS) {
    for (const key of ['definition', 'apply', 'avoid'] as const) {
      assert.ok(tag[key].trim().length > 0, `${tag.name}: ${key} が空`);
    }
  }
});

test('every category has at least one tag', () => {
  for (const category of CATEGORIES) {
    assert.ok(TAGS.some((tag) => tag.category === category.id), `${category.label} にタグがありません`);
  }
});

test('article tags are defined, unique, and within the limit', () => {
  assert.ok(articles.length > 0);
  for (const { file, tags } of articles) {
    assert.ok(tags.length >= RULES.minPerArticle, `${file}: タグがありません`);
    assert.ok(tags.length <= RULES.maxPerArticle, `${file}: タグは${RULES.maxPerArticle}個まで`);
    assert.equal(new Set(tags).size, tags.length, `${file}: タグが重複しています`);
    for (const tag of tags) {
      assert.ok(TAG_NAMES.includes(tag), `${file}: 定義に無いタグ「${tag}」`);
    }
  }
});

test('reserved tags are not used yet, and used tags are not reserved', () => {
  const used = new Set(articles.flatMap((article) => article.tags));
  for (const tag of TAGS) {
    if (tag.reserved) assert.ok(!used.has(tag.name), `${tag.name}: 記事に付けたら reserved を外す`);
    else assert.ok(used.has(tag.name), `${tag.name}: どの記事にも無いなら reserved にする`);
  }
});

test('tag order follows categories', () => {
  const sorted = [...TAG_NAMES].sort((a, b) => tagOrder(a) - tagOrder(b));
  const categoryIndexes = sorted.map((name) => CATEGORIES.findIndex((c) => c.id === categoryOf(name)?.id));
  assert.deepEqual(categoryIndexes, [...categoryIndexes].sort((a, b) => a - b));
});
