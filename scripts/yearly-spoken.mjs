/**
 * サイト共通の部分（ヘッダー、フッター、共通の JS・CSS）に、記事のセリフが直接書かれていないかを見る。
 *
 * 共通の部分は特設と関係なく直されるので、控えと違うだけでは公開を止めない（知らせるだけ）。
 * 止めるのは、記事のセリフ1文がそのまま入っているときだけ。照合する相手は、いまの記事ではなく
 * 記録（yearly-spoken.json）にする。あとから記事を足したり直したりしても、公開の可否が変わらないように。
 * 記録は文そのものではなく SHA-256 の一部。文の長さごとに、書き出し10文字の分（6桁）と全体の分（10桁）を並べる。
 *
 *   npm run yearly:spoken   いまの記事から記録を作り直す（足した記事のセリフも見張りたいとき）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBlocks } from '../src/lib/blocks.ts';
import { sha256 } from '../src/lib/yearly.ts';
import { readArticles } from './articles.mjs';

const FILE = new URL('./yearly-spoken.json', import.meta.url);
/** これより短い文は、サイトの文と偶然同じになりうるので数えない。 */
const SHORTEST = 10;
/** だれのことばとも言えない、決まったあいさつ。 */
const GREETING = /^.{0,6}(?:ありがとうございま|おはようございま|よろしくお願い|お願いしま|すみません|お待ちして)/;

/** 句読点・空白・記号と、全角半角の違いを除いた文字。 */
export const letters = (text) => text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
const head = (text) => sha256(text.slice(0, SHORTEST)).slice(0, 6);
const mark = (text) => sha256(text).slice(0, 10);

function record(articles) {
  const seen = new Map();
  for (const { id, body } of articles) {
    for (const block of parseBlocks(body)) {
      if (block.type !== 'line') continue;
      for (const sentence of block.text.split(/(?<=[。！？!?」])|\n+/)) {
        const key = letters(sentence);
        if (key.length >= SHORTEST && !GREETING.test(key)) seen.set(key, (seen.get(key) ?? new Set()).add(id));
      }
    }
  }
  const lengths = {};
  // いくつもの記事に出てくる文は、決まった言い回しなので除く。
  for (const [key, ids] of seen) if (ids.size === 1) (lengths[key.length] ??= []).push(head(key) + mark(key));
  return Object.fromEntries(Object.entries(lengths).map(([length, marks]) => [length, marks.sort().join('')]));
}

/** 書き出し → [長さ, 全体] の一覧。長い文章でも、書き出しの合うところだけを調べれば済む。 */
function load() {
  const spoken = new Map();
  for (const [length, marks] of Object.entries(JSON.parse(readFileSync(FILE, 'utf8')))) {
    for (const [, start, whole] of marks.matchAll(/(.{6})(.{10})/g)) spoken.set(start, [...(spoken.get(start) ?? []), [Number(length), whole]]);
  }
  return spoken;
}
let known;

/** text の中にそのまま入っている、記録したセリフの文。limit 件見つけたら終わる。 */
export function spokenIn(text, limit = Infinity) {
  known ??= load();
  const flat = letters(text);
  const found = new Set();
  for (let i = 0; i + SHORTEST <= flat.length && found.size < limit; i += 1) {
    for (const [length, whole] of known.get(head(flat.slice(i, i + SHORTEST))) ?? []) {
      const part = flat.slice(i, i + length);
      if (part.length === length && mark(part) === whole) found.add(part);
    }
  }
  return [...found];
}

/** 改変試験に混ぜる短い一文。記録にあり、現在の掲載文と重ならないものを使う。 */
export function unusedSpokenLine(articles, published) {
  for (const { body } of articles) {
    for (const block of parseBlocks(body)) {
      if (block.type !== 'line') continue;
      const text = block.text;
      if (/^[ぁ-んァ-ヶー一-龠、]{10,30}。$/u.test(text) && !published.includes(text) && spokenIn(text, 1).length) return text;
    }
  }
  throw new Error('改変試験用の、未採用で記録にある短いセリフがありません');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = record(readArticles());
  writeFileSync(FILE, `${JSON.stringify(result, null, 1)}\n`);
  console.log(`記録しました: ${Object.values(result).join('').length / 16}文`);
}
