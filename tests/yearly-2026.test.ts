import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore
import { readArticles } from '../scripts/yearly-articles.mjs';
import { parseBlocks } from '../src/lib/blocks.ts';
import { displayName, hasConditions, matchesWeek, normalizeQuery, type Conditions } from '../src/lib/yearly-search.ts';
import {
  groupByMonth, iconOf, isHeld, noticeIsOpen, peopleOn, personLabel, resolveQuote, resolveQuotes, sameTheme, sha256,
  summarizeYear, topWeeks, visiblePeople, type Article, type VoicesData, type YearlyData,
} from '../src/lib/yearly.ts';

const json = (name: string) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const data: YearlyData = json('yearly-2026.json');
const voices: VoicesData = json('yearly-2026-voices.json');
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
  assert.deepEqual([year.first.session, year.last.session], [289, 332]);
  assert.deepEqual(['？', 'デザイナー', 'AI'].map(year.themesWith), [32, 13, 10]);
  assert.deepEqual(topWeeks(data, 'live').map((week) => [week.date, week.live]), [['2026-04-08', 58], ['2026-06-17', 51], ['2026-01-28', 41]]);
  assert.deepEqual(topWeeks(data, 'replay').map((week) => week.replay), [157, 137, 132]);
  assert.deepEqual(topWeeks(data, 'participants').map((week) => week.participants), [188, 179, 173]);
  assert.equal(groupByMonth(data.weeks).length, 12);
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
  const speakers = new Set(resolveQuotes(voices.voices, articles).flatMap(({ lines }) => lines.map((line) => line.handle)));
  speakers.delete(undefined);
  const named = new Set(articles.filter((item) => item.date.startsWith('2026-')).flatMap((item) => item.speakers.map((s) => s.handle)));
  assert.deepEqual([...speakers].sort(), [...named].sort(), '記事に名前のある登壇者が全員入る');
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
  const fake: Article = { id: 'x', date: '2026-01-01', body, speakers: [{ name: 'A' }] };
  const line = (text: string) => ({ type: 'line' as const, speaker: 'A', text });
  assert.throws(() => resolveQuote({ article: 'x', from: 0, to: 2, blocks: [line('あ'), line(''), line('い')] }, [fake]), /hold/);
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

test('a 52nd week changes the counts', () => {
  const next = clone(data);
  next.weeks.push({ date: '2026-12-30', status: 'held', session: 333, theme: '仮？', url: 'https://x.com/i/spaces/x', live: 1, replay: 2, participants: 3 });
  const year = summarizeYear(next);
  assert.deepEqual([year.weeks, year.held.length, year.last.session, year.live, year.themesWith('？')], [52, 45, 333, 1015, 33]);
});

test('the home notice closes at the end of January 2027 in Japan', () => {
  assert.equal(noticeIsOpen('2027-01-31', new Date('2027-01-31T14:59:59Z')), true);
  assert.equal(noticeIsOpen('2027-01-31', new Date('2027-01-31T15:00:00Z')), false);
});
