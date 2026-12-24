import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { create } from 'fontkitten';
import sharp from 'sharp';
import { siteName } from './meta.ts';
import { sessionLabel } from './session.ts';

const fontfile = resolve('src/assets/fonts/NotoSerifJP-Regular.otf');
function loadFont() {
  const face = create(readFileSync(fontfile));
  if (face.isCollection) throw new Error('OGP には日本語書体を単体で指定してください');
  return face;
}
const font = loadFont();

const width = 1200;
const height = 630;
const inset = 84;
const textWidth = width - 2 * inset;

function textLayer(text: string, size: number, color: string) {
  const normalized = text.normalize('NFC');
  for (const char of normalized) {
    if (!font.hasGlyphForCodePoint(char.codePointAt(0)!)) {
      throw new Error(`OGP 書体に「${char}」の字形がありません: ${text}`);
    }
  }
  const escaped = normalized.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return sharp({ text: {
    text: `<span lang="ja" fallback="false" foreground="${color}">${escaped}</span>`,
    font: `${font.familyName} ${size}px`, fontfile, rgba: true, width: textWidth, wrap: 'word-char',
  } });
}

async function headline(text: string) {
  // 短い見出しは一行。長いものは和文の折り返しを使い、全文が収まるまで縮める。
  const advance = font.glyphsForString(text).reduce((sum, glyph) => sum + glyph.advanceWidth, 0);
  const singleLineSize = Math.floor(textWidth * font.unitsPerEm / advance);
  let size = singleLineSize >= 52 ? Math.min(84, singleLineSize) : 64;
  while (size > 0) {
    const layer = textLayer(text, size, '#1d1c1a');
    const bounds = await layer.metadata();
    if (bounds.height <= 250 && bounds.width <= textWidth) {
      return { input: await layer.png().toBuffer(), left: inset, top: Math.round(312 - bounds.height / 2) };
    }
    size = Math.min(size - 1, Math.floor(size * 0.9));
  }
  throw new Error(`OGP に見出しを収められません: ${text}`);
}

interface CardArticle {
  title: string;
  date: string;
  session?: number;
}

/** 記事でも共通でもないページのカード。3か所の文字をそのまま渡す。 */
interface CardText {
  title: string;
  dateline: string;
  footer: string;
}

function cardText(card?: CardArticle | CardText): CardText {
  if (!card) return { title: siteName, dateline: 'WEEKLY DIGEST', footer: '毎週水曜 9:00、Xスペースのダイジェスト' };
  if ('dateline' in card) return card;
  const dateline = [card.date, sessionLabel(card.session)].filter(Boolean).join('　');
  return { title: card.title, dateline, footer: siteName };
}

export async function renderCard(card?: CardArticle | CardText): Promise<Response> {
  const { title, dateline, footer } = cardText(card);
  const label = await textLayer(dateline, 30, '#55524d').png().toBuffer();
  const foot = await textLayer(footer, 34, '#55524d').png().toBuffer();
  const png = await sharp({ create: { width, height, channels: 3, background: '#fafbfb' } })
    .composite([
      { input: { create: { width: 54, height: 5, channels: 3, background: '#8d3b32' } }, left: inset, top: 115 },
      { input: label, left: inset + 78, top: 100 },
      await headline(title.replace(/\s+/gu, ' ').trim()),
      { input: foot, left: inset, top: 489 },
    ]).removeAlpha().png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
