export const siteName = 'インハウスデザイナー朝会';

export function articleImagePath(id: string): string {
  return `/og/${encodeURIComponent(id)}.png`;
}

export function summarize(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}
