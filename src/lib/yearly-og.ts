import { readFileSync } from 'node:fs';
import { create } from 'fontkitten';
import sharp from 'sharp';

interface YearlyCard {
  title: string;
  dateline: string;
  footer: string;
  topics: string[];
}

// ビルド側に日本語書体がない場合も、見出しと同じ丸ゴシックの字形を使う。
const face = create(readFileSync('src/assets/fonts/MPLUSRounded1c-ExtraBold-2026.ttf'));
const dawn = ['sun', 'sea'].map((layer) => readFileSync(`src/assets/hero/yearly-${layer}.svg`, 'utf8')).join('');

function line(text: string, x: number, baseline: number, size: number, width: number, tracking = 0) {
  if (face.isCollection) throw new Error('OGP には単体の書体が必要です');
  const units = face.unitsPerEm;
  const glyphs = face.glyphsForString(text.normalize('NFC'));
  let pen = 0;
  const paths = glyphs.map((glyph) => {
    if (!glyph.id) throw new Error(`共有画像の書体に字形がありません: ${text}`);
    const path = `<path transform="translate(${pen} 0)" d="${glyph.path.toSVG()}"/>`;
    pen += glyph.advanceWidth + tracking * units;
    return path;
  });
  const scale = Math.min(size / units, width / (pen - tracking * units));
  return `<g transform="translate(${x} ${baseline}) scale(${scale} ${-scale})">${paths.join('')}</g>`;
}

/** 日の出と、表紙から読める四つのテーマ。 */
export async function renderYearlyCard({ title, dateline, footer, topics }: YearlyCard): Promise<Response> {
  const [question, hiring, intuition, language] = topics;
  // 主題は「UIデザイン」と後半の問いの間で改行。
  const split = 6;
  const svg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg" fill="#1c304d">
    <defs><linearGradient id="morning" x2="0" y2="1">
      <stop stop-color="#cbe8fc"/><stop offset="1" stop-color="#fff3d9"/>
    </linearGradient></defs>
    <rect width="1200" height="630" fill="url(#morning)"/>
    <g transform="translate(638 119) scale(.775)">${dawn}</g>
    ${line(footer, 66, 104, 44, 552)}
    ${line(title, 622, 105, 57, 242)}
    <rect x="934" y="51" width="198" height="70" rx="35"/>
    <g fill="#fffbf2">${line(dateline, 968, 101, 42, 132)}</g>
    ${line(question.slice(0, split), 63, 275, 112, 575, -.035)}
    ${line(question.slice(split), 62, 410, 109, 584, -.015)}
    <path d="M0 512Q0 472 40 472H1160Q1200 472 1200 512V630H0Z" fill="#fffdf6"/>
    ${line(hiring, 65, 566, 43, 416, -.015)}
    ${line(intuition, 536, 566, 43, 240, -.03)}
    ${line(language, 836, 566, 43, 306, -.03)}
    <path d="M509 518v61m293-61v61" stroke="#d5c8b7" stroke-width="3"/>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).removeAlpha().png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
