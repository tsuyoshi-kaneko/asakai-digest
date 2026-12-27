/**
 * 特設ページ /2026/ の地の文の控え。verify-yearly.mjs が、できた HTML と区画ごとに照合する。
 *
 * ページ（src/pages/2026/index.astro）や src/lib/yearly.ts から文を読まず、ここに別に書く。
 * ページに文を足す・直すときは、こちらも人が直す。両方がそろわなければビルドが止まるので、
 * 採用していないセリフが、短くても、テンプレートに直接書かれても、そのまま公開されることはない。
 * 記事は見ないので、新しい記事を足してもここは変わらない。
 */
import { STATUS_LABEL, formatCount, isHeld, monthDay, monthOf, personLabel } from '../src/lib/yearly.ts';
import { aiNotice, siteName } from '../src/lib/meta.ts';

const day = (iso) => `${Number(iso.slice(0, 4))}年${monthDay(iso.slice(0, 10))}`;
const hourOf = (iso) => Number(iso.slice(11, 13));
const clock = (iso) => `${hourOf(iso)}:${iso.slice(14, 16)}`;

/** quoted は一言を、said は名言を載せている記事の日付。 */
export function pageCopy({ data, year, people, host, base, comments, quoted, said = [], articles = [] }) {
  const { held, first, last } = year;
  const until = monthDay(data.period.to);
  const term = `${data.year}年${monthDay(data.period.from)}から${until}まで`;
  const months = [...new Set(data.weeks.map((week) => monthOf(week.date)))];
  const monthNames = months.map((month) => `${month}月`);
  const monthLinks = months.map((month) => `#month-${String(month).padStart(2, '0')}`);
  const list = `${base}/years/${data.year}/`;

  // 取得日時。短い書き方は、始まりと終わりが同じ日の同じ時間帯のときだけ。
  const { from, to } = data.fetchedAt;
  const sameDay = from.slice(0, 10) === to.slice(0, 10);
  const range = `${day(from)} ${clock(from)}〜${sameDay ? '' : `${day(to)} `}${clock(to)}（日本時間）`;
  const morning = hourOf(to) >= 5 && hourOf(to) < 12 ? '朝' : '';
  const fetched = sameDay && hourOf(from) === hourOf(to) ? `${day(to)} ${morning}${hourOf(to)}時台（日本時間）` : range;

  // 参加人数が、ライブとリプレイの合計とずれる回。
  const gaps = held.map((week) => Math.abs(week.participants - (week.live + week.replay))).filter(Boolean).sort((a, b) => a - b);
  const gapRange = gaps[0] === gaps.at(-1) ? gaps[0] : `${gaps[0]}〜${gaps.at(-1)}`;
  const seconds = held.reduce((sum, week) => sum + week.seconds, 0);

  // コメントの数の取得日時。ほかの回と違う日に取得した回だけ、日を書く。
  const counted = comments?.fetchedAt ?? data.fetchedAt;
  const countedEnd = counted.from.slice(0, 10) === counted.to.slice(0, 10) ? '' : `${day(counted.to)} `;
  const countedLate = (comments?.weeks ?? []).filter((week) => week.fetchedOn).map((week) => `${monthDay(week.date)}だけは、${day(week.fetchedOn)}に取得した値です。`);

  const countedRange = `${day(counted.from)} ${clock(counted.from)}〜${countedEnd}${clock(counted.to)}（日本時間）`;
  const countedApart = countedRange !== range || countedLate.length > 0;
  let [replies, quotes] = [0, 0];
  for (const week of comments?.weeks ?? []) { replies += week.replies; quotes += week.quotes; }

  const weekName = (week) => `${monthDay(week.date)} ${isHeld(week) ? `第${week.session}回` : STATUS_LABEL[week.status]}`;
  const title = `${siteName} ${data.year}年の振り返り｜水曜の朝、全${held.length}回`;
  const topics = [
    'AIでものづくり', 'デザインと政治', 'Figma不要論', '直感vsデータ', '採用と評価軸',
    'デザイナー老人会', '他部門との連携', '5年後のキャリア', '顧客理解', 'フィードバック',
  ];
  const picks = [
    ['2026-11-18', 'UIデザインまだ楽しい？'],
    ['2026-05-20', 'AI時代の採用と評価軸'],
    ['2026-03-18', '直感vsデータ'],
    ['2026-02-18', '自然言語とは？'],
  ];

  return {
    /** <head> に出る、このページだけの文。題名、画像の代替文、説明の順。 */
    head: [
      title,
      `${siteName} ${data.year}年の振り返り、全${held.length}回。海から昇る朝日と、年間のテーマから選んだ${topics.length}題。${topics.join('、')}。`,
      `インハウスデザイナー朝会の2026年を、全${held.length}回のテーマと登壇者から振り返ります。AIでものづくり、デザインと政治、Figma不要論、5年後のキャリアなど。よく聴かれた回のランキングや、記事から選んだ名言も。`,
    ],

    /** 共有画像に焼き込む文。 */
    card: {
      title: `${data.year}年の振り返り`,
      dateline: `全${held.length}回`,
      footer: siteName,
      topics,
    },

    /**
     * サイト共通の部分（ヘッダー、フッター、共通の JS・CSS、共有画像を作るコード）に出る文と要素。
     * ここに無いものが増えても公開は止まらず、ビルドの記録に「確認」と出る。目を通したら、ここに足すと出なくなる。
     */
    frame: [
      '本文へ', siteName, '朝会', 'サイト', 'タグ', `#${siteName}`,
      '毎週水曜 9:00（日本時間）、Xスペース。音声はこのサイトには置いていません。',
    ],
    frameElements: ['A', 'HEADER', 'DIV', 'NAV', 'MAIN', 'FOOTER', 'P'],

    /** 区画の並びと、部品（一言、名言、あいさつ、年表の行、名簿、順位を明かすカード、ランキングの行）を除いて残る文字とリンク。 */
    regions: [
      ['.cover', [
        siteName, `${data.year}年の振り返り`, '水曜の朝、何を話した？', `全${held.length}回から探す`, 'ランキング', '名言集',
        '気になるテーマから読む', ...picks.flatMap(([date, theme]) => [monthDay(date), theme]),
        term, `第${first.session}回`, '→', 'から', `第${last.session}回`,
        '毎週水曜の朝9時（日本時間）、Xのスペースで開いている朝会です。', host ? `ホストは${personLabel(host)}。` : '', '数字で振り返る',
      ], ['#find', '#ranking', '#quotes', ...picks.map(([date]) => `${base}/digests/${articles.find((entry) => entry.date === date)?.id}/`), '#totals']],

      ['#totals', [
        '聴いてくれた数（ライブ＋リプレイ）', `延べ${formatCount(year.participants)}`,
        'みんなで話した時間', `${formatCount((seconds - (seconds % 60)) / 60)}分`, `（約${(seconds / 3600).toFixed(0)}時間）`,
        '朝会の開催数', `${held.length}回`,
        'スピーカーの人数', `${people.length}人`,
      ], ['#people']],

      ['#ranking', [
        `${data.year}年、よく聴かれたテーマは？`, `数字はXの集計値で、${fetched}に取得した時点のものです。`,
        // ここに、聴いてくれた数の3位から1位のカード（元データと照合する）。
        '聴いてくれた数（ライブ＋リプレイ）4位から10位まで', '1位から3位は、上のカードにあります。', '気になる回から、開いてみてください。', '同じ値の回は同じ順位で、10位までを全部のせています。',
        // ここに、内訳の1位のカード2枚。続けて、タブと、それぞれの見出し。
        'ライブとリプレイの2位から10位まで', 'それぞれの1位は、上のカードにあります。', 'ライブで聴いた人', '再生（リプレイ）', 'ライブで聴いた人', '再生（リプレイ）',
      ], []],

      ['#angles', [
        'ちがう角度で見ると', '1位は大きなカードに、2位から5位までは一覧にのせています。', '最近の回ほどリプレイがまだ伸びている途中なので、ライブの比率が高めに出ます。',
      ], []],

      ['#words', [
        `${held.length}回のテーマのことばを、数えてみました`,
        `「？」がつく回${year.themesWith('？')}回`, `「デザイナー」がつく回${year.themesWith('デザイナー')}回`, `「AI」がつく回${year.themesWith('AI')}回`,
      ], []],

      ['#quotes', [
        `${data.year}年の名言集`, '公開した記事から、ひとことで印象に残るセリフを集めました。', '当日の掛け合いは、下の', '「掛け合いで振り返る名場面」', 'でどうぞ。',
        'AI要約', 'AIが要約した記事からの抜粋で、本人の言葉そのままの記録ではありません。', 'セリフの一部だけを載せたものもあります。',
        '引用元の各記事には、次の注記があります。', aiNotice,
      ], ['#voices']],

      ['#find', [
        '回を探す', 'テーマのことば、登壇者、月や日付で絞り込めます。',
        '下の月の目次と、', '登壇者ごとの「出た日」', 'から探せます。',
        'テーマ', '登壇者', '月', 'すべて', ...monthNames,
        '日付', 'すべて', ...held.map((week) => monthDay(week.date)),
        `全${held.length}回`, '一覧を1月から見る', '結果を一覧で見る', '条件をすべて解除',
      ], ['#people', monthLinks[0]]],

      ['#timeline', [
        '水曜の朝を、1月から', '検索結果', '水曜の帯を読み飛ばす', ...monthNames,
        `塗り＝開催（${held.length}回）`, `輪郭＝お休み・未確認（${data.weeks.length - held.length}週）`,
        ...monthNames, '条件をすべて解除', ...monthNames,
      ], [monthLinks[0], ...data.weeks.map((week) => `#week-${week.date}`), ...monthLinks]],

      ['#voices', [
        '掛け合いで振り返る名場面', '公開した記事から、その回の掛け合いを、会話のまとまりのまま抜き出しました。', 'ひとことずつの名言は、上の', `「${data.year}年の名言集」`, 'にあります。',
        'AI要約', '引用元の各記事には、次の注記があります。', aiNotice,
      ], ['#quotes']],

      ['#people', [
        '今年、スピーカーに来てくれた人',
        'ありがとうございました。', host ? 'ホストを含めて' : '', `${people.length}名。`, '回数は、登壇者として記録された日の数です。',
      ], []],

      ['#closing', [
        '水曜の朝に話してくださった方、', '耳を傾けてくださった方、', '記事で立ち寄ってくださった方、', '今年もありがとうございました。',
        '覚えている回があれば、', `#${siteName}`, 'で教えてください。', 'もう一度、回を探す', `${data.year}年の記事一覧`,
      ], [`https://x.com/search?q=${encodeURIComponent(`#${siteName}`)}`, '#find', list]],

      ['#data-notes', [
        'このページの読み方',
        '記事からの引用について', '引用元の各記事には、次の注記があります。', aiNotice,
        'このページについて', 'このページの構成と地の文は、公開した記事とXの集計値をもとに、AIを使って作っています。',
        '集計について',
        '対象', `${term}の水曜、${data.weeks.length}週。`,
        '取得', `${range}にXから取得した値です。`, countedApart ? 'コメント数の例外は、下の「コメントが多かった回」に書いています。' : '',
        '延べ', '各回の値の合計です。同じ人が別の回を聴けば、その回ごとに数えます。',
        '聴いてくれた数', 'Xが返す参加人数の値を、そのまま使っています。',
        gaps.length > 0 ? `ライブとリプレイの合計とほぼ一致し、${gaps.length}回だけ、${gapRange}の差があります。` : 'ライブとリプレイの合計と一致します。',
        'リプレイ', '取得したあとも増えます。', '人数か回数か確かめられていないため、単位を付けていません。',
        '話した時間', '各回の開始から終了までの長さの合計です。', '1分に満たない分は切り捨てています。',
        '順位', '値の大きい順です。', '同じ値の回は同じ順位にし、「ちがう角度で見ると」は5位まで、ほかは10位までの回をすべて載せています。',
        '大きなカードに出した回（聴いてくれた数は1位から3位まで、ほかは1位）は、一覧では省いています。', '一覧の棒は、1位の値を端までとした長さです。', '比率は、四捨五入する前の値で比べています。',
        'あとから伸びた回', 'リプレイの値を、ライブで聴いた人数で割った値の順です。', '小数第1位までに四捨五入しています。',
        'その場で聴かれた回', 'ライブで聴いた人数が、聴いてくれた数に占める割合の順です。', '小数点以下を四捨五入しています。',
        'にぎやかだった回', '登壇者の数の順です。',
        'コメントが多かった回', '各回のスペースを共有した投稿についた、リプライと引用の数の合計の順です。', 'いいねとリポストは含みません。',
        `${held.length}回の合計は、リプライ${formatCount(replies)}件＋引用${formatCount(quotes)}件＝${formatCount(replies + quotes)}件です。`,
        `${countedRange}に取得した値です。`, ...countedLate,
        '登壇者', 'Xにホスト・共同ホスト・スピーカーとして記録された方です。', 'カードの「話した人」も同じです。',
        '4月22日', '部屋を作り直したため、作り直した部屋だけの値です。',
        '5月20日', '途中で部屋を作り直して再開したため、再開した部屋だけの値です。',
        '開催を確認できず', 'スペースも告知も見つからなかった週です。開かなかった、という意味ではありません。',
        `${data.year}年の記事一覧`, '朝会ダイジェストのトップ',
      ], [list, `${base}/`]],
    ],

    /** 画面や読み上げに出る属性。[要素, 属性, ページに出る順の値の全部] */
    attributes: [
      ['.cover-nav', 'aria-label', ['振り返りの目次']],
      ['.picks time', 'datetime', picks.map(([date]) => date)],
      ['#totals', 'aria-label', ['一年の合計']],
      ['.total-value > a', 'aria-label', [`${people.length}人の一覧を見る`]],
      ['.band-months', 'aria-label', [`${data.year}年の水曜`]],
      ['.mark', 'aria-label', data.weeks.map(weekName)],
      ['.mark', 'title', data.weeks.map(weekName)],
      // ランキングのタブ。JS が動くまでは隠しておき、2つとも縦に並べて見せる。
      ['.rank-tabs', 'role', ['tablist']],
      ['.rank-tabs', 'aria-label', ['ランキングの数字を選ぶ']],
      ['.rank-tabs', 'hidden', ['']],
      ['.rank-tabs > button', 'role', ['tab', 'tab']],
      ['.rank-tabs > button', 'aria-controls', ['ranking-live', 'ranking-replay']],
      ['.rank-tabs > button', 'aria-selected', ['true', 'false']],
      ['.rank-tabs > button', 'tabindex', ['0', '-1']],
      ['input', 'type', ['text', 'text']],
      ['#find-jump', 'type', ['submit']],
      ['#find-person', 'placeholder', ['お名前か @ハンドル']],
      ['#find-word', 'placeholder', ['例：採用']],
      ['#find-people option', 'value', people.map(personLabel)],
      ['#find-month option', 'value', ['', ...months.map(String)]],
      ['#find-date option', 'value', ['', ...held.map((week) => week.date)]],
      ['.month-nav', 'aria-label', ['月の目次']],
      ['.week', 'data-people', held.map((week) => people.filter((person) => person.dates.includes(week.date)).map(personLabel).join('\n'))],
      ['.voice .voice-more a', 'aria-label', quoted.map((date) => `${monthDay(date)}の回の記事を読む`)],
      ['.saying .voice-more a', 'aria-label', said.map((date) => `${monthDay(date)}の回の記事を読む`)],
      ['#closing', 'aria-label', ['お礼']],
    ],

    /** 画面に文を出さない属性と、それを使ってよい要素。ここと attributes に無い使い方は止まる。 */
    structure: {
      id: '*', class: '*', href: 'a', target: 'a', rel: 'a',
      'aria-labelledby': 'section', datetime: 'time', for: 'label',
      name: 'input, select', type: 'button, script', src: 'script', list: '#find-person', autocomplete: '#find-form',
      hidden: '#find-form, #find-actions, #timeline-filter',
      role: '#find-status, #ai-note, #quotes-note', 'aria-live': '#find-status',
      'aria-hidden': '.cover-arrow, .cover-sun, .picks i, .week-go > span, .rank-go > span, .rank-bar, .first-go > span, .sunrise, .cup, .y-avatar, .confetti',
      style: '.mark, .confetti > i, .rank-bar',
      'data-clear': 'button', 'data-date': '.week', 'data-held': '.week', 'data-quote': '.voice, .saying, .greeting',
    },

    /** ほかのページに無い、外の読み込み。見出しと大きな数字の書体だけ。1文字でも違う URL は止まる。 */
    stylesheets: ['https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@800;900&family=Zen+Kaku+Gothic+New:wght@700;900&display=swap'],

    /** 特設で使う要素。 */
    elements: [
      'DIV', 'HEADER', 'SECTION', 'ARTICLE', 'NAV', 'H1', 'H2', 'H3', 'P', 'SPAN', 'SMALL', 'WBR', 'BR', 'A', 'I', 'TIME',
      'OL', 'UL', 'LI', 'DL', 'DT', 'DD', 'FIGURE', 'FIGCAPTION', 'BLOCKQUOTE', 'DETAILS', 'SUMMARY',
      'FORM', 'LABEL', 'INPUT', 'DATALIST', 'SELECT', 'OPTION', 'BUTTON', 'SCRIPT', 'NOSCRIPT',
      // 引用の **強調**（RichText）。
      'STRONG',
    ],

    /** 使ってよい場所の決まっている要素。閉じた折りたたみや、JS の無いときだけの表示に、見せるはずのものが入らないように。 */
    places: { details: '.people > li > details', summary: '.people > li > details > summary', noscript: '#find > noscript', datalist: '#find-form datalist' },

    /** スタイルの content で画面に出すもの。文字は出さない。 */
    cssContent: ['""'],

    /** スクリプトとスタイルの中の、日本語のひと続き。HTML に残る説明も含む。 */
    code: [
      '帯が灯るのは、この閲覧で最初に目に入った一度だけ。動きを減らす設定では何もしない。',
      '開いたあとで設定が変わっていることもあるので、灯す直前にもう一度見る。',
      '灯り終えたら外す。設定を切り替えたときに、もう一度灯らないように。',
      'タブにするのは', 'が動くときだけ。動かなければ、', 'つとも見出しつきで縦に並んだまま読める。',
      '直リンクで開いたときは、その数字のタブにする。',
      '﨑', '崎', '該当する開催回　', '回', '該当する回がありません',
    ],

    /** 特設のスクリプトに書いてある文字の全部（セレクター、イベント名、画面に出す文）。英数字だけの文も、ここに無ければ止まる。 */
    strings: [
      'band', 'yearly-2026-lit', '(prefers-reduced-motion: reduce)', 'IntersectionObserver', 'is-lighting', '1',
      'breakdown', '.rank-tabs', 'aria-selected', 'aria-controls', 'role', 'tabpanel', 'keydown', 'is-tabbed', '#',
      '/[\\u{E000}-\\u{F8FF}\\u{F0000}-\\u{FFFFD}\\u{100000}-\\u{10FFFD}]/', '', '/\\s+/', ' ', 'NFKC', '﨑', '崎', '/^@/',
      '#find-form', '#find-status', '#find-actions', '#find-jump', '#timeline-filter', '.month', '.week', 'held', '.week-theme', '\n',
      '.week:not([hidden])', '#timeline', 'is-filtered', '該当する開催回　', '回', '該当する回がありません', 'span', '[hidden]',
      'a[href], button, input, select, [tabindex]', 'input', 'submit', '[data-clear]', 'click', 'a[href^="#"]', 'hashchange', 'pageshow',
      '.closing', 'closing--fall', 'is-falling',
    ],
  };
}
