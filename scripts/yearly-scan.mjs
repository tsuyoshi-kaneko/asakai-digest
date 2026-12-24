/**
 * 特設の検査で使う、テキストの読み取り: X の ID、集計の元データ、スタイルの規則、スクリプトの文字。
 */
import { parseSync } from 'vite';

/** 意味の決まった長い数字。足すときは X の ID でないことを確かめる。 */
const CONSTANTS = new Set(['9007199254740991', '9007199254740992', '2166136261', '2654435761']);
const isPowerOfTwo = (value) => value > 0n && (value & (value - 1n)) === 0n;
/** 時間（1日＝86400000 など）や桁の大きい丸い数、2のべき乗とその1つ手前。X の ID ではない。 */
const isConstant = (digits) => {
  const value = BigInt(digits);
  return CONSTANTS.has(digits) || /0{4}$/.test(digits) || isPowerOfTwo(value) || isPowerOfTwo(value + 1n);
};

export const longNumbers = (text) => text.match(/\d{7,}/g) ?? [];

/** 小数点より下と、CSS・SVG の色は ID ではない。X の ID は19桁まであるので、18桁以上は小数とみなさない。 */
const withoutFractions = ({ name, text }) => {
  const rest = text.replace(/(?<![A-Za-z_$)\]])\.\d{1,17}(?!\d)/g, ' ');
  return /\.(?:css|svg)$/.test(name) ? rest.replace(/#[0-9a-f]{3,8}\b/gi, ' ') : rest;
};

/** 特設だけのもの: 公開すると決めた値（allowed）と定数のほかの、7桁以上の数字を全部。 */
export const strangeNumbers = (file, allowed) =>
  longNumbers(withoutFractions(file)).filter((digits) => !allowed.has(digits) && !isConstant(digits));

/**
 * サイト共通のもの: 正当な数字も入るので、X の user ID の形で書かれたものだけ。
 * いまの ID は18〜19桁。古い ID は7〜10桁で、ほかの数字と見分けが付かないため、キーの名前が user ID のときだけ数える。
 * 投稿・スペース・画像の番号（URL の一部など）、長い16進、BigInt、小数は除く。
 */
export function userIds(text, allowed) {
  const rest = text
    .replace(/(?<![0-9a-z])[0-9a-f]{32,}(?![0-9a-z])/gi, (hex) => (/[a-f]/i.test(hex) ? ' ' : hex))
    .replace(/(?<=\d)\.\d+|(?<![\w$)\]])\.\d+/g, ' ')
    .replace(/(?:status(?:es)?|profile_images|media|lists|communities|events|spaces)\/\d+/gi, ' ')
    .replace(/(?:tweet|status|post|media|space|list|image)[-_]?(?:id)?(?:_?str)?["'`\\]*\s*[:=]\s*["'`\\]*\d+/gi, ' ');
  const modern = rest.match(/(?<!\d)\d{17,19}(?![\dn])/g) ?? [];
  const named = [...rest.matchAll(/(?:user|rest|author|creator|speaker|host)[-_]?ids?(?:_str)?["'`\\]*\s*[:=]\s*[[\s"'`\\]*(\d{7,10})(?!\d)/gi)].map(([, digits]) => digits);
  return [...modern, ...named].filter((digits) => !allowed.has(digits) && !isConstant(digits));
}

/** raw/ にしか出てこないキーに、値が付いているもの。「periscope」などの語が出てくるだけなら当たらない。 */
const RAW = /(?<![\w-])(?:rest_id|periscope_user_id|twitter_screen_name|total_live_listeners|total_replay_watched|user_results|user_refs_results|pending_admin_twitter_user_ids|audioSpace)(?:["'`\\]|&quot;|&#34;)*\s*[:=]\s*(?:["'`\\[{\d]|&quot;|&#34;)/;
/** 記事の書き方の印。特設だけのファイルにあれば、記事の原文が混ざっている。 */
const DIRECTIVE = /:::(?:narration|aside|hold|line)\b/;

/** published は、公開すると決めた文（テーマなど）。その中にある語は数えない。 */
export function rawData(text, published = [], own = true) {
  let rest = text;
  for (const words of published) {
    const escaped = words.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    // 引用符の書き方は、文字のところと属性のところで違う。
    const forms = ['"', '&quot;', '&#34;'].flatMap((double) => ["'", '&#39;'].map((single) => escaped.replaceAll('"', double).replaceAll("'", single)));
    for (const form of new Set([words, ...forms])) rest = rest.replaceAll(form, ' ');
  }
  return rest.match(RAW)?.[0] ?? (own ? rest.match(DIRECTIVE)?.[0] : undefined);
}

/**
 * スタイルの規則を、入れ子をほどいて { selector, body } にする。
 * 印刷だけ・動きの途中（@keyframes）・表示の始まりの一瞬（@starting-style）の指定は、画面の表示を決めないので除く。
 */
export function styleRules(css) {
  const rules = [];
  const stack = [];
  let text = '';
  const take = () => {
    const top = stack.at(-1);
    if (top) top.body += `${text};`;
    text = '';
  };
  for (const [part] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|[{};]|[^"'\\{};]+|["'\\]/gs)) {
    if (part === '{') {
      const prelude = text.trim();
      text = '';
      const parent = stack.at(-1);
      const at = prelude.startsWith('@');
      const skipped = parent?.skipped || /^@(?:-\w+-)?(?:keyframes|starting-style|font-face|property|page)|^@media\s+(?:only\s+)?print\b/i.test(prelude);
      const outer = parent?.selectors ?? [];
      const own = prelude.split(/,(?![^(]*\))/).map((item) => item.trim());
      const selectors = at ? outer : outer.length === 0 ? own
        : outer.flatMap((up) => own.map((item) => (item.includes('&') ? item.replaceAll('&', up) : `${up} ${item}`)));
      stack.push({ selectors, skipped, body: '' });
    } else if (part === '}') {
      take();
      const rule = stack.pop();
      if (rule && !rule.skipped) for (const selector of rule.selectors) rules.push({ selector, body: rule.body });
    } else if (part === ';') take();
    else text += part;
  }
  return rules;
}

/** スクリプトに書かれた文字（引用符、テンプレート、正規表現）の全部と、文字を組み立てて作る関数の名前。 */
export function scriptStrings(source, { module = true } = {}) {
  const { program, errors } = parseSync('script.js', source, { sourceType: module ? 'module' : 'script' });
  if (errors.length > 0) throw new Error(`スクリプトを読めません: ${errors[0].message}`);
  const strings = new Set();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (node.type === 'Literal' && typeof node.value === 'string') strings.add(node.value);
    if (node.type === 'Literal' && node.regex) strings.add(`/${node.regex.pattern}/`);
    if (node.type === 'TemplateElement') strings.add(node.value.cooked ?? node.value.raw);
    if (node.type === 'Identifier' && /^(?:fromCharCode|fromCodePoint|atob|eval|Function)$/.test(node.name)) strings.add(`${node.name}()`);
    // 分けて出力された、自分のサイトの部品の読み込み先（./name.hash.js）は、画面に出る文ではない。
    const local = /^(?:Import|Export)/.test(node.type) && node.type !== 'ImportExpression' && /^\.{0,2}\//.test(node.source?.value ?? '');
    for (const [key, value] of Object.entries(node)) if (!(local && key === 'source')) visit(value);
  };
  visit(program);
  return [...strings];
}
