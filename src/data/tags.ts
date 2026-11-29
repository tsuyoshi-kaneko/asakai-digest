/**
 * タグの正本。スキーマ（src/content.config.ts）、テスト、タグのページは、ここだけを読む。
 * 説明は docs/tags.md にあるが、定義を書き足すのはこのファイルだけ。
 *
 * ── 運用ルール ──────────────────────────────────────────
 * 1. 体系: 大分類（categories）は5つで、互いに重ならない。
 *    タグはどれか1つの大分類にだけ属する。記事には、複数の大分類からタグを付けてよい。
 * 2. 個数: 1記事 2〜3個を推奨。最少1、上限4（RULES）。同じタグは重ねない。
 * 3. 付ける基準: その回の論点として、複数の発言のやりとりが続いたテーマだけ。
 *    「読む人がそのテーマで過去回を探したとき、出てきてうれしいか」で決める。
 * 4. 付けない基準: 挨拶や雑談、一言だけの言及、:::hold（オフレコ）にした話、
 *    ツール名・会社名・人名などの固有名詞そのもの、記事のタイトルの言い換え。
 * 5. 新しいタグを足す条件（順に確かめる）:
 *    a. 既存のタグで足りないか先に見る。足りるなら既存を使う。
 *    b. 一回きりの言及では足さない。その回の主題で、今後もくり返し出そうなテーマに限る。
 *    c. どの大分類に入るかを先に決める。2つにまたがるなら、粒度を変えてどちらかに寄せる。
 *    d. 既存のタグと同じ意味・言い換えにならないこと（例: 「UX」と「顧客理解」を並べない）。
 *    e. ここに name / category / definition / apply / avoid を書いてから記事に付ける。
 * 6. 予約タグ（reserved: true）は、定義だけ先に置いたもの。記事に無理に付けない。
 *    初めて記事に付けたら reserved を外す。
 * ───────────────────────────────────────────────────────
 */

export type CategoryId = 'craft' | 'people' | 'work' | 'tech' | 'business';

export interface TagCategory {
  id: CategoryId;
  label: string;
  /** 何が主題のときの分類か。 */
  scope: string;
}

export interface TagDefinition {
  name: string;
  category: CategoryId;
  /** 短い定義。 */
  definition: string;
  /** 付ける基準。 */
  apply: string;
  /** 付けない基準（隣のタグとの境目）。 */
  avoid: string;
  /** 定義だけ先に置いた予約タグ。 */
  reserved?: boolean;
}

export const RULES = {
  minPerArticle: 1,
  recommendedPerArticle: [2, 3] as const,
  maxPerArticle: 4,
};

export const CATEGORIES: TagCategory[] = [
  {
    id: 'craft',
    label: 'つくり方',
    scope: '画面やものをどうつくるか。クラフト、UI、デザインシステム、つくる道具と工程。',
  },
  {
    id: 'people',
    label: '相手を知る',
    scope: 'ユーザーや顧客をどう知るか。顧客理解、リサーチ。',
  },
  {
    id: 'work',
    label: '働き方と組織',
    scope: 'デザイナーという人と仕事の置かれ方。職能、キャリア、組織、採用、働き方。',
  },
  {
    id: 'tech',
    label: 'テクノロジー',
    scope: '技術そのものと、それで仕事がどう変わるか。道具の話が主題のとき。',
  },
  {
    id: 'business',
    label: '事業と意思決定',
    scope: '事業や経営、何をつくるかを決めることが主題のとき。',
  },
];

export const TAGS: TagDefinition[] = [
  // つくり方
  {
    name: 'UIデザイン',
    category: 'craft',
    definition: '画面のUIをつくる仕事そのもの。手ざわり、楽しさ、成熟、表現の幅。',
    apply: 'UIをつくる手つきや、その面白さ・難しさを何人かで掘り下げた回。',
    avoid: '部品の共通化や運用が主題なら デザインシステム。ユーザーを知る話なら 相手を知る の側。',
  },
  {
    name: 'デザインシステム',
    category: 'craft',
    definition: 'コンポーネントやガイドラインを共通にして、運用する仕組み。',
    apply: 'デザインシステムの作り方、運用、効きめ・限界が論点の回。',
    avoid: 'UIの話の中で例として触れただけ。',
    reserved: true,
  },
  // 相手を知る
  {
    name: '顧客理解',
    category: 'people',
    definition: 'ユーザーや顧客が誰で、何に困り、何を求めているかをつかむこと。目的の側。',
    apply: '顧客をわかることの価値、深さ、誰が担うかが論点の回。',
    avoid: '調べ方・手法だけの話なら リサーチ。',
  },
  {
    name: 'リサーチ',
    category: 'people',
    definition: 'インタビュー、デスクリサーチ、検証など、調べる手法と工程。手段の側。',
    apply: '調べ方、リサーチャーの役割、手法やフレームワークの使い方が論点の回。',
    avoid: '市場や競合の調査が事業判断の話として出たときは 事業と意思決定 の側。',
  },
  // 働き方と組織
  {
    name: '職能',
    category: 'work',
    definition: 'デザイナー（や隣の職種）が何を担い、どこまでが専門か。役割の境目。',
    apply: 'デザイナーの役割が広がる・縮む・他職種と重なる、が論点の回。',
    avoid: '個人の進路や転職なら キャリア。チームの形なら 組織。',
  },
  {
    name: 'キャリア',
    category: 'work',
    definition: '一人のデザイナーの歩み方。成長、転職、これからの進み方。',
    apply: '個人の経験や進路の選び方が論点の回。',
    avoid: '職種としての役割の話なら 職能。',
    reserved: true,
  },
  {
    name: '組織',
    category: 'work',
    definition: 'デザイナーが所属するチームや会社の形。体制、レポートライン、文化。',
    apply: 'インハウスのチームづくりや、組織の中での置かれ方が論点の回。',
    avoid: '人を採る話なら 採用。',
    reserved: true,
  },
  {
    name: '採用',
    category: 'work',
    definition: 'デザイナーを採る、採られること。ポートフォリオ、面接、求める人物像。',
    apply: '採用の基準や進め方が論点の回。',
    avoid: '入ったあとのチームの話なら 組織。',
    reserved: true,
  },
  // テクノロジー
  {
    name: 'AI',
    category: 'tech',
    definition: '生成AIなど、AIを使うことと、それで仕事がどう変わるか。',
    apply: 'AIで何ができるようになったか・変わったかが、回の論点の一つになっているとき。',
    avoid: 'AIに一言触れただけ。',
  },
  // 事業と意思決定
  {
    name: '意思決定',
    category: 'business',
    definition: '何をつくるか、どの方針にするかを決めること。企画、優先度、事業判断。',
    apply: '決め方や、デザイナーが決める側に立つことそのものが論点の回。',
    avoid: '役割の広がりの一例として出ただけなら 職能。',
    reserved: true,
  },
];

export const TAG_NAMES = TAGS.map((tag) => tag.name);

const byName = new Map(TAGS.map((tag) => [tag.name, tag]));
const categoryById = new Map(CATEGORIES.map((category) => [category.id, category]));

export function tagDefinition(name: string): TagDefinition | undefined {
  return byName.get(name);
}

export function categoryOf(name: string): TagCategory | undefined {
  const tag = byName.get(name);
  return tag ? categoryById.get(tag.category) : undefined;
}

/** 定義の並び（大分類の順 → 定義の順）。 */
export function tagOrder(name: string): number {
  const tag = byName.get(name);
  if (!tag) return Number.MAX_SAFE_INTEGER;
  const categoryIndex = CATEGORIES.findIndex((category) => category.id === tag.category);
  return categoryIndex * 1000 + TAGS.indexOf(tag);
}
