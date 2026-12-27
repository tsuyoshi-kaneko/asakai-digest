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

function line(text: string, x: number, baseline: number, size: number, width: number, tracking = 0, centered = false) {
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
  const advance = pen - tracking * units;
  const scale = Math.min(size / units, width / advance);
  if (centered) x -= advance * scale / 2;
  return `<g transform="translate(${x} ${baseline}) scale(${scale} ${-scale})">${paths.join('')}</g>`;
}

/** 2列5段の目次。左から右へ開催順で、各行の頭に小さな朝日を添える。 */
function contents(topics: string[]) {
  const colors = ['#ff8849', '#ffa62b', '#fa795a', '#fc9942', '#ff8349'];
  if (topics.length !== colors.length * 2) throw new Error('共有画像には10題が必要です');
  return topics.map((topic, index) => {
    const row = Math.floor(index / 2);
    const x = 66 + (index % 2) * 555;
    const y = 303 + row * 69;
    return `<g transform="translate(${x} ${y})">
      ${row ? '<rect y="-53.5" width="510" height="2" rx="1" fill="#d8d3c7"/>' : ''}
      <g transform="translate(0 -12)">
        <path d="M0 0a15 15 0 0 1 30 0Z" fill="${colors[row]}"/>
        <path d="M3 6h24m-17 6h10" stroke="${colors[row]}" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      ${line(topic, 50, 0, 48, 449, -.01)}
    </g>`;
  }).join('');
}

/** 年間の振り返りを見出しにし、海と朝日は目次の上に収める。 */
export async function renderYearlyCard({ title, dateline, footer, topics }: YearlyCard): Promise<Response> {
  const svg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg" fill="#1c304d">
    <defs><linearGradient id="morning" x2="0" y2="1">
      <stop stop-color="#cbe8fc"/><stop offset="1" stop-color="#fff2d3"/>
    </linearGradient></defs>
    <rect width="1200" height="630" fill="url(#morning)"/>
    ${line(footer, 62, 98, 51, 612)}
    ${line(title, 57, 191, 76, 614, -.026)}
    <rect x="696" y="126" width="196" height="72" rx="36"/>
    <g fill="#fffdf6">${line(dateline, 794, 179, 44, 160, 0, true)}</g>
    <g transform="translate(910 39) scale(.386)">${dawn}</g>
    <rect y="230" width="1200" height="450" rx="42" fill="#fffdf7"/>
    ${contents(topics)}
  </svg>`;
  const png = await sharp(Buffer.from(svg)).removeAlpha().png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
