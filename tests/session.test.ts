import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { sessionLabel } from '../src/lib/session.ts';

const digestsDir = join(import.meta.dirname, '../src/content/digests');

/** フロントマターの session: だけを読む。無ければ undefined。 */
function sessionIn(file: string): number | undefined {
  const markdown = readFileSync(join(digestsDir, file), 'utf8');
  const front = markdown.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(front, `${file}: フロントマターがありません`);
  const line = front[1].match(/^session:\s*(.+?)\s*$/m);
  return line ? Number(line[1]) : undefined;
}

// 検証済みの回数だけ。ここに無い記事には session を書かない。
const VERIFIED: Record<string, number> = {
  '2026-06-03.md': 306,
  '2026-05-20.md': 304,
  '2026-04-15.md': 300,
  '2026-04-22.md': 301,
  '2026-03-18.md': 298,
  '2026-02-04.md': 292,
  '2026-02-18.md': 294,
  '2026-01-28.md': 291,
  '2026-03-04.md': 296,
  '2026-03-11.md': 297,
  '2026-04-08.md': 299,
  '2026-05-13.md': 303,
  '2026-05-27.md': 305,
  '2026-06-10.md': 307,
  '2026-06-17.md': 308,
  '2026-06-24.md': 309,
  '2026-07-01.md': 310,
  '2026-07-08.md': 311,
  '2026-08-05.md': 315,
  '2026-08-19.md': 317,
  '2026-08-26.md': 318,
  '2026-09-09.md': 319,
  '2026-09-16.md': 320,
  '2026-09-23.md': 321,
  '2026-10-07.md': 322,
  '2026-10-14.md': 323,
  '2026-10-21.md': 324,
  '2026-10-28.md': 325,
  '2026-11-04.md': 326,
  '2026-11-11.md': 327,
  '2026-11-18.md': 328,
  '2026-11-25.md': 329,
  '2026-12-02.md': 330,
  '2026-12-09.md': 331,
  '2026-12-23.md': 332,
  '2026-12-30.md': 333,
  // 2022年はかねこさん確認済み（2026-11-30）。途中で消えた2022-10-05も1回と数える。
  '2022-07-20.md': 112,
  '2022-07-27.md': 113,
};

test('session label reads 第N回 and stays empty without a number', () => {
  assert.equal(sessionLabel(328), '第328回');
  assert.equal(sessionLabel(undefined), undefined);
  assert.equal(sessionLabel(0), undefined);
  assert.equal(sessionLabel(1.5), undefined);
});

test('only verified articles carry a session number', () => {
  for (const file of readdirSync(digestsDir).filter((f) => f.endsWith('.md'))) {
    assert.equal(sessionIn(file), VERIFIED[file], file);
  }
});

test('2022 articles carry the confirmed numbers', () => {
  assert.equal(sessionIn('2022-07-20.md'), 112);
  assert.equal(sessionIn('2022-07-27.md'), 113);
});
