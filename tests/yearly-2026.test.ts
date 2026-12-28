import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
// @ts-ignore
import { readArticles } from '../scripts/articles.mjs';
import { noticeUntil } from '../src/data/yearly-2026-settings.ts';
import { parseBlocks } from '../src/lib/blocks.ts';
import { displayName, hasConditions, matchesWeek, normalizeQuery, type Conditions } from '../src/lib/yearly-search.ts';
import {
  commentsFetchedApart, commentsFetchedCopy, commentsTotalCopy, fetchedCopy, groupByMonth, iconOf, isHeld, noticeEnd, noticeIsOpen, peopleOn, personLabel, listenerGaps, rankAngles, rankComments, rankWeeks, resolveQuote, resolveQuotes, resolveSaying, resolveSayings, sameTheme, sha256,
  summarizeYear, themeParts, visiblePeople, yearCopy, yearlyCardTopics, type Article, type CommentsData, type SayingSpec, type VoicesData, type YearlyData,
} from '../src/lib/yearly.ts';

const json = (name: string) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
/** いま公開に使うデータ。週を足したり取り直したりすると変わるので、固定の値とは比べない。 */
const current: YearlyData = json('yearly-2026.json');
/** 2026年12月24日に取得した版の控え。固定の値と、52週目を足す試験はこちらで行う。取り直しても更新しない。 */
const data: YearlyData = json('../../tests/fixtures/yearly-2026-1224.json');
const voices: VoicesData = json('yearly-2026-voices.json');
const comments: CommentsData = json('yearly-2026-comments.json');
const sayings: SayingSpec[] = json('yearly-2026-quotes.json');
const articles: Article[] = readArticles();
const clone = <T>(value: T): T => structuredClone(value);

function search(conditions: Conditions, hidden: string[] = []): string[] {
  const people = visiblePeople(data, hidden);
  return data.weeks
    .filter((week) => matchesWeek({
      date: week.date, held: isHeld(week), theme: week.theme ?? '', people: peopleOn(people, week.date).map(personLabel),
    }, conditions))
    .map((week) => week.date);
}

test('the year adds up to the fetched totals', () => {
  const year = summarizeYear(data);
  assert.deepEqual([year.weeks, year.held.length, year.live, year.replay, year.participants], [51, 44, 1014, 2113, 3134]);
  // 80,707秒 = 1,345分7秒。分は切り捨て。
  assert.deepEqual([year.minutes, year.hours], [1345, 22]);
  assert.deepEqual([year.first.session, year.last.session], [289, 332]);
  assert.deepEqual(['？', 'デザイナー', 'AI'].map(year.themesWith), [32, 13, 10]);
  assert.equal(groupByMonth(data.weeks).length, 12);
});

test('the share image lists the top three replay topics in date order', () => {
  const labels = ['デザイナー採用', 'Figma不要論', 'Design is Dead'];
  assert.deepEqual(yearlyCardTopics(current), labels);
  assert.deepEqual(yearlyCardTopics(data), labels);
  for (const date of ['2026-01-28', '2026-03-11', '2026-06-17']) {
    const changed = clone(data);
    changed.weeks.find((week) => week.date === date)!.theme = '別のテーマ';
    assert.throws(() => yearlyCardTopics(changed), /共有画像/);
  }
});

test('refreshing replay counts must keep the same candidates and a single winner', () => {
  const refreshed = clone(data);
  const june = refreshed.weeks.find((week) => week.date === '2026-06-17')!;
  june.replay = 200;
  assert.deepEqual(yearlyCardTopics(refreshed), yearlyCardTopics(data));
  june.replay = 157;
  assert.throws(() => yearlyCardTopics(refreshed), /共有画像/);
  june.replay = 1;
  assert.throws(() => yearlyCardTopics(refreshed), /共有画像/);
});

test('the rankings match the fetched values, and ties share a rank', () => {
  const rows = (key: 'live' | 'replay' | 'participants') => rankWeeks(data, key).map(({ rank, week }) => [rank, week.date.slice(5), week.session, week[key]]);
  // 28人が3回あり、どれも10位。境目で切らずに12行になる。
  assert.deepEqual(rows('live'), [
    [1, '04-08', 299, 58], [2, '06-17', 308, 51], [3, '01-28', 291, 41], [4, '04-22', 301, 40], [5, '03-18', 298, 38], [6, '07-01', 310, 37],
    [7, '05-13', 303, 34], [8, '10-14', 323, 33], [9, '02-18', 294, 30], [10, '02-04', 292, 28], [10, '03-04', 296, 28], [10, '05-20', 304, 28],
  ]);
  assert.deepEqual(rows('replay'), [
    [1, '03-11', 297, 157], [2, '06-17', 308, 137], [3, '01-28', 291, 132], [4, '05-27', 305, 116], [5, '04-08', 299, 97],
    [6, '03-04', 296, 91], [7, '07-08', 311, 80], [8, '10-14', 323, 78], [9, '05-20', 304, 62], [10, '06-03', 306, 61],
  ]);
  assert.deepEqual(rows('participants'), [
    [1, '06-17', 308, 188], [2, '03-11', 297, 179], [3, '01-28', 291, 173], [4, '04-08', 299, 155], [5, '05-27', 305, 140],
    [6, '03-04', 296, 119], [7, '10-14', 323, 111], [8, '07-08', 311, 99], [9, '05-13', 303, 94], [9, '07-01', 310, 94],
  ]);
  // 同じ順位の次は、その回数ぶん飛ぶ。
  assert.deepEqual(rankWeeks(data, 'participants', 11).at(-1)!.rank, 11);
});

test('the other angles rank by ratio and by the number of speakers', () => {
  const angles = rankAngles(data);
  const rows = (key: keyof typeof angles) => angles[key].map(({ rank, week, text }) => [rank, week.date.slice(5), week.session, text]);
  assert.deepEqual(rows('later'), [[1, '03-11', 297, '7.1'], [2, '06-10', 307, '6.4'], [3, '05-27', 305, '4.8'], [4, '08-19', 317, '4.5'], [5, '07-08', 311, '4.2']]);
  assert.deepEqual(rows('there'), [[1, '10-21', 324, '74'], [2, '08-05', 315, '70'], [3, '11-18', 328, '65'], [4, '11-25', 329, '59'], [5, '04-22', 301, '57']]);
  assert.deepEqual(rows('lively'), [
    [1, '03-04', 296, '5'],
    ...[['02-18', 294], ['03-18', 298], ['04-15', 300], ['05-20', 304], ['05-27', 305], ['06-03', 306], ['06-17', 308], ['06-24', 309], ['11-11', 327], ['12-02', 330], ['12-09', 331]]
      .map(([date, session]) => [2, date, session, '4']),
  ]);
});

test('comments are replies plus quotes, and a missing week is never read as zero', () => {
  // 12月24日版の44回。週を足しても、この44回の合計は変わらない。
  const counted: CommentsData = { ...comments, weeks: comments.weeks.filter(({ date }) => data.weeks.some((week) => week.date === date)) };
  const sum = (key: 'replies' | 'quotes') => counted.weeks.reduce((total, week) => total + week[key], 0);
  assert.deepEqual([counted.weeks.length, sum('replies'), sum('quotes'), sum('replies') + sum('quotes')], [44, 106, 30, 136]);
  const rows = (lowest?: number) => rankComments(data, counted, lowest).map(({ rank, week, text, replies, quotes }) => [rank, week.date.slice(5), week.session, text, replies, quotes]);
  const five = [[1, '02-04', 292, '11', 10, 1], [1, '06-17', 308, '11', 9, 2], [3, '03-11', 297, '10', 8, 2], [4, '07-01', 310, '9', 8, 1], [4, '08-19', 317, '9', 9, 0]];
  assert.deepEqual(rows(), five);
  assert.deepEqual(rows(6), [...five, [6, '04-15', 300, '8', 8, 0]]);
  assert.equal(commentsFetchedCopy(counted), '2026年12月24日 8:02〜8:04（日本時間）に取得した値です。4月15日だけは、2026年12月27日に取得した値です。');
  assert.equal(commentsTotalCopy(counted), '44回の合計は、リプライ106件＋引用30件＝136件です。');
  // 「取得」に例外の断りを付けるのは、違う日に取得した回があるときと、ほかの数字だけを取り直したとき。
  const together: CommentsData = { ...counted, fetchedAt: data.fetchedAt, weeks: counted.weeks.map(({ fetchedOn, ...week }) => week) };
  assert.deepEqual([commentsFetchedApart(data, counted), commentsFetchedApart(data, together)], [true, false]);
  assert.equal(commentsFetchedApart({ ...data, fetchedAt: { from: '2027-01-02T08:02:35+09:00', to: '2027-01-02T08:04:37+09:00' } }, together), true);
  assert.throws(() => rankComments(data, { ...counted, weeks: counted.weeks.slice(1) }), /2026-01-07: コメントの数がありません/);
  assert.throws(() => rankComments(data, { ...counted, weeks: [...counted.weeks, { date: '2026-01-21', replies: 0, quotes: 0 }] }), /合わない行/);
});

test('ratios are rounded half up, tie before rounding, and never divide by zero', () => {
  const next = clone(data);
  const [a, b, c] = next.weeks.filter(isHeld);
  Object.assign(a, { live: 20, replay: 201, participants: 221 }); // 10.05 → 10.1
  Object.assign(b, { live: 40, replay: 402, participants: 442 }); // 同じ比率
  Object.assign(c, { live: 0, replay: 500, participants: 0 });
  const { later, there } = rankAngles(next);
  assert.deepEqual(later.slice(0, 3).map(({ rank, text, week }) => [rank, text, week.date]), [[1, '10.1', a.date], [1, '10.1', b.date], [3, '7.1', '2026-03-11']]);
  assert.ok([...later, ...there].every(({ week }) => week.date !== c.date));
});

test('the gap between listeners and live plus replay is described from the data', () => {
  assert.equal(listenerGaps(data), 'ライブとリプレイの合計とほぼ一致し、4回だけ、1〜3の差があります。');
  const next = clone(data);
  for (const week of next.weeks.filter(isHeld)) week.participants = week.live + week.replay;
  assert.equal(listenerGaps(next), 'ライブとリプレイの合計と一致します。');
  next.weeks.filter(isHeld)[0].participants += 2;
  assert.equal(listenerGaps(next), 'ライブとリプレイの合計とほぼ一致し、1回だけ、2の差があります。');
});

test('line breaks never change a theme', () => {
  for (const { theme } of data.weeks.filter(isHeld)) assert.equal(themeParts(theme).join(''), theme);
  assert.deepEqual(themeParts('Figma不要論どうおもう？'), ['Figma不要論', 'どうおもう？']);
  assert.equal(themeParts('東大に「デザイン学部」、どう感じる？').length, 1);
  assert.deepEqual(themeParts('デザイナー採用って、今どう？'), ['デザイナー採用って、', '今どう？']);
});

test('search follows the examples in the spec', () => {
  assert.equal(search({ person: 'ボッコちゃん' }).length, 11);
  assert.deepEqual(search({ person: 'ボッコちゃん', month: '11' }), ['2026-11-11']);
  assert.deepEqual(search({ word: '若い頃' }), ['2026-08-12']);
  assert.deepEqual(search({ word: 'デザイナーは不要なのか？' }), ['2026-04-08', '2026-10-14']);
  assert.deepEqual(search({ date: '2026-02-25' }), ['2026-02-25']);
  assert.deepEqual(search({ date: '2026-01-21' }), []);
  assert.deepEqual(search({ word: '存在しないことば' }), []);
});

test('search ignores width, case, @, spaces and 﨑/崎', () => {
  for (const person of ['岩崎', '岩﨑', '@iwsk_designer', '＠ＩＷＳＫ_designer', '  岩崎勝利 ']) {
    assert.equal(search({ person }).length, 43, person);
  }
  // 候補から選んだときの文字でも当たる。
  for (const person of data.people) assert.deepEqual(search({ person: personLabel(person) }), person.dates, person.handle);
  assert.deepEqual(search({ word: 'figma' }), ['2026-03-11']);
  assert.equal(hasConditions({ person: '  ', word: '', month: '', date: '' }), false);
});

test('the data in use is well formed, whatever weeks it holds', () => {
  const year = summarizeYear(current);
  assert.deepEqual([current.weeks[0].date, current.weeks.at(-1)!.date], [current.period.from, current.period.to]);
  assert.deepEqual(year.held.map((week) => week.session), year.held.map((_, i) => year.first.session + i));
  for (const person of current.people) {
    assert.equal(person.dates.length, person.count, person.handle);
    for (const date of person.dates) assert.ok(year.held.some((week) => week.date === date), `${person.handle}: ${date}`);
    assert.match(iconOf(person, articles) ?? '', /^https:\/\/pbs\.twimg\.com\/profile_images\//, person.handle);
  }
  // 12月24日の版にあった週は、取り直しても日付・状態・回番号・テーマが変わらない（数字は増えてよい）。
  const fixed = ({ date, status, session, theme, url }: YearlyData['weeks'][number]) => ({ date, status, session, theme, url });
  assert.deepEqual(current.weeks.slice(0, data.weeks.length).map(fixed), data.weeks.map(fixed));
});

test('only the private-use character is dropped from display names', () => {
  const person = data.people.find((item) => item.handle === 'Perk_sh')!;
  assert.ok(person.name.includes(''), 'データは X の表示名のまま');
  assert.equal(displayName(person.name), 'ショウヘイ アプリ作家');
  assert.equal(normalizeQuery(person.name), 'ショウヘイ アプリ作家');
  for (const other of data.people.filter((item) => item !== person)) assert.equal(displayName(other.name), other.name);
});

test('adopted quotes match the articles character by character', () => {
  assert.equal(resolveQuotes(voices.voices, articles, voices).length, 7);
  assert.equal(resolveQuotes(voices.greetings, articles, voices).length, 5);
  const speakers = new Set(resolveQuotes(voices.voices, articles).flatMap(({ lines }) => lines.map((line) => line.handle?.toLowerCase())));
  speakers.delete(undefined);
  // 7件を選んだ時点（2026年12月24日）で、2026年の記事に名前のあった方の全員。
  // あとから過去の回の記事を足して名前のある方が増えても、選び直しは求めないので、記事からは数えない。
  assert.deepEqual([...speakers].sort(), [
    'iwsk_designer', 'katsuki_inoue', 'kgsi', 'kubo_shinsuke', 'masatosuzuki_', 't_aoironoall', 'tsuyoshi_osiire',
  ], '選んだ時点で記事に名前のあった登壇者が全員入る');
});

test('the sayings are whole sentences from the articles, and never repeat the other quotes', () => {
  const resolved = resolveSayings(sayings, articles, voices);
  assert.equal(resolved.length, 16);
  for (const { spec } of resolved) {
    const block = parseBlocks(articles.find(({ date }) => date === spec.article)!.body).find((item) => item.type === 'line' && item.speaker === spec.speaker && item.text.includes(spec.text)) as { text: string };
    const [before, after] = block.text.split(spec.text);
    assert.match(before, /^$|。$/, `${spec.article}: 文の途中から始まっています`);
    assert.ok(/[。）]$/.test(spec.text) || after === '', `${spec.article}: 文の途中で終わっています`);
    for (const other of [...voices.voices, ...voices.greetings].filter(({ article }) => article === spec.article)) {
      for (const { text } of other.blocks) assert.ok(!text.includes(spec.text) && !spec.text.includes(text), `${spec.article}: 一言かあいさつと重なっています`);
    }
  }
});

test('a saying stops when the article, the speaker or the cited words differ', () => {
  const article: Article = {
    id: 'example', date: '2026-01-01',
    body: ':::line 質問者\nどうですか。\n:::\n:::line 回答者\nはい。そう思います。\n:::',
    speakers: [{ name: '質問者', handle: 'host' }, { name: '回答者', handle: 'guest' }],
  };
  const other = { ...article, id: 'other', date: '2026-01-02', body: article.body.replace('そう思います。', '少し違います。') };
  const articles = [article, other];
  const spec = { article: article.date, block: 1, speaker: '回答者', text: 'そう思います。', context: '「どうですか。」と聞かれて。' };
  const saying = resolveSaying(spec, articles);
  assert.equal(saying.asked, 'host');
  // 前に書き足されて番号がずれても見つける。
  assert.deepEqual(resolveSaying(spec, [{ ...article, body: `:::aside\n補足。\n:::\n\n${article.body}` }]), saying);
  for (const wrong of [{ text: `${spec.text}ね` }, { text: '' }, { speaker: '質問者' }, { article: other.date }, { context: '「言っていないこと」と聞かれて。' }]) {
    assert.throws(() => resolveSaying({ ...spec, ...wrong }, articles), /名言/, JSON.stringify(wrong));
  }
  // 載せないと決めたブロックは、一部だけでも使えない。
  const block = parseBlocks(article.body)[spec.block] as { text: string };
  assert.throws(() => resolveSaying(spec, articles, [{ article: spec.article, sha256: sha256(block.text) }]), /載せないと決めた/);
  // 外した方のことばは、話したものも、補足で引いたものも落ちる。
  const answer = { ...spec, context: undefined };
  const question = { article: article.date, block: 0, speaker: '質問者', text: 'どうですか。' };
  const left = resolveSayings([question, spec, answer], articles, { hidden: ['@Host'] });
  assert.deepEqual(left.map((item) => item.spec), [answer]);
});

test('articles are read the way the site reads them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yearly-articles-'));
  try {
    const write = (name: string, date: string, speaker: string) => writeFileSync(join(dir, name),
      `---\ndate: ${date}\ntitle: "仮"\nlead: "仮"\ntags: [AI]\nspeakers:\n  - name: 岩﨑勝利\n${speaker}spaceUrl: "https://x.com/i/spaces/x"\n---\n\n:::line 岩﨑勝利\nあ\n:::\n`);
    write('2027-01-06.md', '2027-01-06', '    handle: " @iwsk_designer "\n    icon: " https://example.com/new.jpg "\n');
    write('2027-01-13.md', '"2027-01-13"', '    handle: "@iwsk_designer"\n    icon: "  "\n');
    const read: Article[] = readArticles(dir);
    assert.deepEqual(read.map(({ id, date, speakers }) => ({ id, date, handle: speakers[0].handle, icon: speakers[0].icon })), [
      { id: '2027-01-13', date: '2027-01-13', handle: 'iwsk_designer', icon: undefined },
      { id: '2027-01-06', date: '2027-01-06', handle: 'iwsk_designer', icon: 'https://example.com/new.jpg' },
    ]);
    assert.equal(iconOf(data.people.find((person) => person.handle === 'iwsk_designer')!, read), 'https://example.com/new.jpg');
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('the body and the ID come out as Astro makes them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yearly-articles-'));
  try {
    const front = (slug = '') => `---\ndate: "2027-01-06"\n${slug}title: "仮"\nlead: "仮"\ntags: [AI]\nspaceUrl: "https://x.com/i/spaces/x"\n---\n`;
    const body = ':::line 岩﨑勝利\nあ\n:::';
    // 先頭の空行、改行コード、BOM。どれも本文だけが残る。
    for (const text of [front(), `\n${front()}`, ` \n\n${front()}`, `\uFEFF${front()}`, front().replaceAll('\n', '\r\n')]) {
      writeFileSync(join(dir, '2027-01-06.md'), `${text}\n${body}\n`);
      const [article] = readArticles(dir);
      assert.deepEqual([article.id, article.body], ['2027-01-06', body]);
    }
    for (const [name, slug, id] of [['2027-01-06.md', 'slug: new-year\n', 'new-year'], ['New Year!.md', '', 'new-year'], ['a/index.md', '', 'a']]) {
      rmSync(dir, { recursive: true });
      mkdirSync(join(dir, 'a'), { recursive: true });
      writeFileSync(join(dir, name), `${front(slug)}\n${body}\n`);
      assert.equal(readArticles(dir)[0].id, id);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('a quote is still found when blocks are added around it or the article URL changes', () => {
  const spec = voices.voices.find(({ article }) => article === '2026-10-07')!;
  const article = articles.find(({ id }) => id === spec.article)!;
  const lines = resolveQuote(spec, articles);
  const added = ':::aside\nあとから足した補足。\n:::\n\n';
  assert.deepEqual(resolveQuote(spec, [{ ...article, body: added + article.body }]), lines);
  assert.deepEqual(resolveQuotes([spec], [{ ...article, id: 'moved' }]), [{ spec, id: 'moved', lines }]);
  // 引用の途中に足されたら、つなげずに止める。
  const [first] = spec.blocks;
  const cut = article.body.replace(first.text, `${first.text}\n:::\n\n${added.trimEnd().replace(/\n:::$/, '')}`);
  assert.notEqual(cut, article.body);
  assert.throws(() => resolveQuote(spec, [{ ...article, body: cut }]), /一致しません|載せられない/);
});

test('altered quotes are rejected', () => {
  const pick = (article: string) => clone(voices.voices.find((spec) => spec.article === article)!);
  const rejects = (label: string, spec: ReturnType<typeof pick>) => assert.throws(() => resolveQuote(spec, articles), undefined, label);

  const swapped = pick('2026-10-07');
  [swapped.blocks[0].speaker, swapped.blocks[1].speaker] = [swapped.blocks[1].speaker, swapped.blocks[0].speaker];
  rejects('話者の入れ替え', swapped);

  const cut = pick('2026-10-07');
  cut.blocks[1].text = cut.blocks[1].text.replace('（笑）', '');
  rejects('語尾の欠け', cut);

  const joined = pick('2026-06-17');
  joined.blocks.splice(2, 1);
  rejects('離れたセリフの連結', joined);

  const moved = pick('2026-10-07');
  moved.article = '2026-10-14';
  rejects('別の記事', moved);

  const flat = pick('2026-12-09');
  assert.ok(flat.blocks[3].text.includes('\n\n'));
  flat.blocks[3].text = flat.blocks[3].text.replace('\n\n', '\n');
  rejects('改段落の消失', flat);
});

test('held-back and excluded blocks can never be adopted', () => {
  for (const { article, sha256: digest } of voices.excluded) {
    const blocks = parseBlocks(articles.find((item) => item.id === article)!.body);
    const index = blocks.findIndex((block) => block.type !== 'hold' && sha256(block.text) === digest);
    assert.ok(index >= 0, `${article}: 載せない一覧が記事と合いません。記事を直したら一覧も見直してください`);
    const block = blocks[index] as { type: 'line' | 'narration'; speaker?: string; text: string };
    assert.throws(() => resolveQuote({ article, from: index, to: index, blocks: [block] }, articles, voices.excluded), /載せないと決めた/);
  }
  const body = ':::line A\nあ\n:::\n\n:::hold\n:::\n\n:::line A\nい\n:::\n';
  const fake: Article = { id: 'x', date: '2026-01-01', body, speakers: [{ name: 'A', handle: 'a' }] };
  const line = (text: string) => ({ type: 'line' as const, speaker: 'A', text });
  assert.throws(() => resolveQuote({ article: 'x', from: 0, to: 2, blocks: [line('あ'), line(''), line('い')] }, [fake]), /hold/);
  // ハンドルの無い話者は、X へのリンクも、外す設定との照合もできないので載せない。
  const nameless: Article = { ...fake, speakers: [{ name: 'A' }] };
  assert.throws(() => resolveQuote({ article: 'x', from: 0, to: 0, blocks: [line('あ')] }, [nameless]), /ハンドル/);
});

test('the December line that was ruled out can never be adopted, not even in part', () => {
  const article = articles.find(({ date }) => date === '2026-12-02')!;
  const blocks = parseBlocks(article.body);
  const at = blocks.findIndex((block) => block.type === 'line' && block.text.startsWith('なんかこれ、もうちょっと趣旨外れちゃうかもしれないですけど、'));
  const { speaker, text } = blocks[at] as { speaker: string; text: string };
  assert.equal(speaker, 'かねこつよし');
  const sentences = text.match(/[^。]+(?:。|$)/g)!;
  assert.equal(sentences.length, 3);
  for (const part of [text, ...sentences, '来た時点であんまりやりたくないですね。', '俺のためです（笑）']) {
    const spec: SayingSpec = { article: article.date, block: at, speaker, text: part };
    // 止まるのは、載せない一覧にあるから。一覧が無ければ、記事と合うので通ってしまう。
    assert.equal(resolveSaying(spec, articles).line.text, part);
    assert.throws(() => resolveSaying(spec, articles, voices.excluded), /載せないと決めた/, part);
    assert.throws(() => resolveSayings([...sayings, spec], articles, voices), /載せないと決めた/, part);
    // 番号をずらして書いても同じ。
    assert.throws(() => resolveSaying({ ...spec, block: 0 }, articles, voices.excluded), /載せないと決めた/, part);
    // 一言・あいさつは、全文なら一覧で、一部なら記事との照合で止まる。
    assert.throws(() => resolveQuote({ article: article.date, from: at, to: at, blocks: [{ type: 'line', speaker, text: part }] }, articles, voices.excluded),
      part === text ? /載せないと決めた/ : /一致しません/, part);
  }
});

test('hiding one handle removes the person everywhere but the timeline', () => {
  const hidden = ['@T_aoironoall'];
  const people = visiblePeople(data, hidden);
  assert.equal(people.length, 14);
  assert.deepEqual(search({ person: 'ボッコちゃん' }, hidden), []);
  assert.deepEqual(search({ person: 't_aoironoall' }, hidden), []);
  assert.deepEqual(resolveQuotes(voices.voices, articles, { hidden }).map(({ spec }) => spec.article),
    ['2026-01-28', '2026-04-08', '2026-06-17', '2026-08-19', '2026-10-07']);
  assert.equal(resolveQuotes(voices.greetings, articles, { hidden: ['tsuyoshi_osiire'] }).length, 0);
  assert.equal(summarizeYear(data).held.length, 44);
});

test('every speaker has an icon, from the article when there is one', () => {
  for (const person of data.people) assert.match(iconOf(person, articles) ?? '', /^https:\/\/pbs\.twimg\.com\/profile_images\//, person.handle);
  assert.equal(data.people.filter((person) => person.icon).length, 8);
});

test('the two days that shared a theme point at each other', () => {
  const held = data.weeks.filter(isHeld);
  const pairs = held.flatMap((week) => sameTheme(data, week).map((other) => [week.date, other.date]));
  assert.deepEqual(pairs, [['2026-04-08', '2026-10-14'], ['2026-10-14', '2026-04-08']]);
});

test('the host is introduced by role, and not at all when hidden', () => {
  const shown = yearCopy(data, visiblePeople(data, []));
  assert.equal(shown.intro, '毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。ホストはかねこつよし（@tsuyoshi_osiire）。');
  assert.match(shown.people, /。ホストを含めて15名。/);
  const hostHidden = yearCopy(data, visiblePeople(data, ['tsuyoshi_osiire']));
  assert.equal(hostHidden.intro, '毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。');
  assert.match(hostHidden.people, /^ありがとうございました。14名。/);
  // 並び順が変わっても、別の人をホストにしない。
  assert.equal(yearCopy(data, [...data.people].reverse()).intro, shown.intro);
  assert.equal(yearCopy(data, [...data.people].reverse()).people, shown.people);
});

test('the fetched date keeps its own year', () => {
  assert.deepEqual(fetchedCopy(data.fetchedAt), {
    label: '2026年12月24日 朝8時台（日本時間）', range: '2026年12月24日 8:02〜8:04（日本時間）',
  });
  assert.deepEqual(fetchedCopy({ from: '2027-01-02T08:02:35+09:00', to: '2027-01-02T08:04:37+09:00' }), {
    label: '2027年1月2日 朝8時台（日本時間）', range: '2027年1月2日 8:02〜8:04（日本時間）',
  });
  // 日や時間帯をまたいだら、数字のそばでも縮めない。
  const overnight = '2026年12月31日 23:58〜2027年1月1日 0:03（日本時間）';
  assert.deepEqual(fetchedCopy({ from: '2026-12-31T23:58:00+09:00', to: '2027-01-01T00:03:00+09:00' }), { label: overnight, range: overnight });
  assert.equal(fetchedCopy({ from: '2027-01-02T08:58:00+09:00', to: '2027-01-02T09:03:00+09:00' }).label, '2027年1月2日 8:58〜9:03（日本時間）');
  // 「朝」は朝にだけ付ける。
  const labelAt = (hour: string) => fetchedCopy({ from: `2027-01-01T${hour}:01:00+09:00`, to: `2027-01-01T${hour}:03:00+09:00` }).label;
  assert.equal(labelAt('00'), '2027年1月1日 0時台（日本時間）');
  assert.equal(labelAt('13'), '2027年1月1日 13時台（日本時間）');
});

test('a 52nd week that was held changes the period, counts and copy', () => {
  const next = clone(data);
  next.period.to = '2026-12-30';
  next.weeks.push({ date: '2026-12-30', status: 'held', session: 333, theme: '仮？', url: 'https://x.com/i/spaces/x', live: 1, replay: 2, participants: 3, seconds: 1800 });
  const year = summarizeYear(next);
  assert.deepEqual([year.weeks, year.held.length, year.last.session, year.live, year.themesWith('？')], [52, 45, 333, 1015, 33]);
  const copy = yearCopy(next, next.people);
  assert.equal(copy.until, '12月30日');
  assert.equal(copy.term, '2026年1月7日から12月30日まで');
  assert.equal(copy.description, 'インハウスデザイナー朝会の2026年、全45回を振り返ります。デザイナー採用、Figma不要論、Design is Dead。リプレイ1位は？ 各回のテーマや登壇者、ランキング、記事から選んだ名言も紹介します。');
});

test('a 52nd week that could not be confirmed only extends the period', () => {
  const next = clone(data);
  next.period.to = '2026-12-30';
  next.weeks.push({ date: '2026-12-30', status: 'unconfirmed' });
  const year = summarizeYear(next);
  assert.deepEqual([year.weeks, year.held.length, year.last.session, year.live], [52, 44, 332, 1014]);
  const copy = yearCopy(next, next.people);
  assert.equal(copy.term, '2026年1月7日から12月30日まで');
  assert.equal(copy.description, 'インハウスデザイナー朝会の2026年、全44回を振り返ります。デザイナー採用、Figma不要論、Design is Dead。リプレイ1位は？ 各回のテーマや登壇者、ランキング、記事から選んだ名言も紹介します。');
});

test('the home notice closes at the end of January 2027 in Japan', () => {
  assert.equal(noticeIsOpen('2027-01-31', new Date('2027-01-31T14:59:59Z')), true);
  assert.equal(noticeIsOpen('2027-01-31', new Date('2027-01-31T15:00:00Z')), false);
});

test('the site is republished within a day after the home notice closes', () => {
  const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const [, minute, hour, day, month] = workflow.match(/cron: "(\d+) (\d+) (\d+) (\d+) \*"/)!.map(Number);
  const end = noticeEnd(noticeUntil);
  const run = Date.UTC(new Date(end).getUTCFullYear(), month - 1, day, hour, minute);
  assert.ok(run > end && run - end < 24 * 60 * 60 * 1000, '期限の直後に出し直す予定がありません');
});
