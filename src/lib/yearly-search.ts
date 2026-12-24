/**
 * 特設ページ「回を探す」の照合。ページの中（ブラウザー）でも、テストでも同じものを使う。
 * 照合のときだけ表記のゆれを吸収する。画面の表記は変えない。
 */

/** 私用領域の文字。Apple の端末でだけ絵になる U+F8FF など、ほかの端末では四角に化ける。 */
const PRIVATE_USE = /[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;

/**
 * 画面に出すときの表示名。端末によって四角に化ける私用領域の文字だけを省く。
 * データ（yearly-2026.json）の表示名は X のまま持ち、出すところでだけ通す。
 */
export function displayName(name: string): string {
  return name.replace(PRIVATE_USE, '').replace(/\s+/gu, ' ').trim();
}

/** 英字の大小、全角と半角、前後の空白、先頭の @、「﨑」と「崎」の違いをならす。 */
export function normalizeQuery(text: string): string {
  return displayName(text)
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('﨑', '崎')
    .replace(/^@/, '')
    .trim();
}

export interface SearchableWeek {
  /** YYYY-MM-DD */
  date: string;
  held: boolean;
  theme: string;
  /** 「表示名（@ハンドル）」の並び。候補の書き方と同じ。 */
  people: string[];
}

export interface Conditions {
  person?: string;
  word?: string;
  /** '1'〜'12' */
  month?: string;
  /** YYYY-MM-DD */
  date?: string;
}

export function hasConditions(conditions: Conditions): boolean {
  return Object.values(conditions).some((value) => normalizeQuery(value ?? '') !== '');
}

/** 入れた条件をすべて満たす開催回だけが当たる。休みと未確認の週は当たらない。 */
export function matchesWeek(week: SearchableWeek, conditions: Conditions): boolean {
  if (!week.held) return false;
  const person = normalizeQuery(conditions.person ?? '');
  const word = normalizeQuery(conditions.word ?? '');
  if (person && !week.people.some((label) => normalizeQuery(label).includes(person))) return false;
  if (word && !normalizeQuery(week.theme).includes(word)) return false;
  if (conditions.month && Number(week.date.slice(5, 7)) !== Number(conditions.month)) return false;
  if (conditions.date && week.date !== conditions.date) return false;
  return true;
}
