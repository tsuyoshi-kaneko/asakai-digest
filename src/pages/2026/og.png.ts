import { readFileSync } from 'node:fs';

// 以前の共有URLにも、標準のPNGを再圧縮せず返す。
export const GET = () =>
  new Response(new Uint8Array(readFileSync('public/2026/og-replay.png')), { headers: { 'Content-Type': 'image/png' } });
