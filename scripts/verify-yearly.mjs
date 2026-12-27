/**
 * 特設ページ /2026/ の検査。ビルドの直後（postbuild）に、できた HTML を元の記事・データと照合する。
 *
 * 引用・年表・名簿・ランキングは、部品ごとに「画面に出てよい文字とリンク」を元データから組み立てる。
 * 残りの地の文・属性・スクリプトは、別に書いた控え（yearly-copy.mjs）と照合する。どちらも余分と不足を許さない。
 * 「記事の文が混ざっていないか」を探す方法は採らない。短い文を見逃し、特設と関係のない新しい記事で公開が止まるため。
 *
 * サイト共通の部分（ヘッダー、フッター、共通の JS・CSS）は、特設と関係なく直されるので扱いを分ける。
 * 控えに無い文は知らせるだけにし、記録した記事のセリフがそのまま入っているとき（yearly-spoken.mjs）と、
 * X の user ID が入っているときだけ止める。
 *
 *   npm run verify:yearly -- --strict   知らせるだけのものも失敗にする（push の前に手元で使う）
 *
 * この検査がわざと壊したページを見逃さないことは verify-yearly-mutations.mjs で、
 * テンプレートや記事を変えてビルドしたときに正しく止まる・通ることは verify-yearly-builds.mjs で試す。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { hiddenHandles, noticeUntil } from '../src/data/yearly-2026-settings.ts';
import { displayName } from '../src/lib/yearly-search.ts';
import {
  STATUS_LABEL, formatCount, iconOf, isHeld, monthDay, monthId, monthOf, noticeIsOpen, peopleOn, personLabel,
  resolveQuotes, resolveSayings, sameTheme, summarizeYear, visiblePeople, weekId,
} from '../src/lib/yearly.ts';
import { parseBlocks } from '../src/lib/blocks.ts';
import { readArticles } from './articles.mjs';
import sharp from 'sharp';
import { renderYearlyCard } from '../src/lib/yearly-og.ts';
import { decodeEscapes, yearlyAssets } from './yearly-assets.mjs';
import { pageCopy } from './yearly-copy.mjs';
import { longNumbers, rawData, scriptStrings, strangeNumbers, styleRules, userIds } from './yearly-scan.mjs';
import { letters, spokenIn } from './yearly-spoken.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const squash = (text) => text.replace(/\s+/g, '');
const plain = (text) => text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/\n{3,}/g, '\n\n');

/** 要素を画面から消す書き方。 */
const HIDING = /(?:^|[;\s])(?:display:\s*none|(?:content-)?visibility:\s*(?:hidden|collapse)|opacity:\s*(?:0?\.0+|0)%?(?![\d.])|font-size:\s*0(?![\d.])|(?:max-)?(?:height|width):\s*0(?![\d.])|color:\s*transparent|clip-path:\s*inset\((?:50|100)%|clip:\s*rect\(\s*(?:0|1px)|transform:\s*scale\(\s*0\s*\)|(?:left|top|text-indent):\s*-\d{4,})/i;
/** 隠す指定のあるセレクター。 */
const hidingSelectors = (css) => styleRules(css).filter(({ body }) => HIDING.test(body)).map(({ selector }) => selector);
/** スタイルの content で画面に出すもの。 */
const cssContents = (css) => [...css.matchAll(/(?<![\w-])content:\s*((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^;}"'])+)/g)].map(([, value]) => value.trim());
/** 日本語のひと続き。文字コードで書いたものも、文字に戻して見る。 */
const japaneseIn = (text) => (decodeEscapes(text).match(/[^\x00-\x7F\p{Co}]+/gu) ?? []);
/** 画面や読み上げに出る属性。 */
const SHOWN = ['aria-label', 'aria-description', 'title', 'alt', 'placeholder', 'label', 'value'];

/** 検査に使うものを全部読む。壊した HTML で試すときは、ここで読んだものの一部を差し替える。 */
export function loadInputs(dist = 'dist') {
  const html = (route) => readFileSync(join(dist, route, 'index.html'), 'utf8');
  const base = (process.env.BASE || '/').replace(/\/$/, '');
  return {
    html: html('2026'),
    yearHtml: html('years/2026'),
    homeHtml: html('.'),
    data: json('src/data/yearly-2026.json'),
    voicesData: json('src/data/yearly-2026-voices.json'),
    commentsData: json('src/data/yearly-2026-comments.json'),
    sayingsData: json('src/data/yearly-2026-quotes.json'),
    assets: yearlyAssets(dist, base),
    articles: readArticles(),
    hidden: hiddenHandles,
    noticeUntil,
    base,
    /** 共有画像を作るコード。画像に焼き込む文が、ここに直接書かれていないかを見る。 */
    cardSource: ['src/lib/og.ts', 'src/lib/yearly-og.ts', 'src/pages/2026/og.png.ts', 'src/pages/2026/og-sunrise.png.ts', 'src/pages/2026/og-index.png.ts'].map((file) => readFileSync(file, 'utf8')).join('\n'),
    dist,
  };
}

/** 照合が通れば、結果の一行と、公開は止めないが人が見たほうがよいこと（warnings）を返す。 */

export function verifyYearly({ html, yearHtml, homeHtml, data, voicesData, commentsData, sayingsData, assets, articles, hidden, noticeUntil, base, cardSource }) {
  const warnings = [];
  const { excluded, ...adopted } = voicesData;
  const document = parse(html);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const one = (selector, root = document) => {
    const found = all(selector, root);
    assert.equal(found.length, 1, `${selector} が1つではありません`);
    return found[0];
  };
  const hrefs = (root) => all('a', root).map((a) => a.getAttribute('href'));
  const year = summarizeYear(data);
  const people = visiblePeople(data, hidden);
  const host = people.find((person) => person.roles.some(({ role }) => role === 'ホスト'));
  const digest = (id) => `${base}/digests/${id}/`;
  const articleOn = (date) => articles.find((item) => item.date === date);
  const destination = (week) => (articleOn(week.date) ? digest(articleOn(week.date).id) : week.url);

  /** 元データと突き合わせ終えた部品。最後に、残りの部分だけを調べるときに除く。 */
  const checked = [];
  const matches = (element, text, links, label) => {
    assert.equal(squash(element.textContent), squash(text), `${label}: 文字`);
    assert.deepEqual(hrefs(element), links, `${label}: リンク`);
    checked.push(element);
  };

  /** <p> は改段落、<br> は段落の中の改行として、記事の文字に戻す。 */
  const sourceText = (element) => {
    const inline = (node) =>
      node.nodeName === 'BR' ? '\n' : node.nodeType === 3 ? node.textContent : [...node.childNodes].map(inline).join('');
    return all('p', element).map(inline).join('\n\n');
  };
  const iconUrl = (element) => element.querySelector('.y-avatar-image')?.getAttribute('style');
  const iconStyle = (icon) => (icon ? `background-image:url("${encodeURI(icon)}")` : undefined);
  const initial = (name) => [...name][0];

  // 一言: 画面に見える話者・本文・改段落と、カードの中の文字とリンクの全部が、採用の一覧（＝記事）と一致する。
  const options = { hidden, excluded };
  const voices = resolveQuotes(adopted.voices, articles, options);
  const sayings = resolveSayings(sayingsData, articles, options);
  const copy = pageCopy({ data, year, people, host, base, articles, comments: commentsData, quoted: voices.map(({ spec }) => spec.article), said: sayings.map(({ spec }) => spec.article) });
  const cards = all('.voice');
  assert.deepEqual(cards.map((card) => card.getAttribute('data-quote')), voices.map(({ spec }) => spec.article), '一言の並び');
  cards.forEach((card, i) => {
    const { spec, id, lines } = voices[i];
    const label = `一言 ${spec.article}`;
    const week = data.weeks.find((item) => item.date === spec.article);
    assert.deepEqual(
      all('.turn, .narration', card).map((block) =>
        block.classList.contains('narration')
          ? { type: 'narration', text: sourceText(block) }
          : {
              type: 'line',
              text: sourceText(one('.speech', block)),
              speaker: one('.face-name', block).textContent,
              handle: one('.face-handle', block).textContent,
              icon: iconUrl(block),
            }),
      lines.map(({ type, text, speaker, handle, icon }) =>
        type === 'narration'
          ? { type, text: plain(text) }
          : { type, text: plain(text), speaker, handle: `@${handle}`, icon: iconStyle(icon) }),
      `${label}: 採用の一覧と違います`,
    );
    matches(
      card,
      [
        monthDay(week.date), `第${week.session}回`, week.theme, spec.note ? `このページの補足${spec.note}` : '',
        ...lines.map((line) => (line.type === 'narration'
          ? plain(line.text)
          : `${initial(line.speaker)}${line.speaker}${line.role ?? ''}@${line.handle}${plain(line.text)}`)),
        'この回の記事を読む',
      ].join(''),
      [...lines.filter((line) => line.type === 'line').map((line) => `https://x.com/${line.handle}`), digest(id)],
      label,
    );
    assert.equal(one('time', card).getAttribute('datetime'), week.date, label);
    assert.equal(one('.voice-more a', card).getAttribute('aria-label'), `${monthDay(week.date)}の回の記事を読む`, label);
  });

  // 季節のあいさつ: 見える話者名と本文、出どころの表示、出典のリンク、置いてある月。
  const greetings = resolveQuotes(adopted.greetings, articles, options);
  const figures = all('.greeting');
  assert.deepEqual(figures.map((figure) => figure.getAttribute('data-quote')), greetings.map(({ spec }) => spec.article), 'あいさつの並び');
  figures.forEach((figure, i) => {
    const { spec, id, lines } = greetings[i];
    const label = `あいさつ ${spec.article}`;
    const speaker = one('figcaption .greeting-speaker', figure).textContent;
    assert.deepEqual(
      all('blockquote', figure).map((quote) => ({ type: 'line', speaker, text: sourceText(quote) })),
      lines.map((line) => ({ type: line.type, speaker: line.speaker, text: plain(line.text) })),
      `${label}: 採用の一覧と違います`,
    );
    matches(
      figure,
      `${lines.map((line) => plain(line.text)).join('')}${speaker}・記事のAI要約から${monthDay(spec.article)}の記事`,
      ['#ai-note', digest(id)],
      label,
    );
    assert.equal(figure.closest('.month')?.id, monthId(spec.month), `${label}: 月`);
    assert.equal(spec.month, monthOf(spec.article), `${label}: 月`);
  });

  // 名言集: 話者・ことば・補足・日付・テーマ・リンク・アイコン。ことばは、記事のセリフの全部か連続した一部。
  const notes = all('.saying');
  assert.deepEqual(notes.map((card) => card.getAttribute('data-quote')), sayings.map(({ spec }) => spec.article), '名言の並び');
  const personIcon = (handle, fallback) => {
    const person = people.find((item) => item.handle.toLowerCase() === handle.toLowerCase());
    return iconStyle((person && iconOf(person, articles)) ?? fallback);
  };
  notes.forEach((card, i) => {
    const { spec, id, line } = sayings[i];
    const label = `名言 ${spec.article}`;
    const week = data.weeks.find((item) => item.date === spec.article);
    assert.equal(one('blockquote > p', card).textContent, spec.text, `${label}: ことば`);
    assert.ok(
      parseBlocks(articles.find((item) => item.date === spec.article).body)
        .some((block) => block.type === 'line' && block.speaker === one('.face-name', card).textContent && block.text.includes(spec.text)),
      `${label}: 話者が記事と違います`,
    );
    assert.equal(all('.voice-note', card).length, spec.context ? 1 : 0, `${label}: 補足`);
    assert.equal(iconUrl(card), personIcon(line.handle, line.icon), `${label}: アイコン`);
    matches(
      card,
      `${spec.context ? `このページの補足${spec.context}` : ''}${spec.text}${initial(spec.speaker)}${spec.speaker}${monthDay(week.date)}・第${week.session}回${week.theme}この回の記事を読む`,
      [`https://x.com/${line.handle}`, digest(id)],
      label,
    );
    assert.equal(one('time', card).getAttribute('datetime'), week.date, label);
    // 一言・あいさつと、同じセリフを使わない。
    for (const { spec: other, lines } of [...voices, ...greetings]) {
      const same = other.article === spec.article && lines.some(({ type, text }) => type === 'line' && (text.includes(spec.text) || spec.text.includes(text)));
      assert.ok(!same, `${label}: 一言かあいさつと同じセリフです`);
    }
  });
  const sayingsNote = one('#quotes-note');
  const inQuotes = [...one('#quotes').children].slice(2);
  assert.ok(inQuotes[0] === sayingsNote && inQuotes[1] === one('.sayings'), '名言集の区画: 注記、名言の順に並んでいません');
  for (const card of notes) assert.ok(card.parentElement.matches('#quotes > .sayings'), '名言が、名言集の区画の外にあります');

  // 引用の置き場所。一言は、AI注記のすぐあとに続けて並ぶ。あいさつは、その月の見出しの中で、注記へのリンクが付く（上で照合）。
  const note = one('#ai-note');
  const inVoices = [...one('#voices').children].slice(2);
  assert.ok([note, ...cards].every((element, i) => inVoices[i] === element), '一言の区画: 注記、一言の順に並んでいません');
  for (const figure of figures) assert.ok(figure.parentElement.matches('.month > .month-head'), 'あいさつが月の見出しの外にあります');

  // 引用の組み方をした要素は、上で照合したものと注記の写しだけ。
  assert.equal(all('.speech, .narration').length, voices.flatMap(({ lines }) => lines).length);
  assert.equal(all('blockquote, q').length, greetings.flatMap(({ lines }) => lines).length + sayings.length + 1);

  // 年表: 全週がデータどおりに並び、行き先がいまの記事の有無と合う。行に、決めた項目のほかの文字は無い。
  const rows = all('.week');
  assert.deepEqual(rows.map((row) => row.id), data.weeks.map((week) => weekId(week.date)), '年表の並び');
  let toArticle = 0;
  rows.forEach((row, i) => {
    const week = data.weeks[i];
    const label = `年表 ${week.date}`;
    assert.equal(row.closest('.month')?.id, monthId(monthOf(week.date)), `${label}: 月`);
    assert.equal(one('time', row).getAttribute('datetime'), week.date, label);
    if (!isHeld(week)) {
      matches(row, monthDay(week.date) + STATUS_LABEL[week.status], [], label);
      return;
    }
    if (articleOn(week.date)) toArticle += 1;
    const same = sameTheme(data, week);
    assert.equal(one('.week-theme', row).textContent, week.theme, `${label}: テーマ`);
    matches(
      row,
      [
        monthDay(week.date), `第${week.session}回`, week.theme, articleOn(week.date) ? '記事を読む' : 'Xのスペースを開く↗',
        same.length ? '同じお題の日' : '', ...same.map((other) => `${monthDay(other.date)}・第${other.session}回`),
      ].join(''),
      [destination(week), ...same.map((other) => `#${weekId(other.date)}`)],
      label,
    );
    assert.equal(row.getAttribute('data-people'), peopleOn(people, week.date).map(personLabel).join('\n'), `${label}: 登壇者`);
  });

  // ランキング: 順位・値・日付・テーマ・リンクと、件数・並び。順位も比率も、ページのコードを使わず、データから別に数える（自分より大きい値の回の数＋1）。
  // 大小は割り算をせず、[分子, 分母] のたすき掛けで比べる。丸めも整数の割り算で行う。
  const larger = ([a, b], [c, d]) => a * d > c * b;
  const rounded = (a, b) => Math.floor((2 * a + b) / (2 * b));
  /** 割る数が0の回は、いちばん下。 */
  const ratio = (a, b) => (b > 0 ? [a, b] : [0, 1]);
  const speakersOn = (week) => data.people.reduce((count, person) => count + (person.dates.includes(week.date) ? 1 : 0), 0);
  const tenths = (week) => String(rounded(week.replay * 10, week.live)).padStart(2, '0');
  const commentsOn = (week) => {
    const found = commentsData.weeks.filter(({ date }) => date === week.date);
    assert.equal(found.length, 1, `コメントの数 ${week.date}: 1行ではありません`);
    return found[0];
  };
  const breakdown = (week) => `リプライ${commentsOn(week).replies} ＋ 引用${commentsOn(week).quotes}`;
  const count = (key) => (week) => [week[key], 1];
  const rankings = {
    listens: { name: '聴いてくれた数', size: count('participants'), show: (week) => formatCount(week.participants), card: (week) => `ライブ＋リプレイ${formatCount(week.participants)}`, lowest: 10 },
    live: { name: 'ライブで聴いた人', size: count('live'), show: (week) => `${formatCount(week.live)}人`, lowest: 10 },
    replay: { name: '再生（リプレイ）', size: count('replay'), show: (week) => `再生${formatCount(week.replay)}`, card: (week) => formatCount(week.replay), lowest: 10 },
    later: {
      name: 'あとから伸びた回', size: (week) => ratio(week.replay, week.live), lowest: 5,
      show: (week) => `約${tenths(week).slice(0, -1)}.${tenths(week).slice(-1)}倍`, card: (week) => `リプレイがライブの${rankings.later.show(week)}`,
      detail: (week) => `リプレイ${formatCount(week.replay)} ÷ ライブ${formatCount(week.live)}`,
    },
    there: {
      name: 'その場で聴かれた回', size: (week) => ratio(week.live, week.participants), lowest: 5,
      show: (week) => `約${rounded(week.live * 100, week.participants)}%`, card: (week) => `ライブが全体の${rankings.there.show(week)}`,
      detail: (week) => `ライブ${formatCount(week.live)} ÷ 全体${formatCount(week.participants)}`,
    },
    lively: { name: 'にぎやかだった回', size: (week) => [speakersOn(week), 1], show: (week) => `${speakersOn(week)}人`, card: (week) => `登壇者${speakersOn(week)}人`, lowest: 5 },
    comments: {
      name: 'コメントが多かった回', size: (week) => [commentsOn(week).replies + commentsOn(week).quotes, 1], lowest: 5,
      show: (week) => `${formatCount(commentsOn(week).replies + commentsOn(week).quotes)}件`, card: (week) => `${breakdown(week)}${rankings.comments.show(week)}`,
      detail: breakdown,
    },
  };
  for (const ranking of Object.values(rankings)) {
    ranking.top = year.held
      .map((week) => ({ week, rank: year.held.filter((other) => larger(ranking.size(other), ranking.size(week))).length + 1 }))
      .filter(({ rank }) => rank <= ranking.lowest)
      .sort((a, b) => a.rank - b.rank || (a.week.date < b.week.date ? -1 : 1));
  }
  const goTo = (week) => (articleOn(week.date) ? '記事を読む' : 'Xのスペースを開く↗');

  // 一年の合計のカード。並びと、1枚に1つの大きな数字。文と数字の全部は、下で控えと照合する。
  assert.deepEqual(all('#totals > *').map((card) => card.id), ['total-listens', 'total-minutes', 'total-sessions', 'total-people'], '一年の合計のカードの並び');
  const seconds = year.held.reduce((sum, week) => sum + week.seconds, 0);
  assert.deepEqual(
    all('#totals .total-number').map((element) => element.textContent),
    [year.held.reduce((sum, week) => sum + week.participants, 0), (seconds - (seconds % 60)) / 60, year.held.length, people.length].map(formatCount),
    '一年の合計の数字',
  );
  // 人数は、数字と単位の全部が名簿へのリンク。カードの中のリンクは、この1つだけ。
  assert.deepEqual(all('#totals a').map((link) => [link.parentElement.className, link.textContent, link.getAttribute('href')]), [['total-value', `${people.length}人`, '#people']], '人数のリンク');

  // 順位を明かすカード: 聴いてくれた数の3位→1位、内訳の1位、ちがう角度の1位。同じ値で並べば、同じカードに全部。
  const TITLE = '聴いてくれた数';
  const reveals = [
    ...[3, 2, 1].map((rank) => ({ id: `place-${rank}`, key: 'listens', rank, title: TITLE })),
    { id: 'first-live', key: 'live', rank: 1, title: 'ライブでいちばん聴かれた回は…' },
    { id: 'first-replay', key: 'replay', rank: 1, title: 'リプレイでいちばん聴かれた回は…' },
    ...['later', 'there', 'lively', 'comments'].map((key) => ({ id: `angle-${key}`, key, rank: 1, title: rankings[key].name })),
  ].map((card) => ({ ...card, weeks: rankings[card.key].top.filter(({ rank }) => rank === card.rank).map(({ week }) => week) }))
    .filter(({ weeks }) => weeks.length > 0);
  const firstCards = all('.first');
  assert.deepEqual(firstCards.map((card) => card.id), reveals.map(({ id }) => id), '順位のカードの並び');
  firstCards.forEach((card, i) => {
    const { key, rank, title, weeks } = reveals[i];
    const label = `${title} ${rank}位のカード`;
    const show = rankings[key].card ?? rankings[key].show;
    assert.equal(squash(one('h3', card).textContent), `${rank}位${title}`, `${label}: 見出し`);
    const answers = all('.first-answer', card);
    assert.equal(answers.length, weeks.length, `${label}: 件数`);
    answers.forEach((answer, at) => {
      assert.equal(one('.first-theme', answer).textContent, weeks[at].theme, `${label}: テーマ`);
      assert.equal(one('.first-value', answer).textContent, show(weeks[at]), `${label}: 値`);
      assert.equal(one('time', answer).getAttribute('datetime'), weeks[at].date, `${label}: 日付`);
    });
    // 話した人: その回に登壇者として記録された方の全員を、名簿と同じ並び・名前・アイコンで。いなければ欄ごと無い。
    const spoke = weeks.map((week) => peopleOn(people, week.date));
    const groups = all('.first-people', card);
    assert.equal(groups.length, spoke.filter((list) => list.length > 0).length, `${label}: 話した人の欄`);
    answers.forEach((answer, at) => {
      if (spoke[at].length === 0) return;
      const group = answer.nextElementSibling;
      assert.ok(group?.matches('.first-people'), `${label}: 話した人の置き場所`);
      assert.deepEqual(
        all('li', group).map((item) => [item.lastElementChild.textContent, iconUrl(item)]),
        spoke[at].map((person) => [displayName(person.name), iconStyle(iconOf(person, articles))]),
        `${label}: 話した人`,
      );
    });
    const spokeText = (list) => (list.length > 0 ? `話した人${list.map(({ name }) => `${initial(displayName(name))}${displayName(name)}`).join('')}` : '');
    matches(
      card,
      `${rank}位${title}${weeks.map((week, at) => `${monthDay(week.date)}・第${week.session}回${week.theme}${show(week)}${goTo(week)}${spokeText(spoke[at])}`).join('')}`,
      weeks.map(destination),
      label,
    );
  });

  // 一覧。上のカードに出した順位（聴いてくれた数は3位まで、ほかは1位）は省き、その次の順位から、決めた順位まで。
  const lists = [['#ranking-listens', 'listens'], ['#ranking-live', 'live'], ['#ranking-replay', 'replay'], ['.angle.is-later .angle-list', 'later'], ['.angle.is-there .angle-list', 'there'], ['.angle.is-lively .angle-list', 'lively'], ['.angle.is-comments .angle-list', 'comments']];
  assert.deepEqual(all('.ranks'), lists.map(([selector]) => one(`${selector} > .ranks`)), 'ランキングの並び');
  assert.deepEqual(all('.rank-panels > section').map((list) => [list.id, one('h3', list).textContent]), [['ranking-live', rankings.live.name], ['ranking-replay', rankings.replay.name]], '内訳のランキング');
  assert.deepEqual(all('.rank-tabs > button').map((tab) => tab.textContent), [rankings.live.name, rankings.replay.name], 'ランキングのタブ');
  assert.deepEqual(all('#angles > .angle').map((angle) => one('.first', angle).id), ['angle-later', 'angle-there', 'angle-lively', 'angle-comments'], 'ちがう角度の並び');
  assert.ok(one('.angle.is-there .angle-list > .y-note'), 'その場で聴かれた回の注意書き');
  const ranked = lists.map(([selector, key]) => {
    const { name, top: ranks, size, show, detail } = rankings[key];
    const top = ranks.filter(({ rank }) => rank > (key === 'listens' ? 3 : 1));
    const items = all(`${selector} > .ranks > li`);
    items.forEach((item, at) => {
      assert.ok(at < top.length, `${name}: 件数（範囲の外の回があります）`);
      const { week, rank } = top[at];
      const label = `${name} ${rank}位（${week.date}）`;
      assert.equal(one('.rank-no', item).textContent, `${rank}位`, `${label}: 順位`);
      assert.equal(one('.rank-value', item).textContent, show(week), `${label}: 値`);
      assert.equal(one('time', item).getAttribute('datetime'), week.date, `${label}: 日付`);
      assert.equal(one('.rank-theme', item).textContent, week.theme, `${label}: テーマ`);
      const [a, b] = size(week);
      const [c, d] = size(ranks[0].week);
      const bar = Number(one('.rank-bar', item).getAttribute('style').match(/^--w:([\d.]+)%$/)?.[1]);
      assert.ok(Math.abs(bar - (100 * a * d) / (b * c)) <= 0.051, `${label}: 棒の長さ`);
      matches(item, `${rank}位${monthDay(week.date)}・第${week.session}回${week.theme}${show(week)}${detail?.(week) ?? ''}${goTo(week)}`, [destination(week)], label);
    });
    assert.equal(items.length, top.length, `${name}: 件数`);
    return items.length;
  });

  // 登壇者: 名前・回数・出た日・アイコン。
  const cardsOfPeople = all('.people > li');
  assert.equal(cardsOfPeople.length, people.length, '登壇者の人数');
  cardsOfPeople.forEach((card, i) => {
    const person = people[i];
    const name = displayName(person.name);
    const isHost = person.roles.some(({ role }) => role === 'ホスト');
    const dates = person.dates.map((date) => data.weeks.find((week) => week.date === date));
    assert.equal(iconUrl(card), iconStyle(iconOf(person, articles)), `${person.handle}: アイコン`);
    matches(
      card,
      [
        initial(name), name, `@${person.handle}`, isHost ? '・ホスト' : '', `${person.count}回`, `${name}さんの出た日`,
        ...dates.map((week) => monthDay(week.date) + week.theme),
      ].join(''),
      [`https://x.com/${person.handle}`, ...dates.map((week) => `#${weekId(week.date)}`)],
      `登壇者 ${person.handle}`,
    );
  });
  const icons = [...voices.flatMap(({ lines }) => lines.map((line) => line.icon)), ...people.map((person) => iconOf(person, articles)),
    ...sayings.map(({ line }) => personIcon(line.handle, line.icon)),
    ...reveals.flatMap(({ weeks }) => weeks.flatMap((week) => peopleOn(people, week.date).map((person) => iconOf(person, articles))))];
  assert.equal(all('.y-avatar-image').length, icons.filter(Boolean).length, '記事と照合していない写真があります');
  // 外した方の名前・ハンドルは、特設のどこにも残らない。年表のテーマと、ほかの方のセリフの中のことばは、外しても変わらない決まり。
  const kept = [...year.held.map((week) => week.theme), ...[...voices, ...greetings].flatMap(({ lines }) => lines.map((line) => plain(line.text))), ...sayings.map(({ spec }) => spec.text)]
    .map(squash).sort((a, b) => b.length - a.length);
  const inMain = [one('main'), ...all('main *')].flatMap((element) => [
    ...[...element.attributes].map(({ value }) => value),
    ...[...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent),
  ]);
  const rest = [...inMain, ...all('.week-theme, .rank-theme, .first-theme, .speech, blockquote').map((element) => element.textContent)]
    .map((value) => kept.reduce((text, words) => text.replaceAll(words, ' '), squash(value))).join('\n').toLowerCase();
  const mentions = (words) => words !== '' && new RegExp(`(?<![a-z0-9_])${words.toLowerCase().replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}(?![a-z0-9_])`, 'u').test(rest);
  for (const person of data.people.filter((item) => !people.includes(item))) {
    assert.ok(!mentions(person.handle), '外した方のハンドルが残っています');
    assert.ok(!mentions(squash(displayName(person.name))), '外した方の名前が残っています');
  }

  // 水曜の帯。
  assert.deepEqual(
    all('.mark').map((mark) => [mark.getAttribute('href'), mark.getAttribute('aria-label'), mark.getAttribute('title'), mark.classList.contains('is-held')]),
    data.weeks.map((week) => {
      const name = `${monthDay(week.date)} ${isHeld(week) ? `第${week.session}回` : STATUS_LABEL[week.status]}`;
      return [`#${weekId(week.date)}`, name, name, isHeld(week)];
    }),
    '水曜の帯',
  );

  // ページ内リンクの飛び先、特設と年一覧の行き来、トップの案内。
  const ids = all('[id]').map((element) => element.id);
  assert.equal(new Set(ids).size, ids.length, 'id が重複しています');
  for (const link of all('a[href^="#"]')) assert.ok(ids.includes(link.getAttribute('href').slice(1)), `飛び先がありません: ${link.getAttribute('href')}`);
  assert.equal(all('h1').length, 1);
  assert.ok(hrefs(one('main')).includes(`${base}/years/${data.year}/`));
  assert.ok(hrefs(parse(yearHtml).querySelector('main')).includes(`${base}/${data.year}/`));
  assert.equal(hrefs(parse(homeHtml).querySelector('main')).includes(`${base}/${data.year}/`), noticeIsOpen(noticeUntil), 'トップの案内の期限');

  // 公開しない情報。user ID の一覧は手元の raw/ にしかないので、代わりに、画面に出すと決めた値
  // （テーマ、名前、ハンドル、画像とスペースの URL、引用、地の文）に無い、7桁以上の数字を探す。
  // サイト共通のファイルと部分は、正当な数字も入るので、X の user ID の形で書かれたものだけを探す。記事に書いてある番号は除く。
  const yearPage = parse(yearHtml);
  const frameHtml = (page) => {
    const copyOf = parse(page.toString());
    copyOf.querySelector('main').replaceChildren();
    return copyOf.toString();
  };
  const sharedHtml = frameHtml(yearPage);
  const published = [
    ...people.flatMap((person) => [person.name, person.handle, iconOf(person, articles)]),
    ...[...voices, ...greetings].flatMap(({ lines }) => lines.flatMap((line) => [line.text, line.speaker, line.handle, line.icon])),
    ...sayings.flatMap(({ spec, line }) => [spec.text, spec.context, line.icon]),
    ...year.held.flatMap((week) => [week.theme, week.url]),
    ...copy.regions.flatMap(([, words]) => words),
    base, one('link[rel="canonical"]').getAttribute('href'),
  ].filter(Boolean);
  const adoptedNumbers = published.flatMap((value) => [...longNumbers(value), ...longNumbers(encodeURI(value))]);
  const inArticles = new Set([...adoptedNumbers, ...longNumbers(JSON.stringify(articles))]);
  const inSpecial = new Set([...adoptedNumbers, ...longNumbers(sharedHtml)]);
  const privateUse = /[\u{E000}-\u{F8FF}]/u;
  if (privateUse.test(html)) {
    // X の公開タイトルや記事にある字は、そのまま載せる決まり。ほかから入ったものは止める。
    assert.ok(!privateUse.test(published.filter((value) => privateUse.test(value) && !people.some((person) => person.name === value))
      .reduce((text, value) => text.replaceAll(value, ' ').replaceAll(plain(value), ' '), html)), '端末によって四角に化ける文字があります');
    warnings.push('テーマか引用に、端末によって四角に化ける文字があります');
  }
  for (const { name, text, scope } of [{ name: 'HTML', text: html, scope: 'own' }, { name: '共通の HTML', text: sharedHtml, scope: 'shared' }, ...assets]) {
    const numbers = scope === 'own' ? strangeNumbers({ name, text }, inSpecial) : userIds(text, inArticles);
    const raw = rawData(text, scope === 'own' ? published : [], scope === 'own');
    const found = numbers.length > 0 ? `${name}: 長い数字（X の ID など）が入っています（${numbers[0].length}桁）`
      : raw ? `${name}: 集計の元データか記事の原文が混ざっています「${raw}」` : undefined;
    if (!found) continue;
    // 特設からも共通の部分からも参照の見つからないファイルは、ほかの用事のものかもしれないので、知らせるだけにする。
    assert.equal(scope, 'other', found);
    warnings.push(found);
  }

  // ここから、照合し終えた部品のほかの全部を、控えと照合する。
  const fix = '採用していない文が混ざっていないか確かめ、意図した変更なら scripts/yearly-copy.mjs も直してください';
  const main = one('main');
  for (const [comment] of html.matchAll(/<!--[\s\S]*?-->/g)) assert.ok(sharedHtml.includes(comment), `HTML にコメントが残っています。${fix}`);

  // 文書の外（</html> のあとなど）。ブラウザーは本文に入れて表示するので、スクリプトのほかは何も置かない。
  for (const node of document.childNodes) {
    if (node.nodeType === 10 || node === document.documentElement || node.nodeName === 'SCRIPT') continue;
    assert.ok(node.nodeType === 3 && node.textContent.trim() === '', `文書の外: ${node.nodeName} が残っています「${node.textContent.slice(0, 40)}」。${fix}`);
  }

  // 要素。画面に別のものを出せる埋め込み・画像・入力のボタンなどは、使うと決めたものにないので止まる。
  for (const element of all('*', main)) assert.ok(copy.elements.includes(element.nodeName), `要素 ${element.nodeName}: 特設で使わない要素です。${fix}`);
  for (const [name, place] of Object.entries(copy.places)) {
    for (const element of all(name, main)) assert.ok(element.matches(place), `要素 ${name}: 決めた場所の外で使っています。${fix}`);
  }

  // 属性。画面や読み上げに出るものは、英数字だけの文も含めて、控えの値と順番・件数まで一致する。
  // ほかは、決めた名前だけを、日本語なしで使う。リンク先は、部品と区画のリンクとして照合する。
  const japanese = /[^\x00-\x7F]/;
  const readable = (value) => {
    try { return decodeURIComponent(value); } catch { return value; }
  };
  const attributesOf = (root) => all('*', root).flatMap((element) => [...element.attributes].map(({ name, value }) => ({ element, name, value })));
  for (const [selector, name, values] of copy.attributes) {
    const found = all(selector, main).filter((element) => element.hasAttribute(name)).map((element) => element.getAttribute(name));
    assert.deepEqual(found, values, `属性 ${name}（${selector}）: 控えと違います。${fix}`);
  }
  const inHead = new Set([...attributesOf(yearPage).filter(({ element }) => !element.closest('main')).map(({ value }) => value), ...copy.head]);
  for (const { element, name, value } of attributesOf(document)) {
    if (element.nodeName === 'A' && name === 'href') continue;
    const where = `属性 ${name}: 控えに無い`;
    if (!element.closest('main')) {
      assert.ok(!japanese.test(readable(value)) || inHead.has(value), `${where}文です「${value.slice(0, 40)}」。${fix}`);
      continue;
    }
    if (copy.attributes.some(([selector, key]) => key === name && element.matches(selector))) continue;
    // 写真は、一言・名言・話した人・登壇者のところで記事と照合した。
    if (name === 'style' && element.matches('.voice .y-avatar-image, .people .y-avatar-image, .saying .y-avatar-image, .first-people .y-avatar-image')) continue;
    const allowed = Object.hasOwn(copy.structure, name) && element.matches(copy.structure[name]);
    assert.ok(allowed, `${where}使い方です（${element.nodeName}「${value.slice(0, 40)}」）。${fix}`);
    assert.ok(!japanese.test(readable(value)), `${where}文です「${value.slice(0, 40)}」。${fix}`);
    if (name === 'style') assert.match(value, /^(?:--[a-z]+:-?[\d.]+(?:%|deg)?;?)+$/, `${where}値です「${value.slice(0, 40)}」。${fix}`);
  }
  for (const section of all('[aria-labelledby]', main)) {
    assert.equal(section.querySelector('h2, h3')?.id, section.getAttribute('aria-labelledby'), '区画の読み上げ名が、その見出しではありません');
  }
  assert.equal(all('.y-sr').length, all('.cover-range > .y-sr, .people summary > .y-sr').length, '読み上げ専用にする文が増えています');

  // 読者に必ず見せるもの（AI注記、その写し、あいさつの出どころ）が、属性でもスタイルでも隠れていない。
  // 折りたたみ・別窓・JS の無いときだけの表示の中も、開かないと読めないので隠れているとみなす（注記の中も外も）。
  for (const notice of [note, sayingsNote]) {
    assert.equal(notice.className, 'ai-notice', 'AI注記の見た目が変わっています');
    assert.deepEqual(
      all('*', notice).map((element) => [element.nodeName, element.className]),
      [['SPAN', 'ai-notice-label'], ['SPAN', 'ai-notice-text'], ['BR', '']],
      'AI注記の見た目が変わっています（要素）',
    );
  }
  const mustShow = [note, sayingsNote, ...all('.saying figcaption, .saying .voice-note'), one('.notice-copy'), ...all('.greeting figcaption')].flatMap((element) => {
    const around = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) around.push(parent);
    // 写真は飾りなので、読み上げから外してある。名前は隣に文字で出る。
    return [...around, element, ...all('*', element).filter((child) => !child.closest('.y-avatar'))];
  });
  const styles = [...assets.filter(({ name }) => name.endsWith('.css')).map(({ text }) => text), ...all('style').map((element) => element.textContent)];
  for (const element of new Set(mustShow)) {
    assert.ok(!element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true', `AI注記か引用の出どころが隠れています（${element.nodeName}）`);
    assert.ok(!['DETAILS', 'DIALOG', 'TEMPLATE', 'NOSCRIPT'].includes(element.nodeName), `AI注記か引用の出どころが、折りたたみなどの中にあります（${element.nodeName}）`);
  }
  for (const selector of styles.flatMap(hidingSelectors)) {
    const hides = [...new Set(mustShow)].some((element) => {
      // 検査の道具が知らない書き方（::before、:focus-visible など）は、いつも隠れる指定ではない。
      try { return element.matches(selector); } catch { return false; }
    });
    assert.ok(!hides, `AI注記か引用の出どころを隠すスタイルです「${selector.slice(0, 60)}」`);
  }

  // 特設だけのスクリプトとスタイル。画面に出せる文字（日本語も英数字も）は、控えにあるものだけ。
  // 共通の部分は、そのページの URL と題名だけが違ってもよい（共有のリンクなど）。
  const neutral = (text, root) => [root.querySelector('link[rel="canonical"]').getAttribute('href'), root.querySelector('title')?.textContent ?? '']
    .filter(Boolean).flatMap((value) => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)])
    .reduce((rest, value) => rest.replaceAll(value, '＊'), text);
  const alike = (here, there) => here === there || neutral(here, document) === neutral(there, yearPage);
  const codeIn = (root) => all('script, style', root).map((element) => ({
    name: element.nodeName, text: element.textContent, type: element.getAttribute('type') ?? '',
  }));
  const sharedCode = codeIn(yearPage);
  const own = [...codeIn(document).filter(({ text }) => !sharedCode.some((item) => alike(text, item.text))), ...assets.filter(({ scope }) => scope === 'own')];
  for (const { name, text, type = '' } of own) {
    for (const words of japaneseIn(text)) assert.ok(copy.code.includes(words), `${name}: 控えに無い文です「${words.slice(0, 40)}」。${fix}`);
    if ((name === 'SCRIPT' && /^(?:module|text\/javascript|)$/.test(type)) || /\.m?js$/.test(name)) {
      const added = scriptStrings(text, { module: name !== 'SCRIPT' || type === 'module' }).filter((words) => !copy.strings.includes(words));
      assert.equal(added.length, 0, `${name}: 控えに無い文字です${added.map((words) => `「${words.slice(0, 40)}」`).join('')}。${fix}`);
    }
    if (name.endsWith('.css') || name === 'STYLE') {
      for (const value of cssContents(text)) assert.ok(copy.cssContent.includes(value), `${name}: 控えに無い表示です「${value.slice(0, 40)}」。${fix}`);
    }
  }
  // 読み込むスクリプトとスタイルは、上で中身を見たものか、ほかのページと同じものだけ。
  const site = new URL(one('link[rel="canonical"]').getAttribute('href'));
  const loads = (root) => all('script[src], link[rel="stylesheet"]', root).map((element) => element.getAttribute('src') ?? element.getAttribute('href'));
  for (const url of loads(document).filter((item) => !loads(yearPage).includes(item) && !copy.stylesheets.includes(item))) {
    const { origin, pathname } = new URL(url, site);
    assert.ok(origin === site.origin && assets.some(({ name }) => `${base}/${name}` === decodeURIComponent(pathname)), `中身を確かめられない読み込みです: ${url}`);
  }
  // 検索索引のように記事そのものを載せたデータは、直書きではない。セリフがいくつも入っていれば、知らせるだけにする。
  const commonFiles = [...sharedCode.map((item) => ({ ...item, text: neutral(item.text, yearPage) })), ...assets.filter(({ scope }) => scope === 'shared')]
    .filter(({ name, text }) => {
      const articleData = spokenIn(decodeEscapes(text), 5).length >= 5;
      if (articleData) warnings.push(`${name}: 記事のセリフがいくつも入っています。記事を載せたデータなら、このままで問題ありません`);
      return !articleData;
    });
  const frameWords = [
    ...commonFiles.flatMap(({ name, text }) => [
      ...japaneseIn(text), ...(name.endsWith('.css') || name === 'STYLE' ? cssContents(text).filter((value) => !copy.cssContent.includes(value)) : []),
    ]),
    ...[document, yearPage].flatMap((root) => (root.toString().match(/<!--[\s\S]*?-->/g) ?? []).flatMap(japaneseIn)),
  ];
  for (const root of [document, yearPage]) for (const element of all('script, style', root)) element.remove();

  // 地の文。区画ごとに、文字の全部とリンクの全部が控えと一致し、区画の外には何も無い。
  for (const element of checked) element.textContent = '';
  for (const [selector, words, links] of copy.regions) {
    const region = one(selector);
    assert.equal(squash(region.textContent), squash(words.join('')), `地の文 ${selector}: 控えと違います。${fix}`);
    assert.deepEqual(hrefs(region), links, `地の文 ${selector}: リンク`);
  }
  assert.equal(squash(main.textContent), squash(copy.regions.flatMap(([, words]) => words).join('')), `区画の外: 控えと違います。${fix}`);
  assert.deepEqual(hrefs(main), copy.regions.flatMap(([, , links]) => links), '区画の外: リンク');

  // 本文の外は、題名を除いて、サイト共通のヘッダーとフッターだけ。
  assert.equal(one('title').textContent, copy.head[0], '題名');
  one('title').remove();
  yearPage.querySelector('title').remove();
  // main の中身は確かめ終えたので空にする。main そのものの置き場所と属性は、ほかのページと同じ。
  main.replaceChildren();
  yearPage.querySelector('main').replaceChildren();
  // いまいる場所を示す印（aria-current と、それに合わせたクラス）は、ページごとに違ってよい。
  for (const root of [document, yearPage]) for (const element of all('body *', root)) for (const name of ['aria-current', 'class']) element.removeAttribute(name);
  assert.ok(alike(squash(document.documentElement.textContent), squash(yearPage.documentElement.textContent)), `本文の外: ほかのページと違います。${fix}`);
  assert.ok(alike(document.body.outerHTML, yearPage.body.outerHTML), `本文の外: 要素か属性が、ほかのページと違います。${fix}`);
  for (const [i, keys] of [['og:title', 'twitter:title'], ['og:image:alt', 'twitter:image:alt'], ['description', 'og:description', 'twitter:description']].entries()) {
    for (const key of keys) assert.equal(one(`meta[name="${key}"], meta[property="${key}"]`).getAttribute('content'), copy.head[i], `${key}: 控えと違います。${fix}`);
  }
  const headOf = (root) => [...root.head.children].filter((element) => !element.matches('meta[name], meta[property], link[rel="canonical"], link[rel="stylesheet"], link[rel="modulepreload"]')).map((element) => neutral(element.outerHTML, root));
  assert.deepEqual(headOf(document), headOf(yearPage), `<head>: ほかのページと違う要素があります。${fix}`);

  // 共通の部分に出る文。控えに無くても、サイトの直しかもしれないので止めない。記事のセリフがそのまま入っているときだけ止める。
  const lines = (text) => decodeEscapes(text).match(/[^"'`\n;{}<>]*[^\x00-\x7F][^"'`\n;{}<>]*/g) ?? [];
  const inCode = lines(cardSource);
  const walk = (node) => (node.nodeType === 3 ? [node.textContent.trim()] : [...node.childNodes].flatMap(walk));
  const frame = [
    ...walk(document.body),
    ...all('body *').flatMap((element) => SHOWN.map((name) => element.getAttribute(name)?.trim())),
    ...frameWords.map((words) => words.trim()),
  ].filter(Boolean);
  const unknown = [...new Set(frame)].filter((words) => !copy.frame.includes(words) && !copy.head.includes(words) && letters(words) !== '');
  // 要素をまたいで分けて書かれた文も見つけるため、つないだ文でも見る。
  inCode.push(...commonFiles.flatMap(({ text }) => lines(text)));
  for (const words of [...unknown, ...inCode.filter((line) => !copy.frame.includes(line.trim())), frame.map((words) => (unknown.includes(words) ? words : '')).join('')]) {
    const [quote] = spokenIn(words, 1);
    assert.ok(!quote, `共通の部分: 記事のセリフがそのまま入っています「${quote}」。採用していない文なら外し、載せると決めた文なら scripts/yearly-copy.mjs の frame に足してください`);
  }
  for (const words of unknown) warnings.push(`共通の部分に、控えに無い文があります「${words.slice(0, 40)}」`);
  for (const element of all('body *')) {
    if (!copy.frameElements.includes(element.nodeName)) warnings.push(`共通の部分に、控えに無い要素があります（${element.nodeName}）`);
  }

  const summary = `検証成功: 特設 /${data.year}/ ${rows.length}週（記事 ${toArticle}、X ${year.held.length - toArticle}）、一言 ${voices.length}件、名言 ${sayings.length}件、あいさつ ${greetings.length}件、登壇者 ${people.length}名、ランキング ${ranked.join('・')}行`;
  return { summary, warnings: [...new Set(warnings)] };
}

/**
 * 共有画像。画像に焼き込んだ文は HTML の照合では見えないので、控えの文から同じ道具で作った画像と比べる。
 * 縁のぼかしの小さな差は数えず、字の形が違うときだけ止める。
 */
export async function verifyCard({ data, dist }, image = join(dist, String(data.year), 'og-index.png')) {
  const { card } = pageCopy({ data, year: summarizeYear(data), people: [], base: '', quoted: [] });
  const pixels = (input) => sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [made, expected] = await Promise.all([pixels(image), renderYearlyCard(card).then(async (response) => pixels(Buffer.from(await response.arrayBuffer())))]);
  assert.deepEqual([made.info.width, made.info.height], [expected.info.width, expected.info.height], '共有画像: 大きさ');
  let different = 0;
  for (let i = 0; i < made.data.length; i += 3) if (Math.abs(made.data[i] - expected.data[i]) > 64) different += 1;
  assert.ok(different <= 20, `共有画像: 画像の文字が控え（scripts/yearly-copy.mjs の card）と違います（${different}画素）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const inputs = loadInputs();
  const { summary, warnings } = verifyYearly(inputs);
  await verifyCard(inputs);
  for (const warning of warnings) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : '確認: '}${warning}（公開は止めません）`);
  console.log(summary);
  if (process.argv.includes('--strict') && warnings.length > 0) process.exitCode = 1;
}
