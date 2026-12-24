/**
 * 特設ページ /2026/ の検査。ビルドの直後（postbuild）に、できた HTML を元の記事・データと照合する。
 *
 * 引用・年表・名簿・上位の回は、部品ごとに「画面に出てよい文字とリンク」を元データから組み立て、
 * 余分も不足もないことを確かめる。残りの部分には、記事の文と長い数字（X の ID）が無いことを確かめる。
 * この検査がわざと壊したページを見逃さないことは、verify-yearly-mutations.mjs で試す。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { hiddenHandles, noticeUntil } from '../src/data/yearly-2026-settings.ts';
import { parseBlocks } from '../src/lib/blocks.ts';
import { aiNotice } from '../src/lib/meta.ts';
import { displayName } from '../src/lib/yearly-search.ts';
import {
  STATUS_LABEL, formatCount, iconOf, isHeld, monthDay, monthId, monthOf, noticeIsOpen, peopleOn, personLabel,
  resolveQuotes, sameTheme, summarizeYear, topWeeks, visiblePeople, weekId,
} from '../src/lib/yearly.ts';
import { readArticles } from './yearly-articles.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const squash = (text) => text.replace(/\s+/g, '');
const plain = (text) => text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/\n{3,}/g, '\n\n');

/** 検査に使うものを全部読む。壊した HTML で試すときは、ここで読んだものの一部を差し替える。 */
export function loadInputs(dist = 'dist') {
  const html = (route) => readFileSync(join(dist, route, 'index.html'), 'utf8');
  return {
    html: html('2026'),
    yearHtml: html('years/2026'),
    homeHtml: html('.'),
    data: json('src/data/yearly-2026.json'),
    voicesData: json('src/data/yearly-2026-voices.json'),
    template: readFileSync('src/pages/2026/index.astro', 'utf8'),
    articles: readArticles(),
    hidden: hiddenHandles,
    noticeUntil,
    base: (process.env.BASE || '/').replace(/\/$/, ''),
  };
}

export function verifyYearly({ html, yearHtml, homeHtml, data, voicesData, template, articles, hidden, noticeUntil, base }) {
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
  const cards = all('.voice');
  assert.deepEqual(cards.map((card) => card.getAttribute('data-quote')), voices.map(({ spec }) => spec.article), '一言の並び');
  cards.forEach((card, i) => {
    const { spec, lines } = voices[i];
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
      [...lines.filter((line) => line.type === 'line').map((line) => `https://x.com/${line.handle}`), digest(spec.article)],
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
    const { spec, lines } = greetings[i];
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
      ['#ai-note', digest(spec.article)],
      label,
    );
    assert.equal(figure.closest('.month')?.id, monthId(spec.month), `${label}: 月`);
    assert.equal(spec.month, monthOf(spec.article), `${label}: 月`);
  });

  // 引用の組み方をした要素は、上で照合したものと注記の写しだけ。
  assert.equal(all('.speech, .narration').length, voices.flatMap(({ lines }) => lines).length);
  assert.equal(all('blockquote, q').length, greetings.flatMap(({ lines }) => lines).length + 1);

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

  // 上位の回: 9項目の順番・値・日付・テーマ・リンク。
  const rankings = [['live', 'ライブで聴いた人', '', '人'], ['replay', '再生（リプレイ）', '再生', ''], ['participants', '参加人数（Xの集計値）', '', '人']];
  const lists = all('.rankings > section');
  assert.equal(lists.length, rankings.length, '上位の回の指標');
  lists.forEach((list, i) => {
    const [key, heading, prefix, unit] = rankings[i];
    assert.equal(one('h3', list).textContent, heading);
    const items = all('li', list);
    const top = topWeeks(data, key);
    assert.equal(items.length, top.length, `${heading}: 件数`);
    items.forEach((item, rank) => {
      const week = top[rank];
      const label = `${heading} ${rank + 1}位`;
      assert.equal(one('.rank-value', item).textContent, `${prefix}${formatCount(week[key])}${unit}`, `${label}: 値`);
      assert.equal(one('time', item).getAttribute('datetime'), week.date, `${label}: 日付`);
      matches(item, `${prefix}${formatCount(week[key])}${unit}${monthDay(week.date)}・第${week.session}回${week.theme}`, [destination(week)], label);
    });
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
  const host = people.find((person) => person.roles.some(({ role }) => role === 'ホスト'));
  assert.equal(
    one('.cover-intro').textContent,
    `毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。${host ? `ホストは${personLabel(host)}。` : ''}`,
    '紹介文',
  );
  assert.ok(one('#people .y-lead').textContent.includes(`${host ? 'ホストを含めて' : '。'}${people.length}名。`), '登壇者の人数の文');
  // 外した方の名前・ハンドルは、HTML のどこにも残らない。
  for (const person of data.people.filter((item) => !people.includes(item))) {
    assert.ok(!html.toLowerCase().includes(person.handle.toLowerCase()), '外した方のハンドルが残っています');
    assert.ok(!document.documentElement.textContent.includes(displayName(person.name)), '外した方の名前が残っています');
  }

  // 数字、対象期間、取得日時、注記。取得の年は、対象の年と違うことがある。
  assert.deepEqual(
    all('.numbers-value').map((item) => item.textContent),
    [`${formatCount(year.held.length)}回`, `延べ${formatCount(year.live)}人`, `延べ${formatCount(year.replay)}`, `延べ${formatCount(year.participants)}人`],
    '一年の数字',
  );
  const words = ['？', 'デザイナー', 'AI'].map((word) => `「${word}」${word === '？' ? 'がつく回' : ''}が${year.themesWith(word)}回`);
  assert.equal(squash(one('.numbers-words').textContent), `テーマのことばを数えると、${words.join('、')}。`, 'ことばの数字');
  assert.deepEqual(
    all('.mark').map((mark) => [mark.getAttribute('href'), mark.getAttribute('aria-label'), mark.classList.contains('is-held')]),
    data.weeks.map((week) => [
      `#${weekId(week.date)}`, `${monthDay(week.date)} ${isHeld(week) ? `第${week.session}回` : STATUS_LABEL[week.status]}`, isHeld(week),
    ]),
    '水曜の帯',
  );
  const until = monthDay(data.period.to);
  const term = `${data.year}年${monthDay(data.period.from)}から${until}まで`;
  assert.equal(one('.cover-term').textContent, term, '表紙の対象期間');
  assert.equal(squash(one('.cover-range').textContent), `第${year.first.session}回→から第${year.last.session}回`, '表紙の回番号');
  assert.ok(
    one('#numbers').textContent.includes(`${monthDay(year.first.date)}・第${year.first.session}回から${monthDay(year.last.date)}・第${year.last.session}回まで`),
    '開催した回の範囲',
  );
  const day = (iso) => `${Number(iso.slice(0, 4))}年${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
  const clock = (iso) => `${Number(iso.slice(11, 13))}:${iso.slice(14, 16)}`;
  const { from, to } = data.fetchedAt;
  for (const selector of ['#numbers .y-note', '#top3 .y-note']) {
    const note = one(selector).textContent;
    assert.ok(note.startsWith(`${until}まで。`), `${selector}: 対象期間`);
    assert.match(note, new RegExp(`。${day(to)} 朝?${Number(to.slice(11, 13))}時台（日本時間）に取得した値です。$`), `${selector}: 取得日時`);
  }
  const notes = Object.fromEntries(all('#data-notes dl > div').map((row) => [one('dt', row).textContent, one('dd', row).textContent]));
  assert.equal(notes['対象'], `${term}の水曜、${year.weeks}週。`, '注記の対象');
  assert.equal(
    notes['取得'],
    `${day(from)} ${clock(from)}〜${day(from) === day(to) ? '' : `${day(to)} `}${clock(to)}（日本時間）にXから取得した値です。`,
    '注記の取得日時',
  );
  for (const selector of ['#ai-note', '#data-notes']) {
    const note = one(selector).textContent;
    assert.ok(note.includes(aiNotice) && note.includes('引用元の各記事には、次の注記があります。'), `${selector}: AI 注記`);
  }

  // ページ内リンクの飛び先、特設と年一覧の行き来、トップの案内。
  const ids = all('[id]').map((element) => element.id);
  assert.equal(new Set(ids).size, ids.length, 'id が重複しています');
  for (const link of all('a[href^="#"]')) assert.ok(ids.includes(link.getAttribute('href').slice(1)), `飛び先がありません: ${link.getAttribute('href')}`);
  assert.equal(all('h1').length, 1);
  assert.ok(hrefs(one('main')).includes(`${base}/years/${data.year}/`));
  assert.ok(hrefs(parse(yearHtml).querySelector('main')).includes(`${base}/${data.year}/`));
  assert.equal(hrefs(parse(homeHtml).querySelector('main')).includes(`${base}/${data.year}/`), noticeIsOpen(noticeUntil), 'トップの案内の期限');

  // 公開しない情報。user ID の一覧は手元の raw/ にしかないので、代わりに、
  // 画面に使うと決めた画像の URL・スペースの URL・ハンドルを除いて、7桁以上の数字が無いことを確かめる。
  assert.doesNotMatch(html, /[\u{E000}-\u{F8FF}]/u, '端末によって四角に化ける文字があります');
  const known = [
    ...people.map((person) => iconOf(person, articles)),
    ...voices.flatMap(({ lines }) => lines.map((line) => line.icon)),
    ...year.held.map((week) => week.url),
    ...people.map((person) => person.handle),
  ].filter(Boolean).sort((a, b) => b.length - a.length);
  const withoutKnown = known.reduce((rest, value) => rest.replaceAll(value, ' '), html);
  assert.doesNotMatch(withoutKnown, /\d{7,}/, '長い数字（X の ID など）が入っています');
  assert.doesNotMatch(html, /user_id|rest_id|periscope|:::|AudioSpaceById/, '集計の元データが混ざっています');

  // 照合し終えた部品のほかに、記事の文が紛れていない。文字にも、属性にも。
  const attributes = all('*').flatMap((element) => [...element.attributes].map((attribute) => attribute.value));
  for (const element of checked) element.textContent = '';
  const rest = [document.documentElement.textContent, ...attributes].map(squash).join('\n');
  const editorial = squash(template);
  for (const article of articles) {
    const texts = parseBlocks(article.body).filter((block) => block.type !== 'hold').map((block) => plain(block.text));
    const sentences = [...texts, article.punchline?.text ?? '']
      .flatMap((text) => [text, ...text.split(/(?<=[。？！?!])|\n+/)])
      .map(squash);
    for (const sentence of new Set(sentences)) {
      // 「ありがとうございました。」のような短い文は、特設の地の文と偶然重なってよい。
      if (sentence.length < 5 || (sentence.length < 14 && editorial.includes(sentence))) continue;
      assert.ok(!rest.includes(sentence), `${article.id}: 採用していない文が載っています「${sentence.slice(0, 20)}」`);
    }
  }

  return `検証成功: 特設 /${data.year}/ ${rows.length}週（記事 ${toArticle}、X ${year.held.length - toArticle}）、一言 ${voices.length}件、あいさつ ${greetings.length}件、登壇者 ${people.length}名、上位の回 ${lists.length}×3`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(verifyYearly(loadInputs()));
