import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBlocks } from '../src/lib/blocks.ts';
import { renderText } from '../src/lib/richtext.ts';

const sample = `---
title: ignored
---

前置きの地の文。

:::narration
テーマは問いです。
:::

:::line ホスト
案内に書いた問いです。
:::

:::line
話者の無い行は地の文にする。
:::

:::aside
用語の説明です。
:::

:::hold
ここだけの話は表示しない。
:::
`;

test('parses narration, labeled lines, asides, and hold', () => {
  const blocks = parseBlocks(sample);
  assert.deepEqual(
    blocks.map((block) => block.type),
    ['narration', 'narration', 'line', 'narration', 'aside', 'hold'],
  );
  const line = blocks.find((block) => block.type === 'line');
  assert.ok(line && line.type === 'line');
  assert.equal(line.speaker, 'ホスト');
  assert.equal(line.text, '案内に書いた問いです。');
  const hold = blocks.find((block) => block.type === 'hold');
  assert.deepEqual(hold, { type: 'hold' });
  assert.equal(
    blocks.some((block) => block.type !== 'hold' && 'text' in block && block.text.includes('ここだけの話')),
    false,
  );
});

test('html comments stay off the page', () => {
  const blocks = parseBlocks(`<!-- 未確定: 岩崎さんの可能性。確定したら :::line 岩崎さん -->
:::narration
会話の中では、センターピンの話が出ました。
:::
`);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'narration');
  if (blocks[0].type === 'narration') {
    assert.equal(blocks[0].text.includes('岩崎'), false);
    assert.match(blocks[0].text, /センターピン/);
  }
});

test('renderText escapes html and keeps safe links', () => {
  const html = renderText('**太字** と <script>alert(1)</script>\n\n[音声](https://x.com/i/spaces/abc)');
  assert.match(html, /<strong>太字<\/strong>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /href="https:\/\/x\.com\/i\/spaces\/abc"/);
  assert.doesNotMatch(html, /<script>/);
});
