// OGP と favicon の PNG を作り直す（作者の手元で実行する補助スクリプト）。
//   npm run build && npm run og && npm run build
// 入力: dist/og.svg（ビルドが同梱データから出力）と public/favicon.svg。
// 出力: public/og.png、public/favicon.png、public/apple-touch-icon.png。
// PNG の文字は実行したマシンの書体で描かれる。日本語の明朝体とゴシック体が入った環境で実行すること。
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root));
const out = (path) => new URL(path, root).pathname;

let ogSvg;
try {
  ogSvg = await read('dist/og.svg');
} catch {
  console.error('dist/og.svg がありません。先に npm run build を実行してください。');
  process.exit(1);
}

await sharp(ogSvg, { density: 96 }).resize(1200, 630).png({ compressionLevel: 9, palette: true, colors: 128 }).toFile(out('public/og.png'));

const favicon = await read('public/favicon.svg');
await sharp(favicon, { density: 300 }).resize(48, 48).png({ compressionLevel: 9 }).toFile(out('public/favicon.png'));

// ホーム画面用のアイコンは、用紙色の地に余白を付ける。
const paper = '#F7F7F4';
const mark = await sharp(favicon, { density: 600 }).resize(132, 132).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 4, background: paper } })
  .composite([{ input: mark, gravity: 'centre' }])
  .flatten({ background: paper })
  .png({ compressionLevel: 9 })
  .toFile(out('public/apple-touch-icon.png'));

console.log('public/og.png, public/favicon.png, public/apple-touch-icon.png を書き出しました。');
