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
import { noticeIsOpen, visiblePeople } from '../src/lib/yearly.ts';
import { loadInputs, verifyYearly } from './verify-yearly.mjs';

const inputs = loadInputs();
/** 選んだ要素を書き換えた HTML。要素が無ければ undefined。 */
const change = (selector, edit) => {
  const document = new DOMParser().parseFromString(inputs.html, 'text/html');
  const element = document.querySelector(selector);
  if (!element) return undefined;
  edit(element, document);
  return { html: document.toString() };
};
const text = (selector, value) => change(selector, (element) => { element.textContent = value; });
const attribute = (selector, name, value) => change(selector, (element) => element.setAttribute(name, value));
const append = (selector, value) => change(selector, (element, document) => {
  const span = document.createElement('span');
  span.textContent = value;
  element.append(span);
});
/** 数字や年は、いま載っている値を読んで、違う値に変える。取り直しても試験が古くならない。 */
const lastYear = (element) => { element.textContent = element.textContent.replace(/\d{4}(?=年)/, (year) => Number(year) - 1); };
const script = (source) => ({ html: inputs.html.replace('</body>', () => `<script>${source}</script></body>`) });
const asset = (source, { name = '_astro/extra.js', shared = false } = {}) => ({ assets: [...inputs.assets, { name, text: source, shared }] });
const insert = (selector, html) => change(selector, (element) => element.insertAdjacentHTML('beforeend', html));

/** 混ぜる短いセリフ。実際の記事にあった文だが、試験は記事に頼らない（記事をあとで校正しても動くように、ここに固定する）。 */
const UNUSED = 'なんかきつそうですよね。';
assert.ok(!inputs.html.includes(UNUSED));
const shown = visiblePeople(inputs.data, inputs.hidden);
/** 採用した一言。外す設定で、ページに一言が1件も無いときも使えるように、控えから取る。 */
const adoptedLine = inputs.voicesData.voices[0].blocks[0].text;
/** 採用したカードがページに無いとき（外す設定で消えたとき）は、undefined になる。 */
const move = (selector, to) => change(selector, (element, document) => document.querySelector(to).append(element));

const cases = [
  ['あいさつの話者名を差し替え', /あいさつ .*採用の一覧と違います/, text('.greeting-speaker', '岩﨑勝利')],
  ['あいさつの出典リンクを別の記事へ', /あいさつ .*リンク/, attribute('.greeting figcaption a:last-child', 'href', '/digests/2099-01-01/')],
  ['一言の話者名を差し替え', /一言 .*採用の一覧と違います/, text('.voice .face-name', '別の人')],
  ['一言の話者のリンクを別の人へ', /一言 .*リンク/, attribute('.voice .face', 'href', 'https://x.com/someone_else')],
  ['一言のアイコンを別の人へ', /一言 .*採用の一覧と違います/, attribute('.voice .y-avatar-image', 'style', 'background-image:url("https://example.com/someone_else.jpg")')],
  ['一言の出典リンクを別の記事へ', /一言 .*リンク/, attribute('.voice .voice-more a', 'href', '/digests/2099-01-01/')],
  ['一言の語尾を欠く', /一言 .*採用の一覧と違います/, change('.voice .speech p', (line) => {
    line.textContent = line.textContent.slice(0, -1);
  })],
  ['一言の改段落をなくす', /一言 .*採用の一覧と違います/, change('.voice .rich p + p', (paragraph) => {
    const speech = paragraph.parentElement;
    speech.innerHTML = speech.innerHTML.replace('</p><p>', '<br>');
  })],
  ['未採用の短いセリフを年表の行に混ぜる', /年表 .*文字/, append('#week-2026-03-11', UNUSED)],
  ['未採用の短いセリフを一言のカードに混ぜる', /一言 .*文字/, append('.voice header', UNUSED)],
  ...['.cover', '#numbers', '#find', '#timeline', '.month-head', '#voices', '#people', '#top3', '.closing-thanks', '#data-notes dd']
    .map((selector) => [`未採用の短いセリフを地の文 ${selector} に混ぜる`, /地の文 .*控えと違います/, append(selector, UNUSED)]),
  ['未採用の短いセリフを区画の外に混ぜる', /区画の外/, append('.yearly', UNUSED)],
  ['未採用の短いセリフをフッターに混ぜる', /本文の外/, append('.site-footer', UNUSED)],
  ['5文字に満たない語を混ぜる', /地の文 #numbers/, append('#numbers', 'やば')],
  ['地の文を1文消す', /地の文 #data-notes/, text('#data-notes dd', '')],
  ['未採用の短いセリフを属性に混ぜる', /属性 data-memo/, attribute('#week-2026-03-11', 'data-memo', UNUSED)],
  ['未採用の短いセリフを符号化して属性に混ぜる', /属性 data-memo/, attribute('#numbers', 'data-memo', encodeURIComponent(UNUSED))],
  ['未採用の短いセリフを説明文（meta）に混ぜる', /属性 content/, attribute('meta[name="description"]', 'content', UNUSED)],
  ['未採用の短いセリフを script に混ぜる', /SCRIPT: 控えに無い文/, script(`const a="${UNUSED}"`)],
  ['未採用の短いセリフを外部の JS に文字コードで混ぜる', /extra\.js: 控えに無い文/, asset(`const a="${[...UNUSED].map((c) => `\\u${c.charCodeAt(0).toString(16)}`).join('')}"`)],
  ['未採用の短いセリフを HTML コメントに残す', /コメント/, { html: inputs.html.replace('</main>', () => `<!-- ${UNUSED} --></main>`) }],
  ['採用した一言を、注記のない表紙にも出す', /地の文 \.cover/, append('.cover', adoptedLine)],
  ['8桁の ID を名簿の属性に混ぜる', /HTML: 長い数字/, attribute('.people > li', 'data-id', '12345678')],
  ['19桁の ID を script に混ぜる', /HTML: 長い数字/, script('const u="1234567890123456789"')],
  ['19桁の ID を外部の JS に混ぜる', /extra\.js: 長い数字/, asset('const u="1234567890123456789"')],
  ['19桁の ID を共通の JS に混ぜる', /common\.js: 長い数字/, asset('const u="1234567890123456789"', { name: 'common.js', shared: true })],
  ['19桁の ID を小数の形で外部の JS に混ぜる', /extra\.js: 長い数字/, asset('const u=0.1234567890123456789')],
  ['未採用の短いセリフを </html> の後に置く', /文書の外: P/, { html: inputs.html.replace('</html>', () => `</html><p>${UNUSED}</p>`) }],
  ['未採用の短いセリフを、要素なしで </html> の後に置く', /文書の外: #text/, { html: inputs.html.replace('</html>', () => `</html>${UNUSED}`) }],
  ['未採用の短いセリフを <html> の前に置く', /文書の外/, { html: inputs.html.replace('<html', () => `<p>${UNUSED}</p><html`) }],
  ['未採用の短いセリフを </body> の後に置く', /本文の外/, { html: inputs.html.replace('</body>', () => `</body><p>${UNUSED}</p>`) }],
  ['画像を </html> の後に置く', /文書の外: IMG/, { html: inputs.html.replace('</html>', () => '</html><img src="/og.png">') }],
  ['英数字だけの表示をボタンの属性に書く', /属性 value/, insert('#numbers', '<button value="Off the record"></button>')],
  ['英数字だけの表示を入力のボタンに書く', /属性 (?:type|value)/, insert('#numbers', '<input type="button" value="Off the record">')],
  ['英数字だけの説明を title に書く', /属性 title/, attribute('#numbers', 'title', 'Off the record')],
  ['英数字だけの表示をスタイルに書く', /控えに無い表示/, asset('#numbers::after{content:"Off the record"}', { name: '_astro/extra.css' })],
  ['記事の iframe を置く', /要素 IFRAME/, insert('#numbers', '<iframe src="/digests/2026-03-11/"></iframe>')],
  ['画像を置く', /要素 IMG/, insert('#numbers', '<img src="/og.png">')],
  ['照合していない写真を足す', /照合していない写真/, insert('.people', '<span class="y-avatar-image" style="background-image:url(/og.png)"></span>')],
  ['ヘッダーに iframe を置く', /本文の外/, insert('.site-header', '<iframe src="/digests/2026-03-11/"></iframe>')],
  ['検索の候補をすべて消す', /属性 value（#find-people option）/, change('#find-people', (list) => list.replaceChildren())],
  ['検索の候補を1件消す', /属性 value（#find-people option）/, change('#find-people option', (option) => option.remove())],
  ['検索の候補の表示を足す', /属性 label/, attribute('#find-people option', 'label', 'Off the record')],
  ['AI注記を hidden にする', /属性 hidden/, attribute('#ai-note', 'hidden', '')],
  ['AI注記を読み上げから外す', /属性 aria-hidden/, attribute('#ai-note', 'aria-hidden', 'true')],
  ['AI注記の親を hidden にする', /属性 hidden/, attribute('#voices', 'hidden', '')],
  ['AI注記を style で隠す', /属性 style/, attribute('#ai-note', 'style', 'display:none')],
  ['AI注記を読み上げ専用にする', /AI注記の見た目|読み上げ専用/, attribute('#ai-note', 'class', 'ai-notice y-sr')],
  ['AI注記をスタイルで隠す', /隠すスタイル/, asset('@media (width<600px){.x::before,#ai-note{color:red;display:none}}', { name: '_astro/extra.css' })],
  ['AI注記の文字をスタイルで透明にする', /隠すスタイル/, asset('.ai-notice .ai-notice-text{opacity:0}', { name: '_astro/extra.css' })],
  ['AI注記を一言のあとへ移す', /一言の区画/, inputs.html.includes('class="voice"') ? move('#ai-note', '#voices') : undefined],
  ['一言を注記より前の数字の区画へ移す', /一言の区画/, move('.voice', '#numbers')],
  ['一言を表紙へ移す', /一言の区画/, move('.voice', '.cover')],
  ['あいさつを月の見出しの外へ移す', /あいさつが月の見出しの外/, change('.greeting', (figure) => figure.closest('.month').append(figure))],
  ['中身を確かめられないスクリプトを読む', /中身を確かめられない/, change('#numbers', (section, document) => {
    const element = document.createElement('script');
    element.setAttribute('src', 'https://example.com/x.js');
    section.append(element);
  })],
  ['ライブ1位の値を変える', /ライブで聴いた人 1位: 値/, change('.rankings .rank-value', (value) => {
    value.innerHTML = value.innerHTML.replace(/\d+/, (count) => Number(count) + 1);
  })],
  ['上位の回の順番を入れ替える', /1位/, change('.rankings ol', (list) => list.append(list.querySelector('li')))],
  ['上位の回の日付を変える', /1位/, text('.rankings time', '1月1日')],
  ['上位の回のリンクを別の記事へ', /1位: リンク/, attribute('.rankings li a', 'href', '/digests/2099-01-01/')],
  ['数字の区画の取得年をずらす', /地の文 #numbers/, change('#numbers .y-note', lastYear)],
  ['末尾の取得年をずらす', /地の文 #data-notes/, change('#data-notes dl > div:nth-child(2) dd', lastYear)],
  ['紹介文のホストを別の人にする', /地の文 \.cover/, change('.cover-intro', (intro) => {
    intro.textContent = `${intro.textContent.replace(/ホストは.*$/, '')}ホストは別の人（@someone_else）。`;
  })],
  ['出た日を1つ減らす', /登壇者 .*文字/, change('.people details li', (item) => item.remove())],
  ['外す設定にした方が、ページに残っている', /./, { hidden: [...inputs.hidden, shown[0].handle] }],
  ['トップの案内の有無が、期限と合わない', /トップの案内の期限/, { noticeUntil: noticeIsOpen(inputs.noticeUntil) ? '2000-01-31' : '2999-01-31' }],
];

// 書き換えの道具を通しただけなら、検査は通る（落ちるのが道具のせいでないことの確認）。
const untouched = change('body', () => {});
verifyYearly({ ...inputs, ...untouched });

// 記事が増えても、特設が変わらなければ通る。特設の地の文・名前・テーマと同じことばを書いた記事でも。
const everyWord = [
  shown[0].name, '今年もありがとうございました。', '一年の数字', adoptedLine,
  ...inputs.data.weeks.map((week) => week.theme).filter(Boolean),
].map((words) => `:::line 新しい人\n${words}\n:::`).join('\n\n');
for (const date of ['2022-08-03', '2027-01-06', '2028-01-05']) {
  verifyYearly({ ...inputs, articles: [...inputs.articles, { id: date, date, body: everyWord, speakers: [{ name: '新しい人' }], punchline: { text: '一年の数字' } }] });
  console.log(`通過: ${date} の記事を足す`);
}

// 長い数字でも、ID でないものでは止まらない。
for (const [name, asset] of [
  ['小数・色・整数の上限のある共通のファイル', { name: 'common.css', text: 'a{line-height:1.23456789;opacity:.12345678;color:#12345678}/*2147483647*/', shared: true }],
]) {
  verifyYearly({ ...inputs, assets: [...inputs.assets, asset] });
  console.log(`通過: ${name}`);
}

let tried = 0;
for (const [name, reason, changed] of cases) {
  if (!changed) {
    // 外す設定でカードごと消えたときだけ、対象が無くてよい。
    assert.ok(inputs.hidden.length > 0, `${name}: 書き換える相手がページにありません`);
    console.log(`対象なし: ${name}`);
    continue;
  }
  assert.notEqual(changed.html, untouched.html, `${name}: 書き換わっていません`);
  assert.throws(() => verifyYearly({ ...inputs, ...changed }), (error) => {
    assert.match(error.message, reason, `${name}: 別の理由で落ちました\n${error.message.slice(0, 300)}`);
    return true;
  }, `${name}: 検査を通ってしまいました`);
  tried += 1;
  console.log(`検出: ${name}`);
}
console.log(`改変例 ${tried}件を、すべて検出しました`);
