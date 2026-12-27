/**
 * 特設ページを本物のブラウザーで開き、JavaScript が動いたあとの画面が、検査済みの HTML と同じ文のままかを試す。
 *
 *   npm run build && npm run verify:yearly:browser
 *
 * postbuild の検査は HTML とコードの文字を見る。ここでは、コードの書き方によらず、読者に見える結果のほうを見る。
 * Chrome が要る（場所は CHROME で指定できる）。手元だけで動かし、公開時には動かさない。サイトの外へは通信しない。
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const base = (process.env.BASE || '/').replace(/\/$/, '');
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = join('dist', path.startsWith(`${base}/`) ? path.slice(base.length) : path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const url = `http://127.0.0.1:${server.address().port}${base}/2026/`;

/**
 * 一覧に並ぶはずの順位。元データから数える（自分より大きい値の回の数＋1）。
 * カードに出した順位（shown まで）は省くので、同じ値が並べば、一覧の先頭は shown の次とは限らない。
 */
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const data = json('src/data/yearly-2026.json');
const comments = new Map(json('src/data/yearly-2026-comments.json').weeks.map((week) => [week.date, week.replies + week.quotes]));
const ranksOf = (valueOf, shown, lowest) => {
  const values = data.weeks.filter(({ status }) => status === 'held').map(valueOf);
  return values.map((value) => values.filter((other) => other > value).length + 1)
    .filter((rank) => rank > shown && rank <= lowest).sort((a, b) => a - b);
};
const expectedRanks = [
  ['#ranking-listens', ranksOf((week) => week.participants, 3, 10)],
  ['#ranking-live', ranksOf((week) => week.live, 1, 10)],
  ['#ranking-replay', ranksOf((week) => week.replay, 1, 10)],
  ['.is-later', ranksOf((week) => (week.live > 0 ? week.replay / week.live : 0), 1, 5)],
  ['.is-there', ranksOf((week) => (week.participants > 0 ? week.live / week.participants : 0), 1, 5)],
  ['.is-lively', ranksOf((week) => data.people.filter((person) => person.dates.includes(week.date)).length, 1, 5)],
  ['.is-comments', ranksOf((week) => comments.get(week.date), 1, 5)],
];

const profile = mkdtempSync(join(tmpdir(), 'yearly-browser-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

try {
  const endpoint = await new Promise((done, fail) => {
    let log = '';
    chrome.on('error', fail);
    chrome.on('exit', () => fail(new Error(`Chrome が終わりました\n${log.slice(-500)}`)));
    chrome.stderr.on('data', (data) => { log += data; const found = log.match(/ws:\/\/\S+/); if (found) done(found[0]); });
  });
  const socket = new WebSocket(endpoint);
  await new Promise((done) => { socket.onopen = done; });
  const waiting = new Map();
  const events = [];
  let count = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) { events.push(message); return; }
    const [done, fail] = waiting.get(message.id);
    if (message.error) fail(new Error(message.error.message)); else done(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++count, [done, fail]);
    socket.send(JSON.stringify({ id: count, method, params, sessionId }));
  });

  async function open(width, scripts) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    for (const domain of ['Page', 'Runtime']) await call(`${domain}.enable`);
    await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 700 });
    await call('Emulation.setScriptExecutionDisabled', { value: !scripts });
    await call('Page.navigate', { url });
    const limit = Date.now() + 20000;
    while (!events.some((event) => event.sessionId === sessionId && event.method === 'Page.loadEventFired')) {
      assert.ok(Date.now() < limit, 'ページが開きません');
      await new Promise((done) => { setTimeout(done, 50); });
    }
    await new Promise((done) => { setTimeout(done, 1500); });
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true });
      assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
      return result.value;
    };
    const failures = () => events.filter((event) => event.sessionId === sessionId && event.method === 'Runtime.exceptionThrown');
    const press = async (key) => {
      await call('Page.bringToFront');
      for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
      await new Promise((done) => { setTimeout(done, 300); });
    };
    /** 要素の真ん中を、マウスで押す。 */
    const click = async (selector) => {
      await call('Page.bringToFront');
      const at = await evaluate(`(() => { const box = document.querySelector('${selector}').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
      await new Promise((done) => { setTimeout(done, 300); });
    };
    /** いま選ばれている要素の、読み上げの役割と名前。 */
    const focused = async () => {
      const { result } = await call('Runtime.evaluate', { expression: 'document.activeElement' });
      const { nodes: [node] } = await call('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
      return [node.role.value, node.name.value];
    };
    return { evaluate, press, click, focused, failures, close: () => send('Target.closeTarget', { targetId }) };
  }

  /**
   * 特設と共通の部分の、文字の全部。::before なども含める。
   * noscript は JS の有無で読まれ方が違い、絞り込みの帯は JS が件数を入れる（下で別に見る）ので除く。 */
  const words = `(() => {
    const lines = [];
    for (const element of document.body.querySelectorAll('*')) {
      if (element.closest('script, style, noscript, #timeline-filter > span')) continue;
      for (const node of element.childNodes) if (node.nodeType === 3 && node.data.trim()) lines.push(node.data.trim());
      for (const part of ['::before', '::after']) {
        const content = getComputedStyle(element, part).content;
        if (!['none', 'normal', '""'].includes(content)) lines.push(content);
      }
    }
    return lines;
  })()`;
  /** 隠れていない・折りたたまれていない・大きさがあり、文字が透明でない。 */
  const visible = (selector) => `(() => {
    const all = [...document.querySelectorAll('${selector}')];
    return all.length > 0 && all.every((element) => {
      const box = element.getBoundingClientRect();
      return element.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })
        && box.width > 40 && box.height > 10 && box.left >= 0 && getComputedStyle(element).color !== 'rgba(0, 0, 0, 0)';
    });
  })()`;
  const enter = (id, value) => `(() => { const input = document.getElementById('${id}'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('input', { bubbles: true })); })()`;
  const state = `({
    status: document.querySelector('#find-status').textContent,
    label: document.querySelector('#timeline-filter > span').textContent,
    banner: document.querySelector('#timeline-filter').checkVisibility(),
    weeks: [...document.querySelectorAll('.week')].filter((week) => week.checkVisibility()).length,
  })`;

  for (const width of [320, 390, 820, 1440]) {
    const still = await open(width, false);
    const before = await still.evaluate(words);
    assert.ok(await still.evaluate(`document.querySelectorAll('.picks li a').length === 4 &&
      [...document.querySelectorAll('.picks li a')].every((link) => link.checkVisibility())`), `幅${width}: JS なしの表紙のリンク`);
    await still.close();
    const page = await open(width, true);
    assert.deepEqual(await page.evaluate(words), before, `幅${width}: JavaScript が、画面の文を変えています`);
    for (const selector of ['.cover-range', '.cover-intro', '#ai-note', '#ai-note .ai-notice-label', '#ai-note .ai-notice-text', '#quotes-note .ai-notice-text', '.saying blockquote', '.saying .voice-note', '.first-people li', '.total-value a', '.notice-copy p']) {
      assert.ok(await page.evaluate(visible(selector)), `幅${width}: ${selector} が、開いてすぐに読める状態ではありません`);
    }

    // 横にはみ出さない。一覧の範囲。話した人のアイコンは小さな丸で、画像が読めないときの頭文字が下にある。
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), `幅${width}: 横にはみ出しています`);
    const rows = (selector) => page.evaluate(`[...document.querySelectorAll('${selector} .rank-no')].map((rank) => parseInt(rank.textContent))`);
    for (const [selector, ranks] of expectedRanks) assert.deepEqual(await rows(selector), ranks, `幅${width}: ${selector} の一覧の順位`);
    assert.ok(await page.evaluate(`[...document.querySelectorAll('.first-people .y-avatar, .saying .y-avatar')].every((face) => {
      const box = face.getBoundingClientRect();
      return box.width === box.height && box.width >= 20 && box.width <= 40 && face.querySelector('.y-avatar-initial').textContent !== '';
    })`), `幅${width}: 話した人のアイコン`);
    // 人数は、大きな数字も単位もリンク。押しても、キーボードで選んで Enter でも、名簿へ移る。読み上げは行き先まで伝える。
    const arrived = '[location.hash, document.activeElement.id]';
    for (const part of ['.total-number', 'small']) {
      await page.evaluate(`history.replaceState(null, '', location.pathname); document.activeElement.blur(); document.querySelector('.is-people').scrollIntoView({ behavior: 'instant' })`);
      await page.click(`.is-people .total-value ${part}`);
      assert.deepEqual(await page.evaluate(arrived), ['#people', 'people'], `幅${width}: 人数の ${part} を押したとき`);
    }
    await page.evaluate(`history.replaceState(null, '', location.pathname); document.querySelector('.total-value a').focus()`);
    assert.deepEqual(await page.focused(), ['link', `${await page.evaluate(`document.querySelector('.total-value a').textContent`)}の一覧を見る`], `幅${width}: 人数のリンクの読み上げ`);
    await page.press('Enter');
    assert.deepEqual(await page.evaluate(arrived), ['#people', 'people'], `幅${width}: 人数のリンク`);

    // 検索の状態。絞り込みを解いたら、文も数も元に戻る。
    await page.evaluate("document.querySelector('.cover-nav a').focus()");
    await page.press('Enter');
    assert.deepEqual(await page.evaluate(arrived), ['#find', 'find'], `幅${width}: 表紙から検索へ`);
    assert.ok(await page.evaluate(visible('#find-all')), `幅${width}: 一覧への入口`);
    const start = await page.evaluate(state);
    assert.deepEqual([start.label, start.banner], [start.status, false]);
    await page.evaluate(enter('find-word', 'デザイナー'));
    const found = await page.evaluate(state);
    assert.ok(found.weeks > 0 && found.weeks < start.weeks);
    assert.deepEqual([found.status, found.label, found.banner], [`該当する開催回　${found.weeks}回`, found.status, true]);
    // 同じ #timeline 宛てでも、2回目の検索で結果の先頭まで移動する。
    for (const word of ['デザイナー', 'AI']) {
      await page.evaluate(enter('find-word', word));
      await page.evaluate("document.querySelector('#find-word').focus()");
      await page.press('Enter');
      assert.deepEqual(await page.evaluate(arrived), ['#timeline', 'timeline'], `幅${width}: 「${word}」の検索結果へ`);
      assert.ok(await page.evaluate(`document.querySelector('#timeline-filter').getBoundingClientRect().top < innerHeight / 2`), `幅${width}: 「${word}」の結果の先頭`);
      assert.ok(await page.evaluate(`!document.querySelector('#find-all').checkVisibility() && !document.querySelector('.band').checkVisibility()`), `幅${width}: 絞り込み中の一覧`);
    }
    await page.evaluate(enter('find-word', '存在しないことば'));
    assert.deepEqual(await page.evaluate(state), { status: '該当する回がありません', label: '該当する回がありません', banner: true, weeks: 0 });
    await page.evaluate(`document.querySelector('#timeline-filter [data-clear]').click()`);
    assert.deepEqual(await page.evaluate(state), start);
    assert.deepEqual(page.failures(), [], 'スクリプトが失敗しています');
    await page.close();
    console.log(`確認: 幅${width}　JavaScript のあとも文 ${before.length}か所が同じ、表紙の紹介文とAI注記は開いてすぐ読める、検索の表示も正しい`);
  }
  socket.close();
} finally {
  chrome.removeAllListeners('exit');
  const closed = new Promise((done) => { chrome.once('exit', done); chrome.once('error', done); });
  if (chrome.exitCode === null && chrome.pid) { chrome.kill(); await closed; }
  // Chrome を閉じたあとも、補助プロセスが標準エラーのパイプを持ち続けることがある。
  chrome.stderr.destroy();
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
