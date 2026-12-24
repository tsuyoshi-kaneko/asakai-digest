/** 特設ページ /2026/ の設定。切り替えはここだけで行う。 */

/**
 * 「外してほしい」と言われた方の X ハンドル（@ なし）。
 * 名簿・アイコン・出た日・検索・埋め込みデータと、その方のセリフを含むカードから外れる。
 * 年表のテーマと回の数字は変わらない。記事ページには影響しない。
 */
export const hiddenHandles: string[] = [];

/**
 * 締めの帯の紙片。
 *   'static' — 静止した紙片を少し置く
 *   'fall'   — 帯が画面に入ったときに一度だけ舞う（動きを減らす設定では静止のまま）
 * プレビューのビルドだけ YEARLY_CONFETTI=fall で上書きできる。
 */
export type ClosingConfetti = 'static' | 'fall';
export const closingConfetti: ClosingConfetti = 'static';

/** トップページの一行案内を出す最後の日（日本時間）。 */
export const noticeUntil = '2027-01-31';
