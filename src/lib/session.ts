/** 第◯回の表示。検証済みの回数がある記事だけに出す。無ければ undefined。 */
export function sessionLabel(session: number | undefined): string | undefined {
  if (session === undefined) return undefined;
  if (!Number.isInteger(session) || session <= 0) return undefined;
  return `第${session}回`;
}
