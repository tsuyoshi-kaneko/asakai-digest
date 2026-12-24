/**
 * 記事のフロントマターの形と、表記のならし方（ハンドル先頭の @、前後の空白、空のアイコン、日付の書き方）。
 * 本体（src/content.config.ts）と、ビルドのあとの検査（scripts/articles.mjs）が同じものを使う。
 * 別々に読むと、正しい記事なのに検査だけが違う値を見て、サイト全体の公開が止まるため。
 */
import { z } from 'astro/zod';
import { RULES, TAG_NAMES } from '../data/tags.ts';

const httpsUrl = z.string().regex(/^https:\/\/\S+$/, 'https のURLを書いてください');

const optionalHttps = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined),
  httpsUrl.optional(),
);

const optionalHandle = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim().replace(/^@/, '');
    return trimmed === '' ? undefined : trimmed;
  },
  z
    .string()
    .regex(/^[A-Za-z0-9_]{1,15}$/, 'Xのハンドルは @ なし、15文字以内')
    .optional(),
);

export const digestSchema = z.object({
  date: z.preprocess((value) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const year = value.getUTCFullYear();
      const month = String(value.getUTCMonth() + 1).padStart(2, '0');
      const day = String(value.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    return value;
  }, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date は 2026-11-18 の形')),
  title: z.string().min(1),
  // 第◯回。開催した回だけを数えた、検証済みの回数だけを書く。不明なら書かない。
  session: z.number().int().positive().optional(),
  lead: z.string().min(1),
  punchline: z
    .object({
      text: z.string().min(1),
      speaker: z.string().min(1),
    })
    .optional(),
  // 定義は src/data/tags.ts だけ。定義外のタグ、重複、個数の超過はビルドで止める。
  tags: z
    .array(
      z.string().refine((tag) => TAG_NAMES.includes(tag), {
        message: `定義に無いタグです。src/data/tags.ts のタグを使うか、ルールに沿って定義を足してください（${TAG_NAMES.join(' / ')}）`,
      }),
    )
    .min(RULES.minPerArticle, `タグは${RULES.minPerArticle}個以上`)
    .max(RULES.maxPerArticle, `タグは${RULES.maxPerArticle}個まで`)
    .refine((tags) => new Set(tags).size === tags.length, 'タグが重複しています'),
  speakers: z
    .array(
      z.object({
        name: z.string().min(1),
        handle: optionalHandle,
        role: z.string().min(1).optional(),
        icon: optionalHttps,
      }),
    )
    .optional(),
  spaceUrl: httpsUrl,
});

/** 記事の ID（URL になる）。src/content/digests から見たファイルの場所から、拡張子を除いたもの。 */
export const digestId = (file: string) => file.replaceAll('\\', '/').replace(/\.md$/, '');

/** 記事の並び。新しい日付から、同じ日なら ID の大きい順。 */
export const newestFirst = (a: { id: string; date: string }, b: { id: string; date: string }) =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
