/**
 * verify-yearly.mjs が、わざと壊したページをきちんと見つけるかを試す。
 *
 *   npm run build && npm run verify:yearly:mutations
 *
 * dist/ の HTML をメモリーの中だけで書き換え、狙った理由で検査が落ちることを確かめる。
 * dist/ が要るので npm test には入れず、公開時にも動かさない。検査を直したら手元で動かす。
 */
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { noticeIsOpen } from '../src/lib/yearly.ts';
import { loadInputs, verifyYearly } from './verify-yearly.mjs';

const inputs = loadInputs();
const text = (selector, value) => (document) => { document.querySelector(selector).textContent = value; };
const attribute = (selector, name, value) => (document) => { document.querySelector(selector).setAttribute(name, value); };
const append = (selector, value) => (document) => {
  const span = document.createElement('span');
  span.textContent = value;
  document.querySelector(selector).append(span);
};
/** 記事にあるのに、特設では採用していない短いセリフ。 */
const UNUSED = 'なんかきつそうですよね。';
assert.ok(inputs.articles.some((article) => article.body.includes(UNUSED)));
assert.ok(!inputs.html.includes(UNUSED));

const change = (edit) => {
  const document = new DOMParser().parseFromString(inputs.html, 'text/html');
  edit(document);
  return { html: document.toString() };
};
const cases = [
  ['あいさつの話者名を差し替え', /あいさつ .*採用の一覧と違います/, change(text('.greeting-speaker', '岩﨑勝利'))],
  ['あいさつの出典リンクを別の記事へ', /あいさつ .*リンク/, change(attribute('.greeting figcaption a:last-child', 'href', '/digests/2026-12-23/'))],
  ['一言の話者名を差し替え', /一言 .*採用の一覧と違います/, change(text('.voice .face-name', 'クボスケ'))],
  ['一言の話者のリンクを別の人へ', /一言 .*リンク/, change(attribute('.voice .face', 'href', 'https://x.com/kubo_shinsuke'))],
  ['一言のアイコンを別の人へ', /一言 .*採用の一覧と違います/, change((document) => {
    const [first, second] = document.querySelectorAll('.voice .y-avatar-image');
    first.setAttribute('style', second.getAttribute('style'));
  })],
  ['一言の出典リンクを別の記事へ', /一言 2026-01-28: リンク/, change(attribute('.voice .voice-more a', 'href', '/digests/2026-12-23/'))],
  ['一言の語尾を欠く', /一言 .*採用の一覧と違います/, change((document) => {
    const line = document.querySelector('.voice .speech p');
    line.textContent = line.textContent.slice(0, -1);
  })],
  ['一言の改段落をなくす', /一言 2026-12-09.*採用の一覧と違います/, change((document) => {
    const speech = [...document.querySelectorAll('.voice .rich')].find((item) => item.closest('[data-quote="2026-12-09"]') && item.querySelectorAll('p').length > 1);
    speech.innerHTML = speech.innerHTML.replace('</p><p>', '<br>');
  })],
  ['未採用の短いセリフを年表の行に混ぜる', /年表 .*文字/, change(append('#week-2026-03-11', UNUSED))],
  ['未採用の短いセリフを一言のカードに混ぜる', /一言 .*文字/, change(append('.voice header', UNUSED))],
  ['未採用の短いセリフを別の区画に混ぜる', /採用していない文/, change(append('#numbers', UNUSED))],
  ['未採用の短いセリフを属性に混ぜる', /採用していない文/, change(attribute('#week-2026-03-11', 'data-memo', UNUSED))],
  ['採用した一言を、注記のない表紙にも出す', /採用していない文/, change(append('.cover', '仕事が増えました。'))],
  ['8桁の ID を名簿の属性に混ぜる', /長い数字/, change(attribute('.people > li', 'data-id', '12345678'))],
  ['19桁の ID を script に混ぜる', /長い数字/, { html: inputs.html.replace('</body>', '<script>const u="1234567890123456789"</script></body>') }],
  ['ライブ1位の値を変える', /ライブで聴いた人 1位: 値/, change((document) => {
    const value = document.querySelector('.rankings .rank-value');
    value.innerHTML = value.innerHTML.replace('58', '85');
  })],
  ['上位の回の順番を入れ替える', /1位/, change((document) => {
    const list = document.querySelector('.rankings ol');
    list.append(list.querySelector('li'));
  })],
  ['上位の回の日付を変える', /1位/, change(text('.rankings time', '4月9日'))],
  ['上位の回のリンクを別の記事へ', /1位: リンク/, change(attribute('.rankings li a', 'href', '/digests/2026-12-23/'))],
  ['数字の区画の取得年をずらす', /#numbers .*取得日時/, change((document) => {
    const note = document.querySelector('#numbers .y-note');
    note.textContent = note.textContent.replace('2026年', '2025年');
  })],
  ['末尾の取得年をずらす', /注記の取得日時/, change((document) => {
    const row = [...document.querySelectorAll('#data-notes dl > div')].find((item) => item.querySelector('dt').textContent === '取得');
    row.querySelector('dd').textContent = row.querySelector('dd').textContent.replace('2026年', '2025年');
  })],
  ['紹介文のホストを別の人にする', /紹介文/, change((document) => {
    const intro = document.querySelector('.cover-intro');
    intro.textContent = intro.textContent.replace(/ホストは.*$/, 'ホストは岩﨑勝利（@iwsk_designer）。');
  })],
  ['出た日を1つ減らす', /登壇者 .*文字/, change((document) => document.querySelector('.people details li').remove())],
  ['ホストを外す設定なのに、ページに残っている', /./, { hidden: ['tsuyoshi_osiire'] }],
  ['トップの案内の有無が、期限と合わない', /トップの案内の期限/, { noticeUntil: noticeIsOpen(inputs.noticeUntil) ? '2000-01-31' : '2999-01-31' }],
];

// 書き換えの道具を通しただけなら、検査は通る（落ちるのが道具のせいでないことの確認）。
verifyYearly({ ...inputs, ...change(() => {}) });
for (const [name, reason, changed] of cases) {
  assert.notEqual(changed.html, change(() => {}).html, `${name}: 書き換わっていません`);
  assert.throws(() => verifyYearly({ ...inputs, ...changed }), (error) => {
    assert.match(error.message, reason, `${name}: 別の理由で落ちました\n${error.message.slice(0, 300)}`);
    return true;
  }, `${name}: 検査を通ってしまいました`);
  console.log(`検出: ${name}`);
}
console.log(`改変例 ${cases.length}件を、すべて検出しました`);
