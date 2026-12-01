// Astro の CLI を起動する。npm run dev / build / preview / check はここを通る。
// Astro の CLI は開発者向けの匿名テレメトリが既定で有効で、その処理の中で git も呼ぶ。
// このプロジェクトでは既定で止める。有効にしたいときは、ASTRO_TELEMETRY_DISABLED を空にして実行する。
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.ASTRO_TELEMETRY_DISABLED ??= '1';

// 公開先。OGP 画像や canonical は完全な URL でないと SNS が読めないので、本番のビルドでは必ず渡す。
// 別の場所に出すときは、環境変数 SITE_ORIGIN で上書きする（空にすると相対パスのまま）。
const PUBLIC_ORIGIN = 'https://gyurare.solt310.workers.dev';
if (process.argv[2] === 'build') process.env.SITE_ORIGIN ??= PUBLIC_ORIGIN;

const require = createRequire(import.meta.url);
const astroDir = dirname(require.resolve('astro/package.json'));
await import(pathToFileURL(join(astroDir, 'bin', 'astro.mjs')).href);
