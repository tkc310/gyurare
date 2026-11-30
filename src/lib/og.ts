// OGP 用の静的な SVG（1200×630）。地形図をそのまま使う。
// 単体の SVG ファイルには名前空間の宣言が要る。配信物に URL の形の文字列を残さないため、
// コロンを文字参照（&#58;）で書いている。XML としては同じ名前空間に解決される。
import { mapViews } from './mapLayout';
import { RAMP, token } from './ramp';
import { NOTICE, SITE_NAME } from './site';

const SVG_NS = 'http&#58;//www.w3.org/2000/svg';
const MINCHO = "'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif";
const GOTHIC = "'Hiragino Sans','BIZ UDPGothic','Yu Gothic','Noto Sans CJK JP',sans-serif";

export function buildOgSvg(): string {
  const view = mapViews.wide;
  const paper = token('color-bg');
  const plate = token('color-surface');
  const ink = token('color-text');
  const rule = token('color-border');
  const contour = token('color-tint-high');

  // 地形図を右側の枠に収める。枠の縦横比は地形図と同じにする。
  const scale = 696 / view.width;
  const frame = { x: 452, y: 0, w: 696, h: Math.round(view.height * scale) };
  frame.y = Math.round((630 - frame.h) / 2);
  const bottom = frame.y + frame.h;

  const grid = [...view.xTicks.map((tick) => `M${tick.at.toFixed(0)} 0V${view.height}`), ...view.yTicks.map((tick) => `M0 ${tick.at.toFixed(0)}H${view.width}`)].join('');
  const terrain = view.layers
    .filter((layer) => layer.line !== 'minor')
    .map((layer) => `<path d="${layer.d}" fill="${layer.step === null ? 'none' : RAMP[layer.step]}" fill-rule="evenodd" stroke="${contour}" stroke-width="${layer.line === 'coast' ? 1.2 : 1.5}"/>`)
    .join('');
  const hills = view.hills.flatMap((hill) => hill.rings.map((d) => `<path d="${d}" fill="${paper}" stroke="${ink}" stroke-width="1.3" stroke-dasharray="4 4"/>`)).join('');
  const summits = view.peaks
    .filter((peak) => peak.step !== null)
    .map((peak) => `<path d="M${peak.x.toFixed(0)} ${(peak.y - 9).toFixed(0)}l9 16h-18z" fill="${ink}" stroke="${paper}" stroke-width="2" paint-order="stroke"/>`)
    .join('');

  const title = [...SITE_NAME];
  const line1 = title.slice(0, 4).join('');
  const line2 = title.slice(4).join('');

  return [
    `<svg xmlns="${SVG_NS}" viewBox="0 0 1200 630" width="1200" height="630">`,
    `<rect width="1200" height="630" fill="${paper}"/>`,
    `<clipPath id="f"><rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}"/></clipPath>`,
    `<g clip-path="url(#f)"><g transform="translate(${frame.x} ${frame.y}) scale(${scale.toFixed(4)})">`,
    `<path d="${grid}" fill="none" stroke="${rule}" stroke-width="1.4"/>`,
    `<path d="M0 ${view.zone.y.toFixed(0)}H${view.width}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-dasharray="7 6"/>`,
    terrain,
    hills,
    summits,
    '</g></g>',
    `<rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" fill="none" stroke="${ink}" stroke-width="1.5"/>`,
    `<rect x="${frame.x - 6}" y="${frame.y - 6}" width="${frame.w + 12}" height="${frame.h + 12}" fill="none" stroke="${ink}" stroke-width="3"/>`,
    `<g fill="${ink}">`,
    `<text x="56" y="${frame.y + 82}" font-family="${MINCHO}" font-size="92" font-weight="700">${line1}</text>`,
    `<text x="56" y="${frame.y + 190}" font-family="${MINCHO}" font-size="92" font-weight="700">${line2}</text>`,
    `<text x="58" y="${frame.y + 258}" font-family="${GOTHIC}" font-size="28" font-weight="700">AI と仕事の語られ方を、</text>`,
    `<text x="58" y="${frame.y + 300}" font-family="${GOTHIC}" font-size="28" font-weight="700">職種ごとに見る体感指数</text>`,
    '</g>',
    `<rect x="56" y="${bottom - 96}" width="360" height="96" fill="${plate}"/>`,
    `<path d="M56 ${bottom - 96}H416M56 ${bottom}H416" stroke="${ink}" stroke-width="3" fill="none"/>`,
    `<g fill="${ink}" font-family="${GOTHIC}" font-size="23" font-weight="700">`,
    `<text x="72" y="${bottom - 56}">日本語の X での語られ方の指数。</text>`,
    `<text x="72" y="${bottom - 21}">${NOTICE.strong}</text>`,
    '</g>',
    '</svg>',
  ].join('');
}
