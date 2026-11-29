/** Respect `base` so GitHub project pages still link correctly. */
export function path(to: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = to.startsWith('/') ? to : `/${to}`;
  if (base === '/') return normalized;
  return `${base.replace(/\/$/, '')}${normalized}`;
}
