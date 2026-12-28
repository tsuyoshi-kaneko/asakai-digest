/**
 * 記事・データ・設定・テンプレートを変えて本当にビルドし、postbuild の検査が正しく通る・止まるかを試す。
 *
 *   npm run verify:yearly:builds
 *
 * 一時フォルダーの写しの中だけで行い、手元のファイルと dist/ には触らない。
 * 仮の記事や仮の数字を使うので、公開時には動かさない。10分ほどかかる。
 * 週を足す・テーマを変える試験は、いまのデータではなく12月24日版の控えから作る。52週目を取り込んだあとも、同じ試験が動くように。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseFrontmatter } from 'astro/markdown';
import { DOMParser } from 'linkedom';
import { stringify } from 'yaml';
import { parseBlocks } from '../src/lib/blocks.ts';
import { quotedArticle, resolveQuotes } from '../src/lib/yearly.ts';
import { readArticles } from './articles.mjs';
import { unusedSpokenLine } from './yearly-spoken.mjs';

const work = mkdtempSync(join(tmpdir(), 'yearly-builds-'));
const root = join(work, 'repo');
mkdirSync(root);
const SKIP = new Set(['node_modules', 'dist', '.git', '.astro']);
const reset = () => {
  for (const name of readdirSync(root)) if (name !== 'node_modules') rmSync(join(root, name), { recursive: true });
  for (const name of readdirSync('.')) if (!SKIP.has(name)) cpSync(name, join(root, name), { recursive: true });
};
const npm = (...args) => {
  // 出力はファイルで受ける（パイプを作れない環境でも動き、長さの上限もない）。
  const logFile = join(work, 'npm.log');
  const out = openSync(logFile, 'w');
  let result;
  try { result = spawnSync('npm', args, { cwd: root, stdio: ['ignore', out, out] }); } finally { closeSync(out); }
  const log = readFileSync(logFile, 'utf8');
  // 起動の失敗と、途中で止められたときは、試験の結果（通る・止まる）として数えない。status が 0 でも error が付くことがある。
  const { error, signal, status } = result;
  if (error || signal || status === null) {
    throw new Error(`npm ${args.join(' ')} を実行できませんでした（${error ? `${error.code ?? ''} ${error.message}` : `シグナル ${signal}`}）\n${log.slice(-1500)}`, { cause: error });
  }
  return { ok: status === 0, log };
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
const COMMENTS = 'src/data/yearly-2026-comments.json';
const SETTINGS = 'src/data/yearly-2026-settings.ts';
const FIXTURE = JSON.parse(readFileSync('tests/fixtures/yearly-2026-1224.json', 'utf8'));
/**
 * 12月24日版の控えを書き換えて、公開に使うデータとして置く。
 * コメントの数も、控えにある回だけに戻す。公開用のデータに52週目が入ったあとも、試験で足す行と重ならないように。
 */
const editData = (edit) => {
  editComments((weeks) => weeks.filter(({ date }) => FIXTURE.weeks.some((week) => week.date === date)));
  const data = structuredClone(FIXTURE);
  edit(data);
  write(DATA, `${JSON.stringify(data, null, 2)}\n`);
};
const editComments = (edit) => {
  const comments = JSON.parse(read(COMMENTS));
  write(COMMENTS, `${JSON.stringify({ ...comments, weeks: edit(comments.weeks) }, null, 2)}\n`);
};
/** 仮の記事に足す話者。 */
const speaker = (name, handle, icon = '') => `  - name: ${name}\n    handle: "${handle}"\n    icon: "${icon}"\n`;
/** 特設の地の文・名前と同じことばばかりを話す、仮の記事。 */
const article = (date, { title = '仮の回', spaceUrl = 'https://x.com/i/spaces/1xxxxxxxxxxxx', speakers = '' } = {}) => write(`src/content/digests/${date}.md`, `---
date: "${date}"
title: "${title}"
lead: "仮の記事です。"
punchline:
  text: "このページの読み方"
  speaker: ボッコちゃん
tags:
  - 組織
  - AI
speakers:
  - name: ボッコちゃん
    handle: T_aoironoall
    icon: ""
${speakers}spaceUrl: "${spaceUrl}"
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
/** 52週目を足す。開催なら、登壇した人の出た日・回数・役割も足す。 */
const week52 = (week, handles = []) => editData((data) => {
  data.period.to = '2026-12-30';
  data.weeks.push({ date: '2026-12-30', ...week });
  for (const handle of handles) {
    const person = data.people.find((item) => item.handle === handle);
    person.dates.push('2026-12-30');
    person.count += 1;
    person.roles[0].count += 1;
  }
});
const held52 = (theme, counted = true) => {
  week52({
    status: 'held', session: 333, theme, url: 'https://x.com/i/spaces/1xxxxxxxxxxxx', live: 1, replay: 2, participants: 3, seconds: 1800,
  }, ['tsuyoshi_osiire', 'iwsk_designer']);
  if (counted) editComments((weeks) => [...weeks, { date: '2026-12-30', replies: 1, quotes: 0 }]);
};
/** 12月24日の時点で記事の無かった、開催した回。 */
// 12月24日の時点では 2月18日 だったが、その後その回にも記事ができた。いま記事の無い、開催した回を選ぶ。
const withoutArticle = FIXTURE.weeks.find(({ date, status }) => status === 'held' && !existsSync(`src/content/digests/${date}.md`));
const NEW_ICON = 'https://pbs.twimg.com/profile_images/2099999999999999999/new_200x200.jpg';
const hide = (...handles) => replace(SETTINGS, /hiddenHandles: string\[\] = \[[^\]]*\]/, `hiddenHandles: string[] = ${JSON.stringify(handles)}`);
const articles = readArticles();
const sayings = JSON.parse(readFileSync('src/data/yearly-2026-quotes.json', 'utf8'));
const adopted = JSON.parse(readFileSync('src/data/yearly-2026-voices.json', 'utf8'));
const voices = resolveQuotes(adopted.voices, articles);
const excerpts = [...voices, ...resolveQuotes(adopted.greetings, articles)];
const voice = voices.find(({ lines }) => lines.some(({ handle }) => /[a-z]/i.test(handle ?? '')));
assert.ok(voice, 'ハンドルのある話者の一言が必要です');
const voiceArticle = quotedArticle(voice.spec, articles);
const voiceFile = voiceArticle.file;
const voiceLine = voice.lines.find(({ handle }) => /[a-z]/i.test(handle ?? ''));
const newSlug = `verify-voice-${voiceArticle.date}`;
const yearPage = () => new DOMParser().parseFromString(read('dist/2026/index.html'), 'text/html');
const editFrontmatter = (edit) => {
  const { frontmatter, content } = parseFrontmatter(read(voiceFile));
  edit(frontmatter);
  write(voiceFile, `---\n${stringify(frontmatter)}---\n${content}`);
};
const setHandle = (handle) => editFrontmatter(({ speakers }) => {
  speakers.find(({ name }) => name === voiceLine.speaker).handle = `@${handle}`;
});

// 採用時から番号がずれた記事でも、いま名言と対応するブロックと、その直前を使う。
const targets = sayings.map((spec) => {
  const article = quotedArticle(spec, articles);
  const blocks = parseBlocks(article.body);
  const matches = (block) => block?.type === 'line' && block.speaker === spec.speaker && block.text.includes(spec.text);
  const at = matches(blocks[spec.block]) ? spec.block : blocks.findIndex(matches);
  assert.ok(at >= 0, `名言 ${spec.article} #${spec.block} のセリフがありません`);
  const cited = spec.context?.match(/「([^「」]+)」/)?.[1];
  const before = blocks[at - 1];
  const used = excerpts.filter(({ id }) => id === article.id).flatMap(({ lines }) => lines);
  return { spec, article, blocks, before, at, cited, used, matches };
});
const saying = targets.find(({ used, matches }) => !used.some(matches));
// 一言・あいさつを同時に壊すと、そちらのエラーで先に止まってしまう。
const context = targets.find(({ cited, before, used }) => cited && !used.some((line) => line.text === before.text));
assert.ok(saying && context, '一言・あいさつとは別に、改変できる名言と補足の引用が必要です');
const reasonFor = ({ spec }, reason) => new RegExp(`名言 ${spec.article.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} #${spec.block}: ${reason}`);
// 一時コピーの本文だけを、同じブロック順で書き戻す。
const changeBlocks = ({ article, blocks }, edit) => {
  const { rawFrontmatter } = parseFrontmatter(read(article.file));
  const body = blocks.map((block, i) => {
    const name = block.type === 'line' ? `line ${block.speaker}` : block.type;
    return `:::${name}\n${edit(block, i) ?? ''}\n:::`;
  });
  write(article.file, `---${rawFrontmatter}---\n\n${body.join('\n\n')}\n`);
};
const host = JSON.parse(readFileSync(DATA, 'utf8')).people.find(({ roles }) => roles.some(({ role }) => role === 'ホスト'));
const BASE = 'src/layouts/Base.astro';
const WORDS = '<ul class="words">';
/** 採用していない短いセリフ。 */
const UNUSED = unusedSpokenLine(articles, JSON.stringify([sayings, adopted.voices, adopted.greetings]));

/** [名前, 変更, ビルドのあとに確かめること] */
const passes = [
  ['一言を採用した記事の先頭に、空行を足す', () => write(voiceFile, `\n${read(voiceFile)}`)],
  ['一言を採用した記事の改行を、CRLF にする', () => write(voiceFile, read(voiceFile).replace(/\r?\n/g, '\r\n'))],
  ['一言を採用した記事の、引用より前に補足を足す', () => replace(voiceFile, /\r?\n---\r?\n/, '\n---\n\n:::aside\nあとから足した補足です。\n:::\n')],
  ['一言を採用した記事のハンドルを、大文字まじりの @ 付きに直す', () => setHandle(voiceLine.handle.toLowerCase().replace(/[a-z]/, (c) => c.toUpperCase()))],
  ['一言を採用した記事に slug を付けて、URL を変える', () => editFrontmatter((front) => { front.slug = newSlug; }), () => {
    assert.ok(existsSync(join(root, 'dist/digests', newSlug, 'index.html')));
    assert.ok(!existsSync(join(root, 'dist/digests', voiceArticle.id, 'index.html')));
    const page = yearPage();
    assert.ok(page.querySelector(`.voice[data-quote="${voice.spec.article}"] a[href$="/digests/${newSlug}/"]`));
    assert.ok(!page.querySelector(`a[href$="/digests/${voiceArticle.id}/"]`));
    assert.equal(page.toString().split(newSlug).length, page.toString().split(`/digests/${newSlug}/`).length);
  }],
  ['共通のフッターの文を直し、コメントと共有のリンクを足す', () => replace(BASE, '</footer>', '<p>お問い合わせは、Xのダイレクトメッセージへ。</p><!-- memo --><a href={`https://x.com/intent/post?url=${encodeURIComponent(canonical.href)}`}>共有</a></footer>'), (log) => {
    assert.match(log, /確認: 共通の部分に、控えに無い文があります「お問い合わせは/);
  }],
  ['全ページ共通の JS に、1日を表す数字と、文を出す処理がある', () => {
    write('public/common.js', "const DAY=86400000;window.toast='リンクをコピーしました'");
    replace(BASE, '</body>', '<script is:inline src="/common.js"></script></body>');
  }],
  ['全ページ共通の JS が、記事の検索索引を読み、特設と同じ部品も使う', () => {
    write('public/search-index.json', JSON.stringify(readdirSync(join(root, 'src/content/digests')).map((name) => read(`src/content/digests/${name}`))));
    write('src/lib/site-search.ts', "import { normalizeQuery } from './yearly-search.ts';\nObject.assign(window, { find: (text: string) => fetch('/search-index.json').then(() => normalizeQuery(text)) });\n");
    replace(BASE, '</body>', "<script>import '../lib/site-search.ts';</script></body>");
  }],
  ['52週目のテーマに、記号と引用符がある', () => held52('A&B <i>"x"</i> \'y\' :::line **z** とは？')],
  ['52週目のテーマに、集計の元データにある語がある', () => held52('periscope.tv のデザインを覚えている？ user_id: とは')],
  ['52週目のテーマに、端末によって化ける字がある', () => held52('\u{F8FF} のデザインとは？')],
  ['外す設定の方の名前が、52週目のテーマにある', () => { held52('ボッコちゃんに聞く、今年のデザイン'); hide('T_aoironoall'); }],
  ['登壇者の全員を外す設定にする', () => hide(...FIXTURE.people.map((person) => person.handle))],
  ['2027年の記事を足す', () => article('2027-01-06')],
  ['2025年の記事を足す', () => article('2025-12-24')],
  ['2027年の記事に、@ と空白の付いたハンドルと、新しい写真がある', () => article('2027-01-06', { speakers: speaker('岩﨑勝利', ' @iwsk_designer ', NEW_ICON) })],
  ['一言を採用した記事のハンドルを、@ 付きに直す', () => setHandle(voiceLine.handle)],
  ['一言を採用した記事に、採用していない文を足す', () => {
    write(voiceFile, `${read(voiceFile).trimEnd()}\n\n:::line ${voiceLine.speaker}\nあとから足した、採用していない文です。\n:::\n`);
  }],
  ['集計の対象になっていない12月30日の記事を足す', () => { editData(() => {}); article('2026-12-30'); }],
  [`記事の無かった${withoutArticle.date}の回に、記事を足す`, () => article(withoutArticle.date, {
    title: withoutArticle.theme, spaceUrl: withoutArticle.url,
    speakers: speaker('岩﨑勝利', 'iwsk_designer') + speaker('∀イーハトーバー', 'AKH38'),
  })],
  ['52週目を開催として足す', () => held52('仮の回？')],
  ['52週目のテーマに、7桁の数字がある', () => held52('1000000人に届くデザインとは？')],
  ['52週目を未確認として足す', () => week52({ status: 'unconfirmed' })],
  ['2027年1月2日に取り直す', () => editData((data) => { data.fetchedAt = { from: '2027-01-02T08:02:35+09:00', to: '2027-01-02T08:04:37+09:00' }; })],
  ['年をまたいで取り直す', () => editData((data) => { data.fetchedAt = { from: '2026-12-31T23:58:00+09:00', to: '2027-01-01T00:03:00+09:00' }; })],
  ['ホストを外す設定にする', () => hide(host.handle), () => {
    // 補足でホストのことばを引いた名言も、いっしょに外れる。
    const expected = targets.filter(({ spec, cited, before, article }) => {
      const handleOf = (name) => article.speakers.find((person) => person.name === name)?.handle?.toLowerCase();
      return handleOf(spec.speaker) !== host.handle.toLowerCase() && !(cited && handleOf(before.speaker) === host.handle.toLowerCase());
    });
    assert.deepEqual([...yearPage().querySelectorAll('.saying blockquote p')].map((p) => p.textContent), expected.map(({ spec }) => spec.text));
    assert.match(read('dist/2026/index.html'), /<p class="cover-intro"[^>]*>毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。<\/p>/);
  }],
  ['外す設定で、一言もあいさつも0件になる', () => hide(...new Set(excerpts.map(({ lines }) => lines.find(({ handle }) => handle).handle))), () => {
    assert.equal(yearPage().querySelectorAll('.voice, .greeting').length, 0);
  }],
  ['トップの案内の期限が過ぎる', () => replace(SETTINGS, /noticeUntil = '[^']+'/, "noticeUntil = '2026-01-31'")],
];
const stops = [
  ['52週目を開催として足し、コメントの数を足し忘れる', /2026-12-30: コメントの数がありません/, () => held52('仮の回？', false)],
  ['名言を採用したセリフを、記事のほうで直す', reasonFor(saying, '記事のセリフと一致しません'), () => {
    // 同じ話者のほかのブロックにも元のことばを残さない。
    changeBlocks(saying, (block) => saying.matches(block) ? block.text.replaceAll(saying.spec.text, '※') : block.text);
  }],
  ['名言集の補足で引いたことばを、記事のほうで直す', reasonFor(context, '補足の'), () => {
    changeBlocks(context, (block, i) => i === context.at - 1 ? block.text.replaceAll(context.cited, '※') : block.text);
  }],
  ['名言集の注記を hidden にする', /属性 hidden/, () => replace(PAGE, 'id="quotes-note"', 'id="quotes-note" hidden')],
  ['未採用の短いセリフを、共通のフッターに直接書く', /共通の部分: 記事のセリフ/, () => replace(BASE, '</footer>', `<p>${UNUSED}</p></footer>`)],
  ['未採用の短いセリフを、共通の JS からことばの見出しに足す', /共通の部分: 記事のセリフ/, () => {
    write('public/common.js', `document.querySelector('#words-title')?.append('${UNUSED}')`);
    replace(BASE, '</body>', '<script is:inline src="/common.js"></script></body>');
  }],
  ['特設の JS から、英数字だけの文を見出しに足す', /控えに無い文字です.*「Off the record」/, () => replace(PAGE, 'const total = status.textContent!;', "const total = status.textContent!; document.querySelector('#words-title')!.append('Off the record');")],
  ['特設の JS が読む拡張子のないファイルに、19桁の ID を置く', /speaker-notes: 長い数字/, () => {
    write('public/speaker-notes', '1234567890123456789');
    replace(PAGE, 'const total = status.textContent!;', "const total = status.textContent!; fetch('/speaker-notes');");
  }],
  ['AI注記の全文を、閉じた折りたたみに入れる', /要素 details/, () => {
    replace(PAGE, '<span class="ai-notice-label">AI要約</span>', '<details><summary>AI要約</summary>');
    replace(PAGE, '{aiNotice}</span>\n', '{aiNotice}</span></details>\n');
  }],
  ['共有画像の旧URLに未採用の文を足す', /共通の部分: 記事のセリフ/, () => replace('src/pages/2026/og.png.ts', 'export const GET', `const memo = '${UNUSED}';\nexport const GET`)],
  ['共有画像のPNGの末尾に余分なデータがある', /共有画像: 採用原稿/, () => {
    const file = 'public/2026/og-replay.png';
    write(file, Buffer.concat([readFileSync(join(root, file)), Buffer.from('extra')]));
  }],
  ['リプレイの上位3回が変わる', /共有画像とリプレイ上位3回/, () => editData((data) => {
    data.weeks.find((week) => week.date === '2026-05-27').replay = 200;
  })],
  ['未採用の短いセリフを、</Base> の直後に書く', /文書の外: P/, () => replace(PAGE, /\n<\/Base>\n/, `\n</Base>\n<p>${UNUSED}</p>\n`)],
  ['未採用の短いセリフを、ことばの見出しの前に直接書く', /地の文 #words/, () => replace(PAGE, '<h2 id="words-title">', `<p>${UNUSED}</p><h2 id="words-title">`)],
  ['未採用の短いセリフを、属性に直接書く', /属性 title/, () => replace(PAGE, 'id="find-form"', `id="find-form" title="${UNUSED}"`)],
  ['未採用の短いセリフを、年表の行の部品に直接書く', /年表 .*文字/, () => replace('src/components/yearly/WeekRow.astro', '<span class="week-theme">', `<span>${UNUSED}</span><span class="week-theme">`)],
  ['未採用の短いセリフを、スクリプトに直接書く', /控えに無い文/, () => replace(PAGE, 'const total = status.textContent!;', `const total = status.textContent!; form.dataset.memo = '${UNUSED}';`)],
  ['ことばの区画に、英数字だけの表示のボタンを置く', /属性 value/, () => replace(PAGE, WORDS, `<button value="Off the record"></button>${WORDS}`)],
  ['ことばの区画に、記事の iframe を置く', /要素 IFRAME/, () => replace(PAGE, WORDS, `<iframe src="/digests/2026-03-11/"></iframe>${WORDS}`)],
  ['検索の候補をすべて消す', /属性 value/, () => replace(PAGE, /<datalist id="find-people">.*?<\/datalist>/, '<datalist id="find-people"></datalist>')],
  ['AI注記を hidden にする', /属性 hidden/, () => replace(PAGE, 'id="ai-note"', 'id="ai-note" hidden')],
  ['AI注記をスタイルで隠す', /隠すスタイル/, () => write('src/styles/yearly.css', `${read('src/styles/yearly.css')}\n#ai-note { display: none; }\n`)],
  ['全ページ共通の JS に、19桁の ID を置く', /common\.js: 長い数字/, () => {
    write('public/common.js', 'window.u="1234567890123456789"');
    replace('src/layouts/Base.astro', '</body>', '<script is:inline src="/common.js"></script></body>');
  }],
  ['ファイル名に空白のある JS に、19桁の ID を置く', /cover notes\.js: 長い数字/, () => {
    write('public/cover notes.js', 'window.u="1234567890123456789"');
    replace(PAGE, WORDS, `<script is:inline src="/cover%20notes.js"></script>${WORDS}`);
  }],
  ['特設だけが読む外部の JS に、19桁の ID を置く', /extra\.js: 長い数字/, () => {
    write('public/extra.js', 'window.u="1234567890123456789"');
    replace(PAGE, '<section class="y-section" id="words"', '<script is:inline src="/extra.js"></script><section class="y-section" id="words"');
  }],
];

try {
  // 部品だけを借りる。Astro の置き場（node_modules/.astro）は写しの中に作らせ、仮の記事が手元のビルドに混ざらないようにする。
  mkdirSync(join(root, 'node_modules'));
  for (const name of readdirSync('node_modules')) if (!name.startsWith('.')) symlinkSync(resolve('node_modules', name), join(root, 'node_modules', name));
  symlinkSync(resolve('node_modules/.bin'), join(root, 'node_modules/.bin'));
  for (const [name, edit, check] of passes) {
    reset();
    edit();
    const build = npm('run', 'build');
    assert.ok(build.ok, `${name}: ビルドが止まりました\n${build.log.slice(-1500)}`);
    check?.(build.log);
    const mutations = npm('run', 'verify:yearly:mutations');
    assert.ok(mutations.ok, `${name}: 改変試験が動きません\n${mutations.log.slice(-1500)}`);
    console.log(`通過: ${name}（${mutations.log.match(/改変例 \d+件/)?.[0] ?? '改変例の件数は不明'}を検出）`);
  }
  for (const [name, reason, edit] of stops) {
    reset();
    edit();
    const build = npm('run', 'build');
    assert.ok(!build.ok, `${name}: ビルドが通ってしまいました`);
    assert.match(build.log, reason, `${name}: 別の理由で止まりました\n${build.log.slice(-1500)}`);
    console.log(`停止: ${name}（${build.log.match(reason)[0]}）`);
  }
  console.log(`ビルド ${passes.length + stops.length}通りが、すべて期待どおりでした`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
