export const siteName = 'インハウスデザイナー朝会';

/** 記事の冒頭と、記事を引用する特設ページに出す注記。 */
export const aiNotice =
  'この記事はスペースの録音をもとにAIが要約したものです。発言は要約・整理しており、本人の言葉そのままではありません。正確な内容はスペースの音声でご確認ください。';

export function articleImagePath(id: string): string {
  return `/og/${encodeURIComponent(id)}.png`;
}

export function summarize(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}
