import { defineConfig } from 'astro/config';

// 完全な静的サイト。HTML と画像だけを dist/ に出す。
// - CSS は各 HTML に埋め込む（src/layouts/Base.astro）。JavaScript は配信しない。
// - リンクは相対パスなので、base は設定しない。ルート配信でもサブパス配信でも同じ dist/ が動く。
// - 絶対 URL が要るときだけ、環境変数 SITE_ORIGIN と BASE_PATH を渡す（src/lib/site.ts）。
export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always', assets: 'assets' },
  devToolbar: { enabled: false },
});
