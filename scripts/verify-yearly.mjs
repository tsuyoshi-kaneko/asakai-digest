/**
 * 特設ページ /2026/ の検査。ビルドの直後（postbuild）に、できた HTML を元の記事・データと照合する。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { hiddenHandles } from '../src/data/yearly-2026-settings.ts';
import { parseBlocks } from '../src/lib/blocks.ts';
import { aiNotice } from '../src/lib/meta.ts';
import { displayName } from '../src/lib/yearly-search.ts';
import {
  STATUS_LABEL, formatCount, isHeld, monthDay, resolveQuotes, summarizeYear, visiblePeople, weekId,
} from '../src/lib/yearly.ts';
import { readArticles } from './yearly-articles.mjs';

const dist = 'dist';
const base = (process.env.BASE || '/').replace(/\/$/, '');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const load = (route) => {
  const html = readFileSync(join(dist, route, 'index.html'), 'utf8');
  return { html, document: new DOMParser().parseFromString(html, 'text/html') };
};

const data = json('src/data/yearly-2026.json');
const { excluded, ...adopted } = json('src/data/yearly-2026-voices.json');
const articles = readArticles();
const { html, document } = load('2026');
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const year = summarizeYear(data);

/** <p> は改段落、<br> は段落の中の改行として、記事の文字に戻す。 */
function sourceText(element) {
  const inline = (node) =>
    node.nodeName === 'BR' ? '\n' : node.nodeType === 3 ? node.textContent : [...node.childNodes].map(inline).join('');
  return all('p', element).map(inline).join('\n\n');
}
const plain = (text) => text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/\n{3,}/g, '\n\n');

// 引用: 画面から取り出したものが、採用の一覧（＝記事）と順番まで一致する。
const options = { hidden: hiddenHandles, excluded };
const expectQuotes = (specs) =>
  resolveQuotes(specs, articles, options).map(({ spec, lines }) => ({
    article: spec.article,
    lines: lines.map(({ type, speaker, text }) => ({ type, speaker, text: plain(text) })),
  }));
const voices = all('.voice').map((card) => ({
  article: card.getAttribute('data-quote'),
  lines: all('.turn, .narration', card).map((block) =>
    block.classList.contains('narration')
      ? { type: 'narration', speaker: undefined, text: sourceText(block) }
      : { type: 'line', speaker: block.querySelector('.face-name').textContent, text: sourceText(block.querySelector('.speech')) },
  ),
}));
assert.deepEqual(voices, expectQuotes(adopted.voices), '一言が採用の一覧と違います');
const greetings = all('.greeting').map((figure) => ({
  article: figure.getAttribute('data-quote'),
  lines: all('blockquote', figure).map((quote) => ({
    type: quote.getAttribute('data-type'), speaker: quote.getAttribute('data-speaker'), text: sourceText(quote),
  })),
}));
assert.deepEqual(greetings, expectQuotes(adopted.greetings), '季節のあいさつが採用の一覧と違います');
for (const figure of all('.greeting')) {
  assert.ok(figure.textContent.includes('記事のAI要約から'), 'あいさつに出どころの表示がありません');
  const hrefs = all('a', figure).map((a) => a.getAttribute('href'));
  assert.deepEqual(hrefs, ['#ai-note', `${base}/digests/${figure.getAttribute('data-quote')}/`]);
}

// 引用の組み方をした要素は、上で照合したものと注記の写しだけ。
assert.equal(all('.speech, .narration').length, voices.flatMap((voice) => voice.lines).length);
assert.equal(all('blockquote, q').length, greetings.length + 1);
assert.equal(all('.week blockquote, .week .speech, .week .narration').length, 0, '年表の行に引用があります');

// 採用していない記事の文が、どこかに紛れていない。
const squash = (text) => text.replace(/\s+/g, '');
const page = squash(document.body.textContent);
const used = squash([...adopted.voices, ...adopted.greetings].flatMap((spec) => spec.blocks).map((block) => block.text).join('\n'));
for (const article of articles) {
  for (const block of parseBlocks(article.body)) {
    if (block.type === 'hold') continue;
    const text = squash(plain(block.text));
    if (text.length >= 14 && !used.includes(text)) assert.ok(!page.includes(text), `${article.id}: 採用していない文が載っています`);
  }
  const punchline = squash(article.punchline?.text ?? '');
  if (punchline && !used.includes(punchline)) assert.ok(!page.includes(punchline), `${article.id}: 採用していない punchline`);
}

// 年表: 全週がデータどおりに並び、行き先がいまの記事の有無と合う。
const rows = all('.week');
assert.deepEqual(rows.map((row) => row.id), data.weeks.map((week) => weekId(week.date)));
let toArticle = 0;
rows.forEach((row, i) => {
  const week = data.weeks[i];
  if (!isHeld(week)) {
    assert.equal(squash(row.textContent), squash(monthDay(week.date) + STATUS_LABEL[week.status]));
    assert.equal(all('a', row).length, 0);
    return;
  }
  const article = articles.find((item) => item.date === week.date);
  if (article) toArticle += 1;
  assert.equal(row.querySelector('.week-link').getAttribute('href'), article ? `${base}/digests/${article.id}/` : week.url);
  assert.equal(row.querySelector('.week-theme').textContent, week.theme);
  assert.equal(row.querySelector('.week-session').textContent, `第${week.session}回`);
});

// 数字、対象期間、取得日時、注記。
assert.deepEqual(
  all('.numbers-value').map((item) => item.textContent.replace(/[^\d,]/g, '')),
  [year.held.length, year.live, year.replay, year.participants].map(formatCount),
);
const text = document.body.textContent;
assert.ok(document.querySelector('.cover').textContent.includes(`${monthDay(data.period.to)}まで`));
assert.ok(document.querySelector('#numbers').textContent.includes(`${monthDay(data.period.to)}まで`));
const [, month, day] = data.fetchedAt.to.slice(0, 10).split('-').map(Number);
assert.ok(document.querySelector('#numbers').textContent.includes(`${month}月${day}日`), '取得日');
for (const selector of ['#ai-note', '#data-notes']) {
  const note = document.querySelector(selector).textContent;
  assert.ok(note.includes(aiNotice) && note.includes('引用元の各記事には、次の注記があります。'), `${selector}: AI 注記`);
}

// 登壇者。外した方の名前・ハンドル・画像は、HTML のどこにも残らない。
const people = visiblePeople(data, hiddenHandles);
assert.deepEqual(all('.person-name a').map((a) => a.textContent), people.map((person) => displayName(person.name)));
for (const person of data.people.filter((item) => !people.includes(item))) {
  assert.ok(!html.includes(person.handle), '外した方のハンドルが残っています');
  assert.ok(!text.includes(displayName(person.name)), '外した方の名前が残っています');
}
assert.doesNotMatch(html, /[\u{E000}-\u{F8FF}]/u, '端末によって四角に化ける文字があります');
assert.doesNotMatch(html, /user_id|rest_id|periscope|:::|AudioSpaceById/, '集計の元データが混ざっています');

// ページ内リンクの飛び先、特設と年一覧の行き来。
const ids = all('[id]').map((element) => element.id);
assert.equal(new Set(ids).size, ids.length, 'id が重複しています');
for (const link of all('a[href^="#"]')) assert.ok(ids.includes(link.getAttribute('href').slice(1)), `飛び先がありません: ${link.getAttribute('href')}`);
assert.equal(all('h1').length, 1);
const links = (doc) => all('main a', doc).map((a) => a.getAttribute('href'));
assert.ok(links(document).includes(`${base}/years/2026/`));
assert.ok(links(load('years/2026').document).includes(`${base}/2026/`));

console.log(`検証成功: 特設 /2026/ ${rows.length}週（記事 ${toArticle}、X ${year.held.length - toArticle}）、一言 ${voices.length}件、あいさつ ${greetings.length}件、登壇者 ${people.length}名`);
