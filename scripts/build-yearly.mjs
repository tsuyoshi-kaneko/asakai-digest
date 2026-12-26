/**
 * 特設ページの公開用データを作る（手元だけで動かす。公開時のビルドでは動かない）。
 *
 *   npm run yearly:data -- /path/to/yearly-2026
 *
 * 集計の CSV と raw/ を読み、検査に通ったときだけ src/data/yearly-2026.json を書く。
 * user_id、raw/ の中身、備考の文は JSON に入れない。
 *
 *   npm run yearly:data -- /path/to/yearly-2026 --check   書かずに、いまの JSON が CSV のとおりかだけを確かめる
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readArticles } from './articles.mjs';

const source = process.argv[2];
assert.ok(source, '集計データの場所を渡してください: npm run yearly:data -- <dir>');
const YEAR = 2026;
const OUT = 'src/data/yearly-2026.json';

/** 12月24日に取得した分を正しく読めたかの基準（仕様書 付録A）。取り直したら更新する。 */
const EXPECTED = {
  period: { from: '2026-01-07', to: '2026-12-23' },
  sessions: [289, 332],
  counts: { held: 44, off: 1, cancelled: 1, unconfirmed: 5 },
  /** seconds は、各回の開始から終了までの長さ（秒）。 */
  totals: { live: 1014, replay: 2113, participants: 3134, seconds: 80707 },
  top: {
    live: [['2026-04-08', 58], ['2026-06-17', 51], ['2026-01-28', 41], ['2026-04-22', 40], ['2026-03-18', 38]],
    replay: [['2026-03-11', 157], ['2026-06-17', 137], ['2026-01-28', 132], ['2026-05-27', 116], ['2026-04-08', 97]],
    participants: [['2026-06-17', 188], ['2026-03-11', 179], ['2026-01-28', 173], ['2026-04-08', 155], ['2026-05-27', 140]],
  },
  /** ちがう角度で見ると。比率は、丸める前の [分子, 分母]。 */
  angles: {
    later: [['2026-03-11', 157, 22], ['2026-06-10', 45, 7], ['2026-05-27', 116, 24], ['2026-08-19', 58, 13], ['2026-07-08', 80, 19]],
    there: [['2026-10-21', 25, 34], ['2026-08-05', 26, 37], ['2026-11-18', 20, 31], ['2026-11-25', 23, 39], ['2026-04-22', 40, 70]],
    lively: { 5: 1, 4: 11 },
  },
  words: { '？': 32, 'デザイナー': 13, 'AI': 10 },
  people: 15,
  appearances: 134,
};

function parseCsv(file) {
  const text = readFileSync(join(source, file), 'utf8').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((cells) => {
    assert.equal(cells.length, head.length, `${file}: 列の数`);
    return Object.fromEntries(head.map((key, i) => [key, cells[i]]));
  });
}

function statusOf(row) {
  if (row['回番号']) return 'held';
  if (/^休会.*中止/.test(row['備考'])) return 'cancelled';
  if (row['備考'].startsWith('休会')) return 'off';
  if (row['備考'].startsWith('開催を確認できず')) return 'unconfirmed';
  throw new Error(`${row['日付']}: 状態が分かりません`);
}

const sessions = parseCsv('sessions_2026.csv');
const appearances = parseCsv('appearances_2026.csv');
const rooms = readdirSync(join(source, 'raw'))
  .filter((name) => name.endsWith('_AudioSpaceById.json'))
  .map((name) => JSON.parse(readFileSync(join(source, 'raw', name), 'utf8')).data.audioSpace);
const spacesApi = ['spaces_api_by_ids.json', 'spaces_api_extra_ids.json']
  .map((name) => JSON.parse(readFileSync(join(source, 'raw', name), 'utf8')));
// 今回の集計期間の記事だけを見る。期間のあとの回の記事が先に公開されていても、同じ資料から同じ結果を作り直せるように。
const articles = readArticles().filter(({ date }) => date >= EXPECTED.period.from && date <= EXPECTED.period.to);

const integer = (value, label) => {
  assert.match(value, /^\d+$/, label);
  return Number(value);
};

/** 「09:00:31–09:31:50」の長さ（秒）。日付をまたぐ回は無い。 */
const lengthOf = (value, label) => {
  const [, ...parts] = value.match(/^(\d\d):(\d\d):(\d\d)–(\d\d):(\d\d):(\d\d)$/) ?? assert.fail(`${label}: 開始–終了`);
  const [h1, m1, s1, h2, m2, s2] = parts.map(Number);
  const seconds = (h2 - h1) * 3600 + (m2 - m1) * 60 + (s2 - s1);
  assert.ok(seconds > 0, `${label}: 終了が開始より前です`);
  return seconds;
};

const weeks = sessions.map((row) => {
  const date = row['日付'];
  const status = statusOf(row);
  if (status !== 'held') {
    for (const key of ['回番号', 'テーマ', 'URL', 'ライブ聴取', 'リプレイ再生', '参加人数', '登壇者', '開始–終了(JST)']) {
      assert.equal(row[key], '', `${date}: 開催していない週に ${key} があります`);
    }
    return { date, status };
  }
  assert.match(row.URL, /^https:\/\/x\.com\/i\/spaces\/\w+$/, date);
  return {
    date,
    status,
    session: integer(row['回番号'].replace(/^第(\d+)回$/, '$1'), `${date}: 回番号`),
    theme: row['テーマ'],
    url: row.URL,
    live: integer(row['ライブ聴取'], `${date}: ライブ聴取`),
    replay: integer(row['リプレイ再生'], `${date}: リプレイ再生`),
    participants: integer(row['参加人数'], `${date}: 参加人数`),
    seconds: lengthOf(row['開始–終了(JST)'], date),
  };
});
const held = weeks.filter((week) => week.status === 'held');

// 51週: 毎週水曜が抜けなく並ぶ。
weeks.forEach((week, i) => {
  assert.equal(new Date(`${week.date}T00:00:00Z`).getUTCDay(), 3, `${week.date}: 水曜ではありません`);
  if (i > 0) assert.equal(Date.parse(week.date) - Date.parse(weeks[i - 1].date), 7 * 864e5, `${week.date}: 週が抜けています`);
});
assert.deepEqual({ from: weeks[0].date, to: weeks.at(-1).date }, EXPECTED.period);
for (const [status, count] of Object.entries(EXPECTED.counts)) {
  assert.equal(weeks.filter((week) => week.status === status).length, count, status);
}
assert.deepEqual(
  held.map((week) => week.session),
  Array.from({ length: EXPECTED.sessions[1] - EXPECTED.sessions[0] + 1 }, (_, i) => EXPECTED.sessions[0] + i),
  '回番号に重複か抜けがあります',
);
for (const [key, total] of Object.entries(EXPECTED.totals)) {
  assert.equal(held.reduce((sum, week) => sum + week[key], 0), total, `${key} の合計`);
  if (!EXPECTED.top[key]) continue;
  const top = [...held].sort((a, b) => b[key] - a[key]).slice(0, 5).map((week) => [week.date, week[key]]);
  assert.deepEqual(top, EXPECTED.top[key], `${key} の上位`);
}

// raw/ の部屋ごとの値、公開タイトルと突き合わせる。
for (const week of held) {
  const room = rooms.find((item) => item.metadata.rest_id === week.url.split('/').at(-1));
  assert.ok(room, `${week.date}: raw/ に部屋がありません`);
  assert.equal(room.metadata.total_live_listeners, week.live, `${week.date}: ライブ`);
  assert.equal(room.metadata.total_replay_watched, week.replay, `${week.date}: 再生`);
  // 秒より下は、開始と終了のそれぞれで切り捨てた値の差。
  const [start, end] = [room.metadata.started_at, room.metadata.ended_at].map((ms) => Math.floor(Number(ms) / 1000));
  assert.equal(end - start, week.seconds, `${week.date}: 開始から終了までの長さ`);
  // 参加人数だけは AudioSpaceById に無く、Spaces API の値。
  const api = spacesApi.flatMap((file) => file.data).filter((item) => item.id === room.metadata.rest_id);
  assert.equal(api.length, 1, `${week.date}: Spaces API の記録が1件ではありません`);
  assert.equal(api[0].participant_count, week.participants, `${week.date}: 参加人数`);
  const title = room.metadata.title.replaceAll('　', ' ').replace(/\s*#インハウスデザイナー朝会\s*$/, '').trim();
  assert.equal(title.replace(/（再開）$/, ''), week.theme, `${week.date}: テーマ`);
}

/** X のハンドルは大文字と小文字を区別しない。照合のときだけそろえ、表記は元のまま載せる。 */
const same = (handle) => handle?.toLowerCase();
const articleHandles = new Set(
  articles.flatMap((item) => item.speakers).filter((s) => s.icon).map((s) => same(s.handle)),
);
const icons = new Map();
for (const user of rooms.flatMap((room) => [...(room.participants?.admins ?? []), ...(room.participants?.speakers ?? [])])) {
  if (user.avatar_url) icons.set(same(user.twitter_screen_name), { url: user.avatar_url, id: user.user_results?.rest_id });
}

const people = appearances.map((row) => {
  const handle = row['ハンドル'].replace(/^@/, '');
  assert.match(handle, /^\w{1,15}$/);
  const dates = row['出演した日付'].split('、');
  const count = integer(row['回数'], handle);
  assert.equal(dates.length, count, `${handle}: 回数と日付`);
  assert.equal(new Set(dates).size, count, `${handle}: 日付の重複`);
  for (const date of dates) {
    const session = sessions.find((item) => item['日付'] === date);
    assert.ok(session?.['回番号'], `${handle}: ${date} は開催日ではありません`);
    assert.ok(same(session['登壇者']).includes(same(`(@${handle})`)), `${handle}: ${date} の登壇者にいません`);
  }
  const roles = row['役割の内訳'].split('、').map((item) => {
    const [, role, n] = item.match(/^(\D+)(\d+)$/);
    return { role, count: Number(n) };
  });
  assert.equal(roles.reduce((sum, role) => sum + role.count, 0), count, `${handle}: 役割の内訳`);
  const person = { name: row['名前'], handle, count, roles, dates };
  if (!articleHandles.has(same(handle))) {
    const icon = icons.get(same(handle));
    assert.ok(icon, `${handle}: raw/ にアイコンがありません`);
    assert.equal(icon.id, row.user_id, `${handle}: アイコンの持ち主が違います`);
    assert.match(icon.url, /^https:\/\/pbs\.twimg\.com\/profile_images\/.+_normal\.\w+$/);
    person.icon = icon.url.replace(/_normal(\.\w+)$/, '_200x200$1');
  }
  return person;
});
assert.equal(people.length, EXPECTED.people);
assert.equal(people.reduce((sum, person) => sum + person.count, 0), EXPECTED.appearances);
for (const row of sessions.filter((item) => item['回番号'])) {
  assert.equal(people.filter((person) => person.dates.includes(row['日付'])).length, Number(row['登壇者数']), `${row['日付']}: 登壇者数`);
}

// ちがう角度で見ると、テーマのことば。比率は割り算をせず、たすき掛けで比べる。
const topRatio = (over, under) => [...held].sort((a, b) => b[over] * a[under] - a[over] * b[under]).slice(0, 5).map((week) => [week.date, week[over], week[under]]);
assert.deepEqual(topRatio('replay', 'live'), EXPECTED.angles.later, 'あとから伸びた回');
assert.deepEqual(topRatio('live', 'participants'), EXPECTED.angles.there, 'その場で聴かれた回');
for (const [count, times] of Object.entries(EXPECTED.angles.lively)) {
  assert.equal(sessions.filter((row) => row['登壇者数'] === count).length, times, `登壇者${count}人の回`);
}
assert.ok(sessions.every((row) => Number(row['登壇者数']) <= 5), '登壇者の最多');
for (const [word, times] of Object.entries(EXPECTED.words)) assert.equal(held.filter((week) => week.theme.includes(word)).length, times, `「${word}」がつく回`);

// 記事と、同じ日の CSV。
let matched = 0;
for (const article of articles) {
  const week = held.find((item) => item.date === article.date);
  assert.ok(week, `${article.id}: 同じ日の開催がありません`);
  assert.equal(article.session, week.session, `${article.id}: 回番号`);
  assert.equal(article.title, week.theme, `${article.id}: テーマ`);
  assert.equal(article.spaceUrl, week.url, `${article.id}: スペースURL`);
  assert.deepEqual(
    article.speakers.map((speaker) => same(speaker.handle)).sort(),
    people.filter((person) => person.dates.includes(article.date)).map((person) => same(person.handle)).sort(),
    `${article.id}: 登壇者`,
  );
  matched += 1;
}

const fetched = sessions.flatMap((row) => [row['AudioSpaceById取得日時(JST)'], row['Spaces API取得日時(JST)']]).filter(Boolean).sort();
const data = {
  year: YEAR,
  period: EXPECTED.period,
  fetchedAt: { from: fetched[0], to: fetched.at(-1) },
  weeks,
  people,
};
const json = `${JSON.stringify(data, null, 2)}\n`;
for (const row of appearances) {
  // postbuild は raw/ を読めないので、公開してよい値にない7桁以上の数字の並びを ID とみなして探す（verify-yearly.mjs）。
  assert.match(row.user_id, /^\d{7,}$/, `${row['ハンドル']}: user_id の形`);
  assert.ok(!new RegExp(`(?<!\\d)${row.user_id}(?!\\d)`).test(json), `${row['ハンドル']}: user_id が入っています`);
}
const check = process.argv.includes('--check');
if (check) assert.equal(readFileSync(OUT, 'utf8'), json, `${OUT} が CSV と違います`);
else writeFileSync(OUT, json);
console.log(`${check ? '照合成功' : '変換成功'}: ${weeks.length}週（開催 ${held.length}）、登壇者 ${people.length}名・延べ ${EXPECTED.appearances}回、記事と一致 ${matched}本 → ${OUT}`);
