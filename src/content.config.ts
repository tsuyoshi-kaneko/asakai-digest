import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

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

const digests = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/digests',
  }),
  schema: z.object({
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
    lead: z.string().min(1),
    punchline: z
      .object({
        text: z.string().min(1),
        speaker: z.string().min(1),
      })
      .optional(),
    tags: z.array(z.string().min(1)),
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
  }),
});

export const collections = { digests };
