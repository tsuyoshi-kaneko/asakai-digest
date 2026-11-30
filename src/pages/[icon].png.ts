import type { APIRoute } from 'astro';
import sharp from 'sharp';
import mark from '../../public/favicon.svg?raw';

export function getStaticPaths() {
  return [
    { params: { icon: 'favicon-32' }, props: { size: 32 } },
    { params: { icon: 'apple-touch-icon' }, props: { size: 180 } },
    { params: { icon: 'icon-192' }, props: { size: 192 } },
    { params: { icon: 'icon-512' }, props: { size: 512 } },
  ];
}

export const GET: APIRoute = async ({ props }) => {
  const png = await sharp(Buffer.from(mark), { density: 576 })
    .resize(props.size, props.size).removeAlpha().png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
