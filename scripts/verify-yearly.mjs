/**
 * 特設ページ /2026/ の検査。ビルドの直後（postbuild）に、できた HTML を元の記事・データと照合する。
 *
 * 引用・年表・名簿・上位の回は、部品ごとに「画面に出てよい文字とリンク」を元データから組み立てる。
 * 残りの地の文・属性・スクリプトは、別に書いた控え（yearly-copy.mjs）と照合する。どちらも余分と不足を許さない。
 * 「記事の文が混ざっていないか」を探す方法は採らない。短い文を見逃し、特設と関係のない新しい記事で公開が止まるため。
 *
 * この検査がわざと壊したページを見逃さないことは verify-yearly-mutations.mjs で、
 * テンプレートや記事を変えてビルドしたときに正しく止まる・通ることは verify-yearly-builds.mjs で試す。
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { hiddenHandles, noticeUntil } from '../src/data/yearly-2026-settings.ts';
import { displayName } from '../src/lib/yearly-search.ts';
import {
  STATUS_LABEL, formatCount, iconOf, isHeld, monthDay, monthId, monthOf, noticeIsOpen, peopleOn, personLabel,
  resolveQuotes, sameTheme, summarizeYear, topWeeks, visiblePeople, weekId,
} from '../src/lib/yearly.ts';
import { readArticles } from './yearly-articles.mjs';
import { pageCopy } from './yearly-copy.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const squash = (text) => text.replace(/\s+/g, '');
const plain = (text) => text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/\n{3,}/g, '\n\n');

const ASSET = /[\w./@-]+\.(?:m?js|json|css|svg|txt|map|webmanifest)(?![\w-])/g;

/** page から、読み込みをたどって着くテキストのファイル。 */
function reachable(dist, base, page) {
  const found = new Set();
  const visit = (file) => {
    for (const [reference] of readFileSync(file, 'utf8').matchAll(ASSET)) {
      const path = reference.replace(/^\/\/[^/]+/, '');
      const target = path.startsWith('/')
        ? join(dist, path.startsWith(`${base}/`) ? path.slice(base.length) : path)
        : join(dirname(file), path);
      if (found.has(target) || relative(dist, target).startsWith('..') || !existsSync(target) || !statSync(target).isFile()) continue;
      found.add(target);
      visit(target);
    }
  };
  visit(page);
  return found;
}

/** 特設だけが配信するテキストのファイル。年一覧も読む共通のものは、特設の検査で止めない。 */
function ownAssets(dist, base) {
  const shared = reachable(dist, base, join(dist, 'years/2026/index.html'));
  const beside = readdirSync(join(dist, '2026'), { recursive: true })
    .map((name) => join(dist, '2026', name))
    .filter((file) => file.match(ASSET) && statSync(file).isFile());
  return [...new Set([...reachable(dist, base, join(dist, '2026/index.html')), ...beside])]
    .filter((file) => !shared.has(file))
    .map((file) => ({ name: relative(dist, file), text: readFileSync(file, 'utf8') }));
}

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
    assets: ownAssets(dist, base),
    articles: readArticles(),
    hidden: hiddenHandles,
    noticeUntil,
    base,
  };
}

export function verifyYearly({ html, yearHtml, homeHtml, data, voicesData, assets, articles, hidden, noticeUntil, base }) {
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
  const copy = pageCopy({ data, year, people, host, base });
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
  // 外した方の名前・ハンドルは、HTML のどこにも残らない。
  for (const person of data.people.filter((item) => !people.includes(item))) {
    assert.ok(!html.toLowerCase().includes(person.handle.toLowerCase()), '外した方のハンドルが残っています');
    assert.ok(!document.documentElement.textContent.includes(displayName(person.name)), '外した方の名前が残っています');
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

  // 公開しない情報。user ID の一覧は手元の raw/ にしかないので、代わりに、
  // 画面に使うと決めた画像の URL・スペースの URL・ハンドルを除いて、7桁以上の数字が無いことを確かめる。
  assert.doesNotMatch(html, /[\u{E000}-\u{F8FF}]/u, '端末によって四角に化ける文字があります');
  const known = [
    ...people.map((person) => iconOf(person, articles)),
    ...voices.flatMap(({ lines }) => lines.map((line) => line.icon)),
    ...year.held.map((week) => week.url),
    ...people.map((person) => person.handle),
  ].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const { name, text } of [{ name: 'HTML', text: html }, ...assets]) {
    const withoutKnown = known.reduce((rest, value) => rest.replaceAll(value, ' '), text);
    assert.doesNotMatch(withoutKnown, /\d{7,}/, `${name}: 長い数字（X の ID など）が入っています`);
    assert.doesNotMatch(text, /user_id|rest_id|periscope|:::|AudioSpaceById/, `${name}: 集計の元データが混ざっています`);
  }

  // ここから、照合し終えた部品のほかの全部を、控えと照合する。
  const fix = '採用していない文が混ざっていないか確かめ、意図した変更なら scripts/yearly-copy.mjs も直してください';
  const yearPage = parse(yearHtml);
  const main = one('main');
  assert.ok(!html.includes('<!--'), `HTML にコメントが残っています。${fix}`);

  // 属性。リンク先は、部品と区画のリンクとして照合する。
  const japanese = /[^\x00-\x7F]/;
  const readable = (value) => {
    try { return decodeURIComponent(value); } catch { return value; }
  };
  const attributesOf = (root) => all('*', root).flatMap((element) =>
    [...element.attributes]
      .filter(({ name, value }) => japanese.test(readable(value)) && !(element.nodeName === 'A' && name === 'href'))
      .map(({ name, value }) => ({ element, name, value })));
  const common = new Set([...attributesOf(yearPage).filter(({ element }) => !element.closest('main')).map(({ value }) => value), ...copy.head]);
  for (const { element, name, value } of attributesOf(document)) {
    const allowed = element.closest('main')
      ? copy.attributes.some(([selector, key, values]) => key === name && element.matches(selector) && values.includes(value))
      : common.has(value);
    assert.ok(allowed, `属性 ${name}: 控えに無い文です「${value.slice(0, 40)}」。${fix}`);
  }

  // スクリプトとスタイル。文字コードで書いた日本語も、文字に戻して見る。
  const decode = (code) => code.replace(/\\(?:u\{?)?([0-9a-f]{4,6})\}?/gi, (raw, hex) => (parseInt(hex, 16) <= 0x10FFFF ? String.fromCodePoint(parseInt(hex, 16)) : raw));
  const sharedCode = new Set(all('script, style', yearPage).map((element) => element.textContent));
  const code = all('script, style').map((element) => ({ name: element.nodeName, text: element.textContent })).filter(({ text }) => !sharedCode.has(text));
  for (const { name, text } of [...code, ...assets]) {
    for (const [words] of decode(text).matchAll(/[^\x00-\x7F\p{Co}]+/gu)) {
      assert.ok(copy.code.includes(words), `${name}: 控えに無い文です「${words.slice(0, 40)}」。${fix}`);
    }
  }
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
  main.remove();
  yearPage.querySelector('main').remove();
  assert.equal(squash(document.documentElement.textContent), squash(yearPage.documentElement.textContent), `本文の外: ほかのページと違います。${fix}`);
  assert.deepEqual(hrefs(document), hrefs(yearPage), '本文の外: リンク');

  return `検証成功: 特設 /${data.year}/ ${rows.length}週（記事 ${toArticle}、X ${year.held.length - toArticle}）、一言 ${voices.length}件、あいさつ ${greetings.length}件、登壇者 ${people.length}名、上位の回 ${lists.length}×3`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(verifyYearly(loadInputs()));
