// dist/sitemap.xml を出力する。検索に載せるページ（図表、算出方法）だけを並べる。404 は入れない。
// 絶対 URL が要るので、公開先（SITE_ORIGIN）が無いビルドでは中身を空にする。
import type { APIRoute } from 'astro';
import { absoluteUrl } from '../lib/site';

const PAGES = ['', 'method/'];

export const GET: APIRoute = () => {
  const urls = PAGES.map((path) => absoluteUrl(path)).filter((url): url is string => url !== null);
  const body = urls.map((url) => `  <url><loc>${url}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
