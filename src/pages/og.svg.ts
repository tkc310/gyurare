// dist/og.svg を出力する。同梱データから毎回作るので、地形図と食い違わない。
import type { APIRoute } from 'astro';
import { buildOgSvg } from '../lib/og';

export const GET: APIRoute = () => new Response(buildOgSvg(), { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
