/** Respect `base` so GitHub project pages still link correctly. */
export function path(to: string): string {
  const base = import.meta.env.BASE_URL || '/';
  let normalized = to.startsWith('/') ? to : `/${to}`;
  const isFile = /\.[a-z0-9]+$/i.test(normalized);
  if (!isFile && !normalized.endsWith('/')) normalized = `${normalized}/`;
  if (base === '/' || base === '') return normalized;
  const prefix = base.endsWith('/') ? base.slice(0, -1) : base;
  return normalized === '/' ? `${prefix}/` : `${prefix}${normalized}`;
}
