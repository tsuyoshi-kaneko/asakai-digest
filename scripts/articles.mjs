/**
 * ビルドのあとの検査と、特設ページの変換で使う、記事ファイルの読み取り。
 * 値の形・ID・並びは本体と同じもの（src/lib/digest-schema.ts）を通し、本体が受け付ける書き方を検査だけが違う値に読まないようにする。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { parseDocument } from 'yaml';
import { digestId, digestSchema, newestFirst } from '../src/lib/digest-schema.ts';

export function readArticles(dir = 'src/content/digests') {
  return readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith('.md') && !name.split(sep).some((part) => part.startsWith('.')))
    .map((name) => {
      const body = readFileSync(join(dir, name), 'utf8');
      const front = body.match(/^﻿?\s*---([\s\S]*?\n)---/);
      assert.ok(front, `${name}: frontmatter がありません`);
      // 読み取りの設定は Astro と同じ。引用符のない日付は Date になり、スキーマが文字に戻す。
      const yaml = parseDocument(front[1], { customTags: ['timestamp'], merge: true, schema: 'core' });
      if (yaml.errors.length > 0) throw yaml.errors[0];
      const { success, data, error } = digestSchema.safeParse(yaml.toJS());
      assert.ok(success, `${name}: ${error?.message}`);
      return { ...data, id: digestId(name), speakers: data.speakers ?? [], body };
    })
    .sort(newestFirst);
}
