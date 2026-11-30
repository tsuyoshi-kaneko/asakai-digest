import type { InferGetStaticPropsType } from 'astro';
import { getDigests } from '../../lib/digests';
import { renderCard } from '../../lib/og';

export async function getStaticPaths() {
  return (await getDigests()).map(({ id, data: { title, date, session } }) => ({
    params: { slug: id },
    props: { title, date, session },
  }));
}

export const GET = ({ props }: { props: InferGetStaticPropsType<typeof getStaticPaths> }) =>
  renderCard(props);
