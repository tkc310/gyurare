// Astro の CLI を起動する。npm run dev / build / preview / check はここを通る。
// Astro の CLI は開発者向けの匿名テレメトリが既定で有効で、その処理の中で git も呼ぶ。
// このプロジェクトでは既定で止める。有効にしたいときは、ASTRO_TELEMETRY_DISABLED を空にして実行する。
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.ASTRO_TELEMETRY_DISABLED ??= '1';

const require = createRequire(import.meta.url);
const astroDir = dirname(require.resolve('astro/package.json'));
await import(pathToFileURL(join(astroDir, 'bin', 'astro.mjs')).href);
