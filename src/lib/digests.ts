import { getCollection, type CollectionEntry } from 'astro:content';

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
    .sort((a, b) => a.tag.localeCompare(b.tag, 'ja'));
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
    numeral: `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`,
  };
}

/** Oldest digest is 01, so the number stays put as new weeks are added. */
export function issueOf(newestFirst: Digest[], id: string): number {
  const index = newestFirst.findIndex((entry) => entry.id === id);
  return newestFirst.length - index;
}

export function digestPath(id: string): string {
  return `/digests/${id}`;
}

export function summarize(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}
