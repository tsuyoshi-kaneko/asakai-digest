/**
 * Background image behind the site title on the index (preview test).
 *
 * Switch here. There is no switch in the UI.
 *   'morning-wall' — morning light and a window's shadow on a plaster wall
 *   'misty-dawn'   — far hills in fog, a sky that is almost paper
 *   'washi'        — the texture of washi, nothing else
 *   'none'         — the plain paper hero, as before
 *
 * For preview builds only, HERO_BACKGROUND=<name> overrides this at build time.
 */
export const heroBackgrounds = ['morning-wall', 'misty-dawn', 'washi'] as const;
export type HeroBackground = (typeof heroBackgrounds)[number] | 'none';

export const heroBackground: HeroBackground = 'morning-wall';

export function resolveHeroBackground(override: string | undefined): HeroBackground {
  if (override === 'none') return 'none';
  return (heroBackgrounds as readonly string[]).includes(override ?? '')
    ? (override as HeroBackground)
    : heroBackground;
}
