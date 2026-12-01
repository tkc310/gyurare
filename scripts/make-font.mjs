// 見出し用の極太明朝（Noto Serif JP Black、SIL Open Font License 1.1）を、このサイトで使う文字だけに絞って同梱する。
// 作者の手元で実行する補助スクリプト。画面の文言やデータの語を変えたら、もう一度実行する。
//   npm run font
// 入力: src/ と data/ にある文字。出力: public/fonts/display-<n>.<ハッシュ>.woff2 と src/styles/fonts.css。
// 取得先は Google Fonts（text= で文字を指定すると、その文字だけの woff2 を返す）。サイトの実行時には、外部へ何も取りに行かない。
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const FAMILY = 'Noto Serif JP';
const WEIGHT = 900;
const CHUNK = 180;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (/\.(astro|ts|json)$/.test(entry.name)) out.push(path);
  }
  return out;
}

const chars = new Set('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,:;/+-−=()%');
for (const file of [...(await walk(join(root, 'src'))), ...(await walk(join(root, 'data')))]) {
  for (const ch of await readFile(file, 'utf8')) if (ch.codePointAt(0) > 0x20) chars.add(ch);
}
const list = [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));

const outDir = join(root, 'public/fonts');
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

let css = `/* 見出し用の極太明朝。${FAMILY} ${WEIGHT}（SIL Open Font License 1.1）を、サイトで使う ${list.length} 字に絞ったもの。scripts/make-font.mjs が書き出す。手で直さない。 */\n`;
for (let i = 0; i * CHUNK < list.length; i += 1) {
  const part = list.slice(i * CHUNK, (i + 1) * CHUNK);
  const api = `https://fonts.googleapis.com/css2?family=${FAMILY.replace(/ /g, '+')}:wght@${WEIGHT}&text=${encodeURIComponent(part.join(''))}`;
  const sheet = await (await fetch(api, { headers: { 'User-Agent': UA } })).text();
  const url = sheet.match(/url\((https:[^)]+)\)\s*format\('woff2'\)/)?.[1];
  if (!url) throw new Error(`woff2 の URL が見つかりません（${i} 番目）:\n${sheet.slice(0, 300)}`);
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  // ファイル名に中身のハッシュを入れる。中身が変われば名前も変わるので、長いキャッシュを付けられる（public/_headers）。
  const name = `display-${i}.${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.woff2`;
  await writeFile(join(outDir, name), bytes);
  const range = part.map((ch) => `U+${ch.codePointAt(0).toString(16)}`).join(',');
  css += `@font-face{font-family:"Kansoku Mincho";font-style:normal;font-weight:900;font-display:swap;src:url(__ROOT__fonts/${name}) format("woff2");unicode-range:${range}}\n`;
  console.log(`${name}  ${part.length} 字  ${(bytes.length / 1024).toFixed(0)} KB`);
}
await writeFile(join(root, 'src/styles/fonts.css'), css);
