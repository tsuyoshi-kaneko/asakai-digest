/**
 * 特設ページ「2026年の振り返り」のデータの組み立て。
 * Astro に頼らず書き、node --test と postbuild の検査からも同じものを使う。
 */
import { createHash } from 'node:crypto';
import { parseBlocks, type Block } from './blocks.ts';
import { displayName } from './yearly-search.ts';

export type WeekStatus = 'held' | 'off' | 'cancelled' | 'unconfirmed';

export interface Week {
  date: string;
  status: WeekStatus;
  session?: number;
  theme?: string;
  url?: string;
  live?: number;
  replay?: number;
  participants?: number;
  /** 開始から終了までの長さ（秒）。 */
  seconds?: number;
}

export interface HeldWeek extends Week {
  status: 'held';
  session: number;
  theme: string;
  url: string;
  live: number;
  replay: number;
  participants: number;
  seconds: number;
}

export interface Person {
  name: string;
  handle: string;
  count: number;
  roles: { role: string; count: number }[];
  dates: string[];
  /** 記事にアイコンが無い方だけ。ある方は記事のものを使う。 */
  icon?: string;
}

export interface YearlyData {
  year: number;
  period: { from: string; to: string };
  fetchedAt: { from: string; to: string };
  weeks: Week[];
  people: Person[];
}

export interface QuoteSpec {
  /** 記事の日付。記事の URL（slug）を変えても、引用の出どころは変わらない。 */
  article: string;
  /** 採用したときの、parseBlocks で分けたブロックの番号。両端を含む。記事の前のほうに書き足されてずれても、並びが同じなら見つける。 */
  from: number;
  to: number;
  /** 照合用の全文。記事の改行のまま。 */
  blocks: { type: 'line' | 'narration'; speaker?: string; text: string }[];
}

export interface VoiceSpec extends QuoteSpec {
  /** 特設で書き足した短い説明。記事の文ではない。 */
  note?: string;
}

export interface GreetingSpec extends QuoteSpec {
  month: number;
}

export interface VoicesData {
  voices: VoiceSpec[];
  greetings: GreetingSpec[];
  /** 載せないと決めたブロック（全文の SHA-256）。採用の一覧に入ると止まる。 */
  excluded: { article: string; sha256: string }[];
}

/** 名言集の1件。記事のセリフの、全部か、連続した一部。 */
export interface SayingSpec {
  article: string;
  /** 採用したときの、parseBlocks で分けたブロックの番号。ずれても、同じ話者の同じことばが記事に1か所だけなら見つける。 */
  block: number;
  speaker: string;
  text: string;
  /** 特設で書き足した短い説明。「」の中は、すぐ前のブロックにあることばだけ。 */
  context?: string;
}

/** 各回のスペースを共有した投稿についた、リプライと引用の数。 */
export interface CommentsData {
  fetchedAt: { from: string; to: string };
  /** fetchedOn は、ほかの回と違う日に取得した回だけ。 */
  weeks: { date: string; replies: number; quotes: number; fetchedOn?: string }[];
}

/** 記事のうち、特設で使うところ。 */
export interface Article {
  id: string;
  date: string;
  body: string;
  speakers: { name: string; handle?: string; role?: string; icon?: string }[];
}

export const STATUS_LABEL: Record<Exclude<WeekStatus, 'held'>, string> = {
  off: 'お休み（ホスト告知）',
  cancelled: '中止（ホスト告知）',
  unconfirmed: '開催を確認できず',
};

export function isHeld(week: Week): week is HeldWeek {
  return week.status === 'held';
}

export const weekId = (date: string) => `week-${date}`;
export const monthId = (month: number) => `month-${String(month).padStart(2, '0')}`;
export const monthOf = (date: string) => Number(date.slice(5, 7));
export function monthDay(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${month}月${day}日`;
}
export const formatCount = (value: number) => value.toLocaleString('en-US');

/** 「表示名（@ハンドル）」。検索の候補と、照合する文字の両方に使う。 */
export const personLabel = (person: { name: string; handle: string }) =>
  `${displayName(person.name)}（@${person.handle}）`;

export function summarizeYear(data: YearlyData) {
  const held = data.weeks.filter(isHeld);
  if (held.length === 0) throw new Error('開催した回がありません');
  const sum = (key: 'live' | 'replay' | 'participants' | 'seconds') =>
    held.reduce((total, week) => total + week[key], 0);
  const themesWith = (word: string) =>
    held.filter((week) => week.theme.normalize('NFKC').includes(word.normalize('NFKC'))).length;
  const seconds = sum('seconds');
  return {
    weeks: data.weeks.length,
    held,
    first: held[0],
    last: held.at(-1)!,
    live: sum('live'),
    replay: sum('replay'),
    participants: sum('participants'),
    /** 話した時間。分は切り捨て、時間はいちばん近い数。 */
    minutes: Math.floor(seconds / 60),
    hours: Math.round(seconds / 3600),
    themesWith,
  };
}

const dayWithYear = (iso: string) => `${Number(iso.slice(0, 4))}年${monthDay(iso.slice(0, 10))}`;
const clock = (iso: string) => `${Number(iso.slice(11, 13))}:${iso.slice(14, 16)}`;

/** 取得日時の書き方。年明けに取り直すこともあるので、年は対象の年ではなく取得日時から出す。 */
export function fetchedCopy({ from, to }: YearlyData['fetchedAt']) {
  const sameDay = from.slice(0, 10) === to.slice(0, 10);
  const range = `${dayWithYear(from)} ${clock(from)}〜${sameDay ? '' : `${dayWithYear(to)} `}${clock(to)}（日本時間）`;
  const hour = Number(to.slice(11, 13));
  // 「8時台」と縮めるのは、全部がその1時間に収まるときだけ。日や時間帯をまたいだら範囲で書く。
  const sameHour = from.slice(0, 13) === to.slice(0, 13);
  return {
    /** 数字のそばに置く短い書き方。 */
    label: sameHour ? `${dayWithYear(to)} ${hour >= 5 && hour < 12 ? '朝' : ''}${hour}時台（日本時間）` : range,
    /** 注記に置く、始まりと終わり。 */
    range,
  };
}

/** 共有画像はリプレイ上位3回を開催順で掲載。再集計で候補が変わったら原稿も見直す。 */
export function yearlyCardTopics(data: YearlyData) {
  const entries = [
    ['2026-01-28', 'デザイナー採用'],
    ['2026-03-11', 'Figma不要論'],
    ['2026-06-17', 'Design is Dead'],
  ] as const;
  const top = rankWeeks(data, 'replay', 3).sort((a, b) => a.week.date.localeCompare(b.week.date));
  if (top.length !== entries.length || top.filter(({ rank }) => rank === 1).length !== 1) {
    throw new Error('共有画像の候補とリプレイの同順位を確認してください');
  }
  return entries.map(([date, label], i) => {
    const { week } = top[i];
    if (week.date !== date || !week.theme.includes(label)) {
      throw new Error(`共有画像とリプレイ上位3回が一致しません: ${date} ${label}`);
    }
    return label;
  });
}

/** 表紙から記事に直接リンクする4回。 */
export function featuredWeeks(held: HeldWeek[]) {
  return ['2026-11-18', '2026-05-20', '2026-03-18', '2026-02-18'].map((date) => {
    const week = held.find((item) => item.date === date);
    if (!week) throw new Error(`表紙の回が見つかりません: ${date}`);
    return week;
  });
}

/** 対象期間・回数・載せている人で変わる文。people は外す設定を通したもの。 */
export function yearCopy(data: YearlyData, people: Person[]) {
  const { held } = summarizeYear(data);
  const topics = yearlyCardTopics(data);
  const until = monthDay(data.period.to);
  // ホストは並び順ではなく役割で決める。外した方がホストなら、紹介もしない。
  const host = people.find((person) => person.roles.some(({ role }) => role === 'ホスト'));
  return {
    until,
    term: `${data.year}年${monthDay(data.period.from)}から${until}まで`,
    intro: `毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。${host ? `ホストは${personLabel(host)}。` : ''}`,
    topics,
    description: `インハウスデザイナー朝会の2026年、全${held.length}回を振り返ります。${topics.join('、')}。リプレイ1位は？ 各回のテーマや登壇者、ランキング、記事から選んだ名言も紹介します。`,
    people: `ありがとうございました。${host ? 'ホストを含めて' : ''}${people.length}名。回数は、登壇者として記録された日の数です。`,
  };
}

/**
 * 大きい順の順位（競技順位）。同じ値は同じ順位で、中では早い回から。次の順位は、その回数ぶん飛ぶ。
 * 件数ではなく順位で区切る。境目に同じ値が並んだら、片方だけ落とさず全部載せる。
 */
export function rankWeeks(data: YearlyData, key: 'live' | 'replay' | 'participants' | ((week: HeldWeek) => number), lowest = 10) {
  const valueOf = typeof key === 'function' ? key : (week: HeldWeek) => week[key];
  const sorted = data.weeks.filter(isHeld).sort((a, b) => valueOf(b) - valueOf(a) || a.date.localeCompare(b.date));
  return sorted
    .map((week) => ({ week, rank: sorted.findIndex((other) => valueOf(other) === valueOf(week)) + 1, value: valueOf(week) }))
    .filter(({ rank }) => rank <= lowest);
}

/**
 * 「ちがう角度で見ると」の3つ。順位は丸める前の値で決め、画面に出すときだけ丸める。
 * 割る数が0の回は比べられないので、いちばん下に置く。
 */
export function rankAngles(data: YearlyData, lowest = 5) {
  const ratio = (over: number, under: number) => (under > 0 ? over / under : 0);
  const speakers = (week: HeldWeek) => data.people.filter((person) => person.dates.includes(week.date)).length;
  return {
    /** あとから伸びた回: リプレイ ÷ ライブ。 */
    later: rankWeeks(data, (week) => ratio(week.replay, week.live), lowest)
      .map((row) => ({ ...row, text: (Math.round(ratio(row.week.replay * 10, row.week.live)) / 10).toFixed(1) })),
    /** その場で聴かれた回: ライブ ÷ 参加人数。 */
    there: rankWeeks(data, (week) => ratio(week.live, week.participants), lowest)
      .map((row) => ({ ...row, text: String(Math.round(ratio(row.week.live * 100, row.week.participants))) })),
    /** にぎやかだった回: 登壇者の数。外す設定の方がいても、回の数字は変えない。 */
    lively: rankWeeks(data, speakers, lowest).map((row) => ({ ...row, text: String(row.value) })),
  };
}

/** コメントが多かった回: リプライ＋引用。数の無い回があれば、0とみなさずに止める。 */
export function rankComments(data: YearlyData, comments: CommentsData, lowest = 5) {
  const counts = new Map(comments.weeks.map((week) => [week.date, week]));
  const dates = data.weeks.filter(isHeld).map((week) => week.date);
  for (const date of dates) if (!counts.has(date)) throw new Error(`${date}: コメントの数がありません（yearly-2026-comments.json）`);
  if (comments.weeks.length !== dates.length) throw new Error('コメントの数に、開催した回と合わない行があります（yearly-2026-comments.json）');
  return rankWeeks(data, (week) => counts.get(week.date)!.replies + counts.get(week.date)!.quotes, lowest)
    .map((row) => ({ ...row, text: formatCount(row.value), replies: counts.get(row.week.date)!.replies, quotes: counts.get(row.week.date)!.quotes }));
}

/** コメントの数の取得時点。違う日に取得した回は、その日も書く。 */
export function commentsFetchedCopy({ fetchedAt, weeks }: CommentsData): string {
  const late = weeks.flatMap(({ date, fetchedOn }) => (fetchedOn ? [`${monthDay(date)}だけは、${dayWithYear(fetchedOn)}に取得した値です。`] : []));
  return `${fetchedCopy(fetchedAt).range}に取得した値です。${late.join('')}`;
}

/** コメントの数に、ほかの数字と違うときに取得したものがあるか。 */
export const commentsFetchedApart = (data: YearlyData, { fetchedAt, weeks }: CommentsData): boolean =>
  fetchedCopy(fetchedAt).range !== fetchedCopy(data.fetchedAt).range || weeks.some(({ fetchedOn }) => fetchedOn);

/** コメントの数の、全部の回の合計。 */
export function commentsTotalCopy({ weeks }: CommentsData): string {
  const sum = (key: 'replies' | 'quotes') => weeks.reduce((total, week) => total + week[key], 0);
  const [replies, quotes] = [sum('replies'), sum('quotes')];
  return `${weeks.length}回の合計は、リプライ${formatCount(replies)}件＋引用${formatCount(quotes)}件＝${formatCount(replies + quotes)}件です。`;
}

/** テーマを、大きな文字で折り返すときに切ってよいところで分ける。つなげると元のテーマに戻る。 */
export function themeParts(theme: string): string[] {
  if (theme.includes('って、')) return theme.split(/(?<=って、)/u);
  return theme.split(/(?<=[ァ-ヶ]{2}ー)(?=\p{Script=Han})|(?<=\p{Script=Han})(?<!今)(?=どう)/u);
}

/** 参加人数が、ライブとリプレイの合計とずれる回の数と、ずれの大きさ。 */
export function listenerGaps(data: YearlyData) {
  const gaps = data.weeks.filter(isHeld).map((week) => Math.abs(week.participants - week.live - week.replay)).filter((gap) => gap > 0);
  if (gaps.length === 0) return 'ライブとリプレイの合計と一致します。';
  const [least, most] = [Math.min(...gaps), Math.max(...gaps)];
  return `ライブとリプレイの合計とほぼ一致し、${gaps.length}回だけ、${least === most ? least : `${least}〜${most}`}の差があります。`;
}

export function groupByMonth(weeks: Week[]): { month: number; weeks: Week[] }[] {
  const months = new Map<number, Week[]>();
  for (const week of weeks) {
    const month = monthOf(week.date);
    months.set(month, [...(months.get(month) ?? []), week]);
  }
  return [...months].map(([month, items]) => ({ month, weeks: items }));
}

/** 同じテーマだった、ほかの日。 */
export function sameTheme(data: YearlyData, week: HeldWeek): HeldWeek[] {
  return data.weeks.filter(isHeld).filter((other) => other.date !== week.date && other.theme === week.theme);
}

const handleKeys = (handles: readonly string[] = []) => new Set(handles.map((handle) => handle.replace(/^@/, '').toLowerCase()));

/** 外す設定を通した登壇者。ここから先に、外した方の情報は渡らない。 */
export function visiblePeople(data: YearlyData, hidden: readonly string[]): Person[] {
  const keys = handleKeys(hidden);
  return data.people.filter((person) => !keys.has(person.handle.toLowerCase()));
}

export function peopleOn<T extends Person>(people: T[], date: string): T[] {
  return people.filter((person) => person.dates.includes(date));
}

/** 記事にいる方は、いちばん新しい記事のアイコン。いない方は変換時に取り出したもの。 */
export function iconOf(person: Pick<Person, 'handle' | 'icon'>, articles: Article[]): string | undefined {
  const icons = [...articles]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((article) => article.speakers)
    .filter((speaker) => speaker.handle?.toLowerCase() === person.handle.toLowerCase() && speaker.icon)
    .map((speaker) => speaker.icon);
  return icons[0] ?? person.icon;
}

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export interface QuoteBlock {
  type: 'line' | 'narration';
  text: string;
  speaker?: string;
  handle?: string;
  role?: string;
  icon?: string;
}

export const quotedArticle = (spec: Pick<QuoteSpec, 'article'>, articles: Article[]) =>
  articles.find((item) => item.id === spec.article) ?? articles.find((item) => item.date === spec.article);

const sameBlock = (block: Block | undefined, kept: QuoteSpec['blocks'][number]) =>
  block !== undefined && block.type === kept.type && block.text === kept.text
  && (block.type === 'line' ? block.speaker : undefined) === kept.speaker;

/** 採用した範囲の始まり。元の番号で合わなければ、控えの並びがそのまま続いているところを、記事の中から1か所だけ探す。 */
function startOf(spec: QuoteSpec, blocks: Block[]): number {
  const fits = (start: number) => spec.blocks.every((kept, i) => sameBlock(blocks[start + i], kept));
  if (spec.blocks.length === 0 || fits(spec.from)) return spec.from;
  const found = blocks.map((_, start) => start).filter(fits);
  return found.length === 1 ? found[0] : spec.from;
}

/**
 * 採用した引用を記事から取り出す。控えと1文字でも違えば止める。
 * 自動で近い文に差し替えない。記事を直したら、人が前後を読み直して控えを更新する。
 */
export function resolveQuote(
  spec: QuoteSpec,
  articles: Article[],
  excluded: VoicesData['excluded'] = [],
): QuoteBlock[] {
  const where = `引用 ${spec.article} #${spec.from}–${spec.to}`;
  const article = quotedArticle(spec, articles);
  if (!article) throw new Error(`${where}: 記事がありません`);
  const all = parseBlocks(article.body);
  const start = startOf(spec, all);
  const range = all.slice(start, start + spec.to - spec.from + 1);
  if (range.length !== spec.to - spec.from + 1 || range.length !== spec.blocks.length) {
    throw new Error(`${where}: ブロックの数が控えと違います`);
  }
  return range.map((block, index) => {
    const kept = spec.blocks[index];
    if (block.type !== 'line' && block.type !== 'narration') {
      throw new Error(`${where}: 載せられないブロック（${block.type}）が入っています`);
    }
    const speaker = block.type === 'line' ? block.speaker : undefined;
    if (block.type !== kept.type || speaker !== kept.speaker || block.text !== kept.text) {
      throw new Error(`${where}: 記事と控えが一致しません（${index + 1}番目）`);
    }
    const digest = sha256(block.text);
    if (excluded.some((item) => item.article === spec.article && item.sha256 === digest)) {
      throw new Error(`${where}: 載せないと決めたセリフが入っています`);
    }
    if (speaker === undefined) return { type: 'narration', text: block.text };
    const person = article.speakers.find((item) => item.name === speaker);
    if (!person) throw new Error(`${where}: 話者「${speaker}」が記事の登壇者にいません`);
    if (!person.handle) throw new Error(`${where}: 話者「${speaker}」のハンドルが記事にありません`);
    return {
      type: 'line',
      text: block.text,
      speaker,
      handle: person.handle,
      role: person.role,
      icon: person.icon,
    };
  });
}

/** 採用した引用のうち、外した方のセリフを含むものはカードごと落とす。 */
export function resolveQuotes<T extends QuoteSpec>(
  specs: T[],
  articles: Article[],
  options: { hidden?: readonly string[]; excluded?: VoicesData['excluded'] } = {},
): { spec: T; id: string; lines: QuoteBlock[] }[] {
  const keys = handleKeys(options.hidden);
  return specs
    .map((spec) => ({ spec, lines: resolveQuote(spec, articles, options.excluded), id: quotedArticle(spec, articles)!.id }))
    .filter(({ lines }) => !lines.some((line) => line.handle && keys.has(line.handle.toLowerCase())));
}

/**
 * 名言集のことばを記事と照合する。話者名付きのセリフの、全部か連続した一部と一致しなければ止める。
 * asked は、補足で引いた直前のことばの話者。
 */
export function resolveSaying(
  spec: SayingSpec,
  articles: Article[],
  excluded: VoicesData['excluded'] = [],
): { id: string; line: QuoteBlock; asked?: string } {
  const where = `名言 ${spec.article} #${spec.block}`;
  const article = quotedArticle(spec, articles);
  if (!article) throw new Error(`${where}: 記事がありません`);
  if (!spec.text.trim()) throw new Error(`${where}: ことばがありません`);
  const blocks = parseBlocks(article.body);
  const fits = (block: Block | undefined) => block?.type === 'line' && block.speaker === spec.speaker && block.text.includes(spec.text);
  const found = fits(blocks[spec.block]) ? [spec.block] : [...blocks.keys()].filter((index) => fits(blocks[index]));
  if (found.length !== 1) throw new Error(`${where}: 記事のセリフと一致しません`);
  const [at] = found;
  const textOf = (block: Block | undefined) => (block && 'text' in block ? block.text : '');
  const isExcluded = (block: Block | undefined) =>
    excluded.some((item) => item.article === spec.article && item.sha256 === sha256(textOf(block)));
  if (isExcluded(blocks[at])) throw new Error(`${where}: 載せないと決めたセリフが入っています`);
  const handleOf = (speaker: string) => {
    const handle = article.speakers.find((item) => item.name === speaker)?.handle;
    if (!handle) throw new Error(`${where}: 話者「${speaker}」のハンドルが記事にありません`);
    return handle;
  };
  const before = blocks[at - 1];
  const cited = [...(spec.context ?? '').matchAll(/「([^「」]+)」/g)].map(([, words]) => words);
  if (cited.length > 0 && (isExcluded(before) || !cited.every((words) => textOf(before).includes(words)))) {
    throw new Error(`${where}: 補足の「」の中が、すぐ前のことばと一致しません`);
  }
  const { role, icon } = article.speakers.find((item) => item.name === spec.speaker) ?? {};
  return {
    id: article.id,
    line: { type: 'line', text: spec.text, speaker: spec.speaker, handle: handleOf(spec.speaker), role, icon },
    asked: cited.length > 0 && before?.type === 'line' ? handleOf(before.speaker) : undefined,
  };
}

/** 名言集のうち、外した方のことばと、補足で外した方のことばを引いたものは落とす。 */
export function resolveSayings(
  specs: SayingSpec[],
  articles: Article[],
  options: { hidden?: readonly string[]; excluded?: VoicesData['excluded'] } = {},
) {
  const keys = handleKeys(options.hidden);
  return specs
    .map((spec) => ({ spec, ...resolveSaying(spec, articles, options.excluded) }))
    .filter(({ line, asked }) => ![line.handle, asked].some((handle) => handle && keys.has(handle.toLowerCase())));
}

/** 日本時間で、案内の最終日を過ぎていないか。 */
export function noticeIsOpen(until: string, now: Date = new Date()): boolean {
  return now.getTime() < noticeEnd(until);
}

/** 最終日の翌日 0:00（日本時間）。 */
export function noticeEnd(until: string): number {
  return Date.parse(`${until}T00:00:00+09:00`) + 24 * 60 * 60 * 1000;
}
