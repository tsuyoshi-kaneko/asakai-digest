import { getCollection, type CollectionEntry } from 'astro:content';
import { CATEGORIES, tagDefinition, tagOrder, type TagCategory } from '../data/tags';

export type Digest = CollectionEntry<'digests'>;

export async function getDigests(): Promise<Digest[]> {
  const all = await getCollection('digests');
  return all.sort((a, b) => b.data.date.localeCompare(a.data.date) || b.id.localeCompare(a.id));
}

export function yearsOf(entries: Digest[]): string[] {
  return [...new Set(entries.map((entry) => entry.data.date.slice(0, 4)))].sort((a, b) =>
    b.localeCompare(a),
  );
}

export function tagsOf(entries: Digest[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const tag of entry.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => tagOrder(a.tag) - tagOrder(b.tag) || a.tag.localeCompare(b.tag, 'ja'));
}

/** 使われているタグを、大分類ごとにまとめる。記事の無い大分類は出さない。 */
export function tagsByCategory(
  entries: Digest[],
): { category: TagCategory; tags: { tag: string; count: number }[] }[] {
  const used = tagsOf(entries);
  return CATEGORIES.map((category) => ({
    category,
    tags: used.filter(({ tag }) => tagDefinition(tag)?.category === category.id),
  })).filter((group) => group.tags.length > 0);
}

/** 同じタグを持つ他の回。重なるタグが多い順、次に新しい順。 */
export function relatedDigests(
  entry: Digest,
  entries: Digest[],
  limit = 4,
): { entry: Digest; shared: string[] }[] {
  const own = new Set(entry.data.tags);
  return entries
    .filter((other) => other.id !== entry.id)
    .map((other) => ({
      entry: other,
      shared: other.data.tags
        .filter((tag) => own.has(tag))
        .sort((a, b) => tagOrder(a) - tagOrder(b)),
    }))
    .filter((item) => item.shared.length > 0)
    .sort(
      (a, b) =>
        b.shared.length - a.shared.length || b.entry.data.date.localeCompare(a.entry.data.date),
    )
    .slice(0, limit);
}

export function groupByYear(entries: Digest[]): { year: string; entries: Digest[] }[] {
  const groups: { year: string; entries: Digest[] }[] = [];
  for (const entry of entries) {
    const year = entry.data.date.slice(0, 4);
    const last = groups.at(-1);
    if (!last || last.year !== year) groups.push({ year, entries: [entry] });
    else last.entries.push(entry);
  }
  return groups;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function formatDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return {
    iso,
    year,
    month,
    day,
    weekday,
    label: `${year}年${month}月${day}日（${weekday}）`,
    short: `${month}月${day}日（${weekday}）`,
    /** 曜日なしの月日。毎週水曜なので曜日は出さない。 */
    monthDay: `${month}月${day}日`,
    /** 曜日なしの年月日。記事の日時行に使う。 */
    long: `${year}年${month}月${day}日`,
    numeral: `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`,
    mark: `${month}.${String(day).padStart(2, '0')}`,
  };
}

export function digestPath(id: string): string {
  return `/digests/${id}`;
}

export function summarize(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}
