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
import { renderYearlyCard } from '../src/lib/yearly-og.ts';
import { noticeIsOpen, summarizeYear, visiblePeople } from '../src/lib/yearly.ts';
import { loadInputs, verifyCard, verifyYearly } from './verify-yearly.mjs';
import { pageCopy } from './yearly-copy.mjs';
import { unusedSpokenLine } from './yearly-spoken.mjs';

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
/** 要素の中の最初の数字を、1つ増やす。 */
const bump = (selector) => change(selector, (element) => { element.innerHTML = element.innerHTML.replace(/\d+/, (number) => Number(number) + 1); });
/** 最初の開催回の値を変えたデータ。ページはそのまま。 */
const edited = (edit) => {
  const data = structuredClone(inputs.data);
  edit(data.weeks.find((week) => week.status === 'held'));
  return data;
};
const script = (source) => ({ html: inputs.html.replace('</body>', () => `<script>${source}</script></body>`) });
const asset = (source, { name = '_astro/extra.js', scope = 'own' } = {}) => ({ assets: [...inputs.assets, { name, text: source, scope }] });
/** 全ページ共通の部分を書き換えた HTML（特設と年一覧の両方を、同じように直したもの）。 */
const shared = (edit) => {
  const pages = ['html', 'yearHtml'].map((key) => [key, edit(inputs[key])]);
  for (const [key, html] of pages) assert.notEqual(html, inputs[key], '共通の部分が書き換わっていません');
  return Object.fromEntries(pages);
};
const footer = (html) => shared((page) => page.replace('</footer>', () => `${html}</footer>`));
const sharedScript = (source) => shared((page) => page.replace('</body>', () => `<script>${source}</script></body>`));
const insert = (selector, html) => change(selector, (element) => element.insertAdjacentHTML('beforeend', html));

const UNUSED = unusedSpokenLine(inputs.articles, inputs.html);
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
  ['名言の語尾を欠く', /名言 .*: ことば/, change('.saying blockquote p', (line) => { line.textContent = line.textContent.slice(0, -1); })],
  ['名言の話者名を差し替え', /名言 .*: 話者/, text('.saying .face-name', '別の人')],
  ['名言の話者のリンクを別の人へ', /名言 .*リンク/, attribute('.saying .face', 'href', 'https://x.com/someone_else')],
  ['名言のアイコンを別の人へ', /名言 .*アイコン/, attribute('.saying .y-avatar-image', 'style', 'background-image:url("https://example.com/someone_else.jpg")')],
  ['名言の出典リンクを別の記事へ', /名言 .*リンク/, attribute('.saying .voice-more a', 'href', '/digests/2099-01-01/')],
  ['名言の回の番号を変える', /名言 .*文字/, change('.saying .saying-source', (source) => { source.innerHTML = source.innerHTML.replace(/第\d+回/, '第999回'); })],
  ['名言の補足を消す', /名言 .*補足/, change('.saying .voice-note', (note) => note.remove())],
  ['名言の補足の名札を消す', /名言 .*文字/, change('.saying .voice-note > span', (label) => label.remove())],
  ['名言を1件落とす', /名言の並び/, change('.saying', (card) => card.remove())],
  ['名言を一言の区画へ移す', /名言の並び|名言が/, move('.saying:last-child', '#voices')],
  ['名言集の注記を、名言のあとへ移す', /名言集の区画/, move('#quotes-note', '#quotes')],
  ['名言集の注記を hidden にする', /属性 hidden/, attribute('#quotes-note', 'hidden', '')],
  ['名言集の注記をスタイルで隠す', /隠すスタイル/, asset('#quotes-note{display:none}', { name: '_astro/extra.css' })],
  ['名言集を、回を探すの後ろへ移す', /区画の外/, change('#quotes', (section, document) => document.querySelector('#find').after(section))],
  ['名言の控えを、記事に無いことばにする', /記事のセリフと一致しません/, { sayingsData: inputs.sayingsData.map((item, i) => (i === 0 ? { ...item, text: `${item.text}ね` } : item)) }],
  ['話した人を1人落とす', /位のカード: 話した人/, change('.first-people li:last-child', (item) => item.remove())],
  ['話した人の並びを変える', /位のカード: 話した人/, change('.first-people li', (item) => (item.nextElementSibling ? item.parentElement.append(item) : item.remove()))],
  ['話した人の名前を変える', /位のカード: 話した人/, text('.first-people li > span:last-child', '別の人')],
  ['話した人のアイコンを別の人へ', /位のカード: 話した人/, attribute('.first-people .y-avatar-image', 'style', 'background-image:url("https://example.com/someone_else.jpg")')],
  ['話した人の欄を消す', /位のカード: 話した人の欄/, change('.first-people', (group) => group.remove())],
  ['話した人のラベルを変える', /位のカード: 文字/, text('.first-people p', '出演')],
  ['コメントの1位の値を変える', /コメントが多かった回 1位のカード: 値/, bump('#angle-comments .first-number')],
  ['コメントの1位の回を1つ落とす', /コメントが多かった回 1位のカード: 件数/, change('#angle-comments .first-answer', (answer) => { answer.nextElementSibling?.remove(); answer.remove(); })],
  ['コメントの内訳を変える', /コメントが多かった回 .*: 文字/, bump('.angle.is-comments .rank-detail')],
  ['コメントのデータだけを変える', /コメントが多かった回/, { commentsData: { ...inputs.commentsData, weeks: inputs.commentsData.weeks.map((week) => (week.date === '2026-03-11' ? { ...week, quotes: week.quotes + 9 } : week)) } }],
  ['「取得」から、コメント数の例外の断りを消す', /地の文 #data-notes/, change('#data-notes dl', (list) => { list.innerHTML = list.innerHTML.replace(/コメント数の例外は、[^。]*。/, ''); })],
  ['コメントの合計を変える', /地の文 #data-notes/, change('#data-notes dl', (list) => { list.innerHTML = list.innerHTML.replace(/＝\d+件/, '＝999件'); })],
  ['コメントの取得日の注記を消す', /地の文 #data-notes/, change('#data-notes dl', (list) => { list.innerHTML = list.innerHTML.replace(/4月15日だけは、[^。]*。/, ''); })],
  ['合計の回数の下に、回の範囲を戻す', /地の文 #totals/, append('.is-sessions .total-main', '（第289回から第332回）')],
  ['人数のリンク先を変える', /人数のリンク/, attribute('.total-value a', 'href', '#voices')],
  ['人数の数字を、リンクの外に出す', /人数のリンク/, change('.total-value a', (link) => link.before(link.firstElementChild))],
  ['人数の下に、もう1つリンクを置く', /人数のリンク/, insert('.is-people .total-main', '<p><a href="#people">一覧</a></p>')],
  ['人数のリンクの読み上げ名を消す', /属性 aria-label（\.total-value > a）/, change('.total-value a', (link) => link.removeAttribute('aria-label'))],
  ['聴いてくれた数の一覧に、カードと重なる3位を足す', /聴いてくれた数 .*: 順位/, change('.ranks', (list) => { const row = list.firstElementChild.cloneNode(true); row.querySelector('.rank-no').innerHTML = '3<small>位</small>'; list.prepend(row); })],
  ['未採用の短いセリフを年表の行に混ぜる', /年表 .*文字/, append('#week-2026-03-11', UNUSED)],
  ['未採用の短いセリフを一言のカードに混ぜる', /一言 .*文字/, append('.voice header', UNUSED)],
  ...['.cover', '.total-main', '#words', '#angles', '#quotes', '#quotes > .y-lead', '.angle-list > .y-note', '#find', '#timeline', '.month-head', '#voices', '#people', '#ranking', '.closing-thanks', '#data-notes dd']
    .map((selector) => [`未採用の短いセリフを地の文 ${selector} に混ぜる`, /地の文 .*控えと違います/, append(selector, UNUSED)]),
  ['未採用の短いセリフを区画の外に混ぜる', /区画の外/, append('.yearly', UNUSED)],
  ['未採用の短いセリフをフッターに混ぜる', /本文の外/, append('.site-footer', UNUSED)],
  ['5文字に満たない語を混ぜる', /地の文 #words/, append('#words', 'やば')],
  ['地の文を1文消す', /地の文 #data-notes/, text('#data-notes dd', '')],
  ['未採用の短いセリフを属性に混ぜる', /属性 data-memo/, attribute('#week-2026-03-11', 'data-memo', UNUSED)],
  ['未採用の短いセリフを符号化して属性に混ぜる', /属性 data-memo/, attribute('#words', 'data-memo', encodeURIComponent(UNUSED))],
  ['未採用の短いセリフを説明文（meta）に混ぜる', /属性 content/, attribute('meta[name="description"]', 'content', UNUSED)],
  ['未採用の短いセリフを script に混ぜる', /SCRIPT: 控えに無い文/, script(`const a="${UNUSED}"`)],
  ['未採用の短いセリフを外部の JS に文字コードで混ぜる', /extra\.js: 控えに無い文/, asset(`const a="${[...UNUSED].map((c) => `\\u${c.charCodeAt(0).toString(16)}`).join('')}"`)],
  ['未採用の短いセリフを HTML コメントに残す', /コメント/, { html: inputs.html.replace('</main>', () => `<!-- ${UNUSED} --></main>`) }],
  ['採用した一言を、注記のない表紙にも出す', /地の文 \.cover/, append('.cover', adoptedLine)],
  ['8桁の ID を名簿の属性に混ぜる', /HTML: 長い数字/, attribute('.people > li', 'data-id', '12345678')],
  ['19桁の ID を script に混ぜる', /HTML: 長い数字/, script('const u="1234567890123456789"')],
  ['19桁の ID を外部の JS に混ぜる', /extra\.js: 長い数字/, asset('const u="1234567890123456789"')],
  ['19桁の ID を共通の JS に混ぜる', /common\.js: 長い数字/, asset('const u="1234567890123456789"', { name: 'common.js', scope: 'shared' })],
  ['19桁の ID を、拡張子のないファイルに置く', /speaker-notes: 長い数字/, asset('1234567890123456789', { name: 'speaker-notes' })],
  ['古い形の user ID を、共通の JS に名前付きで置く', /common\.js: 長い数字/, asset('const u={user_id:"12345678"}', { name: 'common.js', scope: 'shared' })],
  ['集計の元データを、共通の JS に混ぜる', /common\.js: 集計の元データ/, asset('const u={"twitter_screen_name":"someone"}', { name: 'common.js', scope: 'shared' })],
  ['記事の原文を、特設の JS に混ぜる', /extra\.js: 集計の元データか記事の原文/, asset('const a=":::line A"')],
  ['19桁の ID を小数の形で外部の JS に混ぜる', /extra\.js: 長い数字/, asset('const u=0.1234567890123456789')],
  ['未採用の短いセリフを </html> の後に置く', /文書の外: P/, { html: inputs.html.replace('</html>', () => `</html><p>${UNUSED}</p>`) }],
  ['未採用の短いセリフを、要素なしで </html> の後に置く', /文書の外: #text/, { html: inputs.html.replace('</html>', () => `</html>${UNUSED}`) }],
  ['未採用の短いセリフを <html> の前に置く', /文書の外/, { html: inputs.html.replace('<html', () => `<p>${UNUSED}</p><html`) }],
  ['未採用の短いセリフを </body> の後に置く', /本文の外/, { html: inputs.html.replace('</body>', () => `</body><p>${UNUSED}</p>`) }],
  ['画像を </html> の後に置く', /文書の外: IMG/, { html: inputs.html.replace('</html>', () => '</html><img src="/og.png">') }],
  ['英数字だけの表示をボタンの属性に書く', /属性 value/, insert('#words', '<button value="Off the record"></button>')],
  ['英数字だけの表示を入力のボタンに書く', /属性 (?:type|value)/, insert('#words', '<input type="button" value="Off the record">')],
  ['英数字だけの説明を title に書く', /属性 title/, attribute('#words', 'title', 'Off the record')],
  ['英数字だけの表示をスタイルに書く', /控えに無い表示/, asset('#words::after{content:"Off the record"}', { name: '_astro/extra.css' })],
  ['記事の iframe を置く', /要素 IFRAME/, insert('#words', '<iframe src="/digests/2026-03-11/"></iframe>')],
  ['画像を置く', /要素 IMG/, insert('#words', '<img src="/og.png">')],
  ['照合していない写真を足す', /照合していない写真/, insert('.people', '<span class="y-avatar-image" style="background-image:url(/og.png)"></span>')],
  ['ヘッダーに iframe を置く', /本文の外/, insert('.site-header', '<iframe src="/digests/2026-03-11/"></iframe>')],
  ['検索の候補をすべて消す', /属性 value（#find-people option）/, change('#find-people option', (option) => option.parentElement.replaceChildren())],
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
  ['一言を注記より前の数字の区画へ移す', /一言の区画/, move('.voice', '#words')],
  ['一言を表紙へ移す', /一言の区画/, move('.voice', '.cover')],
  ['あいさつを月の見出しの外へ移す', /あいさつが月の見出しの外/, change('.greeting', (figure) => figure.closest('.month').append(figure))],
  ['中身を確かめられないスクリプトを読む', /中身を確かめられない/, change('#words', (section, document) => {
    const element = document.createElement('script');
    element.setAttribute('src', 'https://example.com/x.js');
    section.append(element);
  })],
  ['一覧の最初の値を変える', /聴いてくれた数 4位.*: 値/, bump('.rank-value')],
  ['聴いてくれた数の合計を変える', /一年の合計の数字/, bump('.is-listens .total-number')],
  ['話した時間を変える', /一年の合計の数字/, bump('.is-minutes .total-number')],
  ['話した時間の「約○時間」を変える', /地の文 #totals/, bump('.is-minutes .total-note')],
  ['開催の回数を変える', /一年の合計の数字/, bump('.is-sessions .total-number')],
  ['スピーカーの人数を変える', /一年の合計の数字/, bump('.is-people .total-number')],
  ['各回の長さのデータだけを変える', /一年の合計の数字/, { data: edited((week) => { week.seconds += 60; }) }],
  ['合計のカードの順番を入れ替える', /合計のカードの並び/, change('#totals', (section) => section.append(section.firstElementChild))],
  ['合計のカードから指標名を消す', /地の文 #totals/, text('.is-listens h2', '')],
  ['3位のカードの値を変える', /3位のカード: 値/, bump('#place-3 .first-value')],
  ['1位のカードの指標名を消す', /1位のカード: 見出し/, text('#place-1 .first-title', '')],
  ['カードの順位を変える', /3位のカード: 見出し/, bump('#place-3 .first-no')],
  ['3位と1位のカードを入れ替える', /順位のカードの並び/, change('#place-3', (card, document) => document.querySelector('#place-1').after(card))],
  ['カードのテーマを変える', /位のカード: テーマ/, text('.first-theme', '別のテーマ')],
  ['カードの日付を変える', /位のカード: 文字/, text('.first time', '1月1日')],
  ['カードのリンクを別の記事へ', /位のカード: リンク/, attribute('.first-answer', 'href', '/digests/2099-01-01/')],
  ['内訳の1位のカードを1枚落とす', /順位のカードの並び/, change('#first-replay', (card) => card.remove())],
  ['カードに未採用のセリフを混ぜる', /位のカード: 文字/, append('.first', UNUSED)],
  ['「約7.1倍」の値を変える', /あとから伸びた回 1位のカード: 値/, bump('#angle-later .first-value')],
  ['「約74%」の値を変える', /その場で聴かれた回 1位のカード: 値/, bump('#angle-there .first-value')],
  ['一覧の倍率を変える', /あとから伸びた回 .*: 値/, bump('.angle.is-later li:last-child .rank-value')],
  ['一覧の割合を変える', /その場で聴かれた回 .*: 値/, bump('.angle.is-there li:last-child .rank-value')],
  ['一覧の割り算のもとの数字を変える', /あとから伸びた回 .*: 文字/, bump('.angle.is-later .rank-detail')],
  ['登壇者数の同率の回を1つ落とす', /にぎやかだった回.*: (?:件数|順位)/, change('.angle.is-lively .ranks li:last-child', (item) => item.remove())],
  ['登壇者数の同率の2位を、3位にする', /にぎやかだった回.*: 順位/, bump('.angle.is-lively .ranks li:last-child .rank-no')],
  ['にぎやかだった回に、登壇者の名前を足す', /にぎやかだった回.*: 文字/, append('.angle.is-lively .ranks li:last-child a', 'ボッコちゃん')],
  ['ちがう角度の注意書きを消す', /注意書き|\.y-note/, change('.angle.is-there .y-note', (note) => note.remove())],
  ['ちがう角度の順番を入れ替える', /順位のカードの並び/, change('.angle.is-later', (angle) => angle.parentElement.append(angle))],
  ['ランキングの棒の長さを変える', /棒の長さ/, attribute('.ranks li:last-child .rank-bar', 'style', '--w:99.9%')],
  ['数えたことばの回数を変える', /地の文 #words/, change('.words-count', (count) => {
    count.innerHTML = count.innerHTML.replace(/\d+/, (number) => Number(number) + 1);
  })],
  ['決めたもののほかの、外のスタイルを読む', /中身を確かめられない/, change('head', (head) => head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Other">'))],
  ['ランキングの順番を入れ替える', /聴いてくれた数 .*: 順位/, change('.ranks', (list) => list.append(list.querySelector('li')))],
  ['ランキングの日付を変える', /聴いてくれた数 .*: 文字/, text('.ranks time', '1月1日')],
  ['ランキングのテーマを変える', /聴いてくれた数 .*: テーマ/, text('.rank-theme', '別のテーマ')],
  ['ランキングのリンクを別の記事へ', /聴いてくれた数 .*: リンク/, attribute('.ranks li a', 'href', '/digests/2099-01-01/')],
  ['ランキングの最後の回の順位を、1つずらす', /聴いてくれた数 .*: 順位/, change('.ranks li:last-child .rank-no', (rank) => {
    rank.innerHTML = rank.innerHTML.replace(/\d+/, (number) => Number(number) + 1);
  })],
  ['ランキングの最後の回を落とす', /聴いてくれた数: 件数/, change('.ranks li:last-child', (item) => item.remove())],
  ['ランキングに、10位より下の回を足す', /聴いてくれた数: 件数/, change('.ranks', (list) => list.append(list.lastElementChild.cloneNode(true)))],
  ['ランキングの1つを、初めから隠しておく', /属性 hidden/, attribute('#ranking-replay', 'hidden', '')],
  ['ランキングをことばの区画の後ろへ移す', /順位のカードの並び/, change('#ranking', (section, document) => document.querySelector('#words').after(section))],
  ['一年の合計をランキングの後ろへ移す', /区画の外/, change('#totals', (section, document) => document.querySelector('#ranking').after(section))],
  ['ことばの区画を、回を探すの後ろへ移す', /区画の外/, change('#words', (section, document) => document.querySelector('#find').after(section))],
  ['ランキングの取得年をずらす', /地の文 #ranking/, change('.rank-intro .y-note', lastYear)],
  ['参加人数とのずれの説明を変える', /地の文 #data-notes/, change('#data-notes dl', (list) => { list.innerHTML = list.innerHTML.replace(/\d+回だけ/, '99回だけ'); })],
  ['末尾の取得年をずらす', /地の文 #data-notes/, change('#data-notes dl > div:nth-child(2) dd', lastYear)],
  ['表紙のテーマを別の記事に向ける', /地の文 \.cover: リンク/, attribute('.picks li a', 'href', '#quotes')],
  ['表紙のテーマの日付を変える', /属性 datetime/, attribute('.picks time', 'datetime', '2026-01-07')],
  ['紹介文のホストを別の人にする', /地の文 \.cover/, change('.cover-intro', (intro) => {
    intro.textContent = `${intro.textContent.replace(/ホストは.*$/, '')}ホストは別の人（@someone_else）。`;
  })],
  ['紹介文を消す', /地の文 \.cover/, change('.cover-intro', (intro) => intro.remove())],
  ['表紙の最初の回の番号を変える', /地の文 \.cover/, bump('.cover-range > span:first-child')],
  ['表紙の最後の回の番号を変える', /地の文 \.cover/, bump('.cover-range > span:last-child')],
  ['表紙の回の範囲から、読み上げ用の「から」を消す', /地の文 \.cover/, change('.cover-range > .y-sr', (word) => word.remove())],
  ['表紙の回の範囲を、読み上げから外す', /属性 aria-hidden/, attribute('.cover-range', 'aria-hidden', 'true')],
  ['紹介文を読み上げ専用にする', /読み上げ専用/, attribute('.cover-intro', 'class', 'cover-intro y-sr')],
  ['出た日を1つ減らす', /登壇者 .*文字/, change('.people details li', (item) => item.remove())],
  ['外す設定にした方が、ページに残っている', /./, shown.length > 0 ? { hidden: [...inputs.hidden, shown[0].handle] } : undefined],
  ['未採用のセリフを、全ページ共通のフッターに書く', /共通の部分: 記事のセリフ/, footer(`<p>お知らせ：${UNUSED}</p>`)],
  ['未採用のセリフを、要素で分けて共通のフッターに書く', /共通の部分: 記事のセリフ/, footer(`<p><b>${UNUSED.slice(0, 4)}</b>${UNUSED.slice(4)}</p>`)],
  ['未採用のセリフを、共通のフッターの読み上げ名に書く', /共通の部分: 記事のセリフ/, footer(`<i aria-label="${UNUSED}"></i>`)],
  ['共通の JS から、未採用のセリフを数字の見出しに足す', /共通の部分: 記事のセリフ/, sharedScript(`document.querySelector('#words-title')?.append('${UNUSED}')`)],
  ['共通の外部の JS から、未採用のセリフを文字コードで足す', /共通の部分: 記事のセリフ/, asset(`document.body.append("${[...UNUSED].map((c) => `\\u${c.charCodeAt(0).toString(16)}`).join('')}")`, { name: 'common.js', scope: 'shared' })],
  ['未採用のセリフを、共通のスタイルに書く', /共通の部分: 記事のセリフ/, asset(`.site-footer::after{content:"${UNUSED}"}`, { name: 'common.css', scope: 'shared' })],
  ['未採用のセリフを、共有画像を作るコードに書く', /共通の部分: 記事のセリフ/, { cardSource: `${inputs.cardSource}\nconst memo = '${UNUSED}';` }],
  ['特設の JS から、英数字だけの文を見出しに足す', /控えに無い文字です.*「Off the record」/, script("document.querySelector('#timeline').append('Off the record')")],
  ['特設の JS で、文字を番号から組み立てる', /控えに無い文字です.*「fromCharCode\(\)」/, script('document.body.append(String.fromCharCode(79,102,102))')],
  ['AI注記の中身を、閉じた折りたたみに入れる', /決めた場所の外|AI注記の見た目/, change('#ai-note', (note) => { note.innerHTML = `<details><summary>AI要約</summary>${note.innerHTML}</details>`; })],
  ['AI注記を、JS の無いときだけの表示に入れる', /決めた場所の外/, change('#ai-note', (note) => { note.innerHTML = `<noscript>${note.innerHTML}</noscript>`; })],
  ['AI注記を、入れ子のスタイルで隠す', /隠すスタイル/, asset('.yearly{color:red;& .ai-notice{color:red;visibility:hidden}}', { name: '_astro/extra.css' })],
  ['一年の合計を、閉じた折りたたみに入れる', /合計のカードの並び|決めた場所の外/, change('#totals', (section) => { section.innerHTML = `<details>${section.innerHTML}</details>`; })],
  ['ことばの数を、閉じた折りたたみに入れる', /決めた場所の外/, change('#words', (section) => { section.innerHTML = section.innerHTML.replace('<ul class="words">', '<details><ul class="words">').replace('</ul>', '</ul></details>'); })],
  ['トップの案内の有無が、期限と合わない', /トップの案内の期限/, { noticeUntil: noticeIsOpen(inputs.noticeUntil) ? '2000-01-31' : '2999-01-31' }],
];

// 書き換えの道具を通しただけなら、検査は通る（落ちるのが道具のせいでないことの確認）。
const untouched = change('body', () => {});
verifyYearly({ ...inputs, ...untouched });
await verifyCard(inputs);

// 記事が増えても、特設が変わらなければ通る。特設の地の文・名前・テーマと同じことばを書いた記事でも。
const everyWord = [
  'かねこつよし', '今年もありがとうございました。', 'このページの読み方', adoptedLine,
  ...inputs.data.weeks.map((week) => week.theme).filter(Boolean),
].map((words) => `:::line 新しい人\n${words}\n:::`).join('\n\n');
for (const date of ['2022-08-03', '2027-01-06', '2028-01-05']) {
  verifyYearly({ ...inputs, articles: [...inputs.articles, { id: date, date, body: everyWord, speakers: [{ name: '新しい人' }], punchline: { text: 'このページの読み方' } }] });
  console.log(`通過: ${date} の記事を足す`);
}

// 正当な直し。通ること、確かめてほしいものは知らせることの両方を見る。warns が undefined なら、何も知らせない。
const ICON = 'https://pbs.twimg.com/profile_images/1999999999999999999/x_200x200.jpg';
const common = (text, name = 'common.js') => asset(text, { name, scope: 'shared' });
for (const [name, changed, warns] of [
  ['小数・色・整数の上限のある共通のファイル', common('a{line-height:1.23456789;opacity:.12345678;color:#12345678}/*2147483647*/', 'common.css')],
  ['1日や1週間を表す数字のある共通の JS', common('const DAY=86400000,WEEK=604800000,SEED=1103515245,MASK=0xffffffff,F=14695981039346656037n')],
  ['計測の番号や16進の印のある共通の JS', common('f("init","123456789012345");t="1234567890abcdef1234567890123456";g({user_id:u.id});h={hjid:1234567}')],
  ['投稿へのリンクと、記事と同じ写真のある共通の JS', common(`const a="https://x.com/someone/status/1234567890123456789",b="${ICON}"`)],
  ['記事の番号と同じ数字のある共通の JS', { ...common('const id="1888888888888888888"'), articles: [...inputs.articles, { id: 'x', date: '2027-01-06', body: '1888888888888888888', speakers: [] }] }],
  ['どこからも読まれていないファイルの、19桁の数字', asset('{"id":"1234567890123456789"}', { name: 'data.json', scope: 'other' }), /data\.json: 長い数字/],
  ['共通のフッターの文を直す', footer('<p>お問い合わせは、Xのダイレクトメッセージへ。</p>'), /お問い合わせは/],
  ['共通のフッターの文を、短いものに替える', shared((page) => page.replace(/(<footer[\s\S]*<p>)[^<]*(<\/p>)/, (_, before, after) => `${before}音声はXで聴けます。${after}`)), /音声はXで聴けます/],
  ['共通の JS から、文を出す', sharedScript("window.toast='リンクをコピーしました'"), /リンクをコピーしました/],
  ['共通の JS に、記事の検索索引が入っている', common(`const index=${JSON.stringify(inputs.articles)}`), /common\.js: 記事のセリフがいくつも入っています/],
  ['共通の部分に、コメントと動画を置く', footer('<!-- memo --><iframe src="https://www.youtube.com/embed/x"></iframe>'), /IFRAME/],
  ['共通のヘッダーに、いまいる場所の印を付ける', { yearHtml: inputs.yearHtml.replace('class="brand"', 'class="brand is-here" aria-current="page"') }],
  ['共通のフッターに、そのページを共有するリンクを置く', shared((page) => page.replace('</footer>', () => `<a href="https://x.com/intent/post?url=${encodeURIComponent(page.match(/rel="canonical" href="([^"]+)"/)[1])}">#インハウスデザイナー朝会</a></footer>`))],
  ['印刷のときと、表示の始まりの一瞬だけ隠すスタイル', common('@media print{.ai-notice{display:none}}@starting-style{main{opacity:0}}@keyframes a{0%{opacity:0}}', 'common.css')],
]) {
  const { warnings } = verifyYearly({ ...inputs, ...changed });
  const before = verifyYearly(inputs).warnings;
  const added = warnings.filter((warning) => !before.includes(warning));
  if (warns) assert.ok(warnings.some((warning) => warns.test(warning)), `${name}: 知らせていません\n${warnings.join('\n')}`);
  else assert.deepEqual(added, [], `${name}: 知らせなくてよいことを知らせました`);
  console.log(`通過: ${name}`);
}

// 共有画像に焼き込む文。1か所でも違えば見つける。
const { card } = pageCopy({ data: inputs.data, year: summarizeYear(inputs.data), people: [], base: '', quoted: [] });
for (const [key, words] of [
  ['title', '2025年の振り返り'],
  ['topics', [...card.topics].reverse()],
  ['topics', [...card.topics.slice(0, -1), card.topics[0]]],
  ['dateline', card.dateline.replace(/\d+回$/, '999回')],
  ['footer', UNUSED], ['footer', `${card.footer}。`],
]) {
  const image = Buffer.from(await (await renderYearlyCard({ ...card, [key]: words })).arrayBuffer());
  await assert.rejects(verifyCard(inputs, image), /共有画像/, `共有画像の ${key} の違いを見つけられません`);
  console.log(`検出: 共有画像の ${key} を「${words}」にする`);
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
