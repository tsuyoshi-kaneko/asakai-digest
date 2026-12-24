/**
 * 記事・データ・設定・テンプレートを変えて本当にビルドし、postbuild の検査が正しく通る・止まるかを試す。
 *
 *   npm run verify:yearly:builds
 *
 * 一時フォルダーの写しの中だけで行い、手元のファイルと dist/ には触らない。
 * 仮の記事や仮の数字を使うので、公開時には動かさない。1分ほどかかる。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'yearly-builds-'));
const SKIP = new Set(['node_modules', 'dist', '.git', '.astro']);
const reset = () => {
  for (const name of readdirSync(root)) if (name !== 'node_modules') rmSync(join(root, name), { recursive: true });
  for (const name of readdirSync('.')) if (!SKIP.has(name)) cpSync(name, join(root, name), { recursive: true });
};
const npm = (...args) => {
  const { status, stdout, stderr } = spawnSync('npm', args, { cwd: root, encoding: 'utf8' });
  return { ok: status === 0, log: stdout + stderr };
};

const read = (file) => readFileSync(join(root, file), 'utf8');
const write = (file, text) => writeFileSync(join(root, file), text);
const replace = (file, from, to) => {
  const before = read(file);
  const after = before.replace(from, () => to);
  assert.notEqual(after, before, `${file}: 書き換わっていません`);
  write(file, after);
};
const PAGE = 'src/pages/2026/index.astro';
const DATA = 'src/data/yearly-2026.json';
const SETTINGS = 'src/data/yearly-2026-settings.ts';
const editData = (edit) => {
  const data = JSON.parse(read(DATA));
  edit(data);
  write(DATA, `${JSON.stringify(data, null, 2)}\n`);
};
/** 特設の地の文・名前と同じことばばかりを話す、仮の記事。 */
const article = (date, { title = '仮の回', spaceUrl = 'https://x.com/i/spaces/1xxxxxxxxxxxx' } = {}) => write(`src/content/digests/${date}.md`, `---
date: "${date}"
title: "${title}"
lead: "仮の記事です。"
punchline:
  text: "一年の数字"
  speaker: ボッコちゃん
tags:
  - 組織
  - AI
speakers:
  - name: ボッコちゃん
    handle: T_aoironoall
    icon: ""
spaceUrl: "${spaceUrl}"
---

:::line ボッコちゃん
ボッコちゃん
:::

:::line ボッコちゃん
今年もありがとうございました。
:::

:::narration
水曜の朝、どんな話をしましたっけ。
:::
`);
const week52 = (week) => editData((data) => {
  data.period.to = '2026-12-30';
  data.weeks = [...data.weeks.filter(({ date }) => date < '2026-12-30'), { date: '2026-12-30', ...week }];
});
const lastSession = JSON.parse(readFileSync(DATA, 'utf8')).weeks.filter(({ date }) => date < '2026-12-30').findLast(({ session }) => session).session;
/** 記事にあるのに、特設では採用していない短いセリフ。 */
const UNUSED = 'なんかきつそうですよね。';

const passes = [
  ['2027年の記事を足す', () => article('2027-01-06')],
  ['2025年の記事を足す', () => article('2025-12-24')],
  ['集計の対象になっていない12月30日の記事を足す', () => article('2026-12-30')],
  ['記事の無かった1月7日の回に、記事を足す', () => {
    const { theme, url } = JSON.parse(read(DATA)).weeks.find(({ date }) => date === '2026-01-07');
    article('2026-01-07', { title: theme, spaceUrl: url });
  }],
  ['52週目を開催として足す', () => week52({
    status: 'held', session: lastSession + 1, theme: '仮の回？', url: 'https://x.com/i/spaces/1xxxxxxxxxxxx', live: 1, replay: 2, participants: 3,
  })],
  ['52週目を未確認として足す', () => week52({ status: 'unconfirmed' })],
  ['2027年1月2日に取り直す', () => editData((data) => { data.fetchedAt = { from: '2027-01-02T08:02:35+09:00', to: '2027-01-02T08:04:37+09:00' }; })],
  ['年をまたいで取り直す', () => editData((data) => { data.fetchedAt = { from: '2026-12-31T23:58:00+09:00', to: '2027-01-01T00:03:00+09:00' }; })],
  ['ホストを外す設定にする', () => replace(SETTINGS, 'hiddenHandles: string[] = []', "hiddenHandles: string[] = ['tsuyoshi_osiire']")],
  ['トップの案内の期限が過ぎる', () => replace(SETTINGS, /noticeUntil = '[^']+'/, "noticeUntil = '2026-01-31'")],
];
const stops = [
  ['未採用の短いセリフを、数字の見出しの前に直接書く', /地の文 #numbers/, () => replace(PAGE, '<h2 id="numbers-title">', `<p>${UNUSED}</p><h2 id="numbers-title">`)],
  ['未採用の短いセリフを、属性に直接書く', /属性 title/, () => replace(PAGE, 'id="find-form"', `id="find-form" title="${UNUSED}"`)],
  ['未採用の短いセリフを、年表の行の部品に直接書く', /年表 .*文字/, () => replace('src/components/yearly/WeekRow.astro', '<span class="week-theme">', `<span>${UNUSED}</span><span class="week-theme">`)],
  ['未採用の短いセリフを、スクリプトに直接書く', /控えに無い文/, () => replace(PAGE, 'const total = status.textContent!;', `const total = status.textContent!; form.dataset.memo = '${UNUSED}';`)],
  ['特設だけが読む外部の JS に、19桁の ID を置く', /extra\.js: 長い数字/, () => {
    write('public/extra.js', 'window.u="1234567890123456789"');
    replace(PAGE, '<section class="y-section" id="numbers"', '<script is:inline src="/extra.js"></script><section class="y-section" id="numbers"');
  }],
];

try {
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'));
  for (const [name, edit] of passes) {
    reset();
    edit();
    const build = npm('run', 'build');
    assert.ok(build.ok, `${name}: ビルドが止まりました\n${build.log.slice(-1500)}`);
    const mutations = npm('run', 'verify:yearly:mutations');
    assert.ok(mutations.ok, `${name}: 改変試験が動きません\n${mutations.log.slice(-1500)}`);
    console.log(`通過: ${name}（${mutations.log.match(/改変例 \d+件/)[0]}を検出）`);
  }
  for (const [name, reason, edit] of stops) {
    reset();
    edit();
    const build = npm('run', 'build');
    assert.ok(!build.ok, `${name}: ビルドが通ってしまいました`);
    assert.match(build.log, reason, `${name}: 別の理由で止まりました\n${build.log.slice(-1500)}`);
    console.log(`停止: ${name}`);
  }
  console.log(`ビルド ${passes.length + stops.length}通りが、すべて期待どおりでした`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
