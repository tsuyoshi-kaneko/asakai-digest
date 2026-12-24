import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { digestId, digestSchema } from './lib/digest-schema';

const digests = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/digests',
    generateId: ({ entry }) => digestId(entry),
  }),
  schema: digestSchema,
});

export const collections = { digests };
