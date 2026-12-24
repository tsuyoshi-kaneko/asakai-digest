import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { digestSchema } from './lib/digest-schema';

const digests = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/digests',
  }),
  schema: digestSchema,
});

export const collections = { digests };
