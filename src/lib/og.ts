// OGP 用の静的な SVG（1200×630）。黒地に琥珀の極太明朝、赤い注意の帯、右にギュられ分布（最新月）を置く。
// 単体の SVG ファイルには名前空間の宣言が要る。配信物に URL の形の文字列を残さないため、
// コロンを文字参照（&#58;）で書いている。XML としては同じ名前空間に解決される。
// PNG にするときは、作者の手元の書体で描かれる（scripts/make-og.mjs）。Noto Serif JP Black を入れておくこと。
import { cross, jobs, lastMonth, sample, sourceKind, spotLeft, spotTop, spotsByMonth } from './charts';
import { NOTICE, SITE_NAME } from './site';

const SVG_NS = 'http&#58;//www.w3.org/2000/svg';
const MINCHO = "'Noto Serif JP','Hiragino Mincho ProN','Yu Mincho',serif";
const GOTHIC = "'Hiragino Sans','BIZ UDPGothic','Noto Sans CJK JP','IPAGothic',sans-serif";

// 画面と同じ色（src/styles/tokens.css、src/styles/charts/all.css）。
const BLACK = '#000000';
const AMBER = '#F0A828';
const RED = '#F00000';
const DEEP = '#B02028';
const WHITE = '#F3F1EA';
const MUTED = '#A9A8A1';
const LINE = '#262624';
const SERIES = ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'];

const r = (n: number): string => n.toFixed(1);

export function buildOgSvg(): string {
  // 右側の分布。枠は 470×270（注意の帯の上に収める）。
  const box = { x: 700, y: 170, w: 446, h: 258 };
  const px = (left: number): number => box.x + (left / 100) * box.w;
  const py = (top: number): number => box.y + (top / 100) * box.h;
  const cx = cross ? px(spotLeft(cross.volume)) : box.x + box.w / 2;
  const cy = cross ? py(spotTop(cross.level)) : box.y + box.h / 2;
  const dots = jobs
    .map((job, j) => {
      const spot = spotsByMonth[lastMonth.k]![j];
      if (!spot) return '';
      return `<circle cx="${r(px(spot.left))}" cy="${r(py(spot.top))}" r="11" fill="${SERIES[j % SERIES.length]}" stroke="${BLACK}" stroke-width="4"/>`;
    })
    .join('');

  // 上端の縞。琥珀と黒を 45 度で。
  const stripes = Array.from({ length: 40 }, (_, i) => `<path d="M${i * 48 - 24} 28L${i * 48 + 4} 0H${i * 48 + 28}L${i * 48} 28Z"/>`).join('');

  return [
    `<svg xmlns="${SVG_NS}" viewBox="0 0 1200 630" width="1200" height="630">`,
    `<rect width="1200" height="630" fill="${BLACK}"/>`,
    `<g fill="${AMBER}">${stripes}</g>`,
    `<rect y="28" width="1200" height="4" fill="${DEEP}"/>`,
    `<text x="56" y="88" fill="${AMBER}" font-family="${GOTHIC}" font-size="22" font-weight="700" letter-spacing="4">SINGULARITY DYNAMICS</text>`,
    `<path d="M56 106H620" stroke="${AMBER}" stroke-width="2"/>`,
    `<text x="52" y="240" fill="${AMBER}" font-family="${MINCHO}" font-size="104" font-weight="900">${SITE_NAME}</text>`,
    `<rect x="56" y="292" width="336" height="48" fill="${AMBER}"/>`,
    `<text x="72" y="327" fill="${BLACK}" font-family="${MINCHO}" font-size="30" font-weight="900">AI 失職の推移を分析</text>`,
    `<text x="56" y="392" fill="${WHITE}" font-family="${GOTHIC}" font-size="28" font-weight="700">X の日本語投稿を、職種別に分析する</text>`,
    // 赤い注意の帯。
    `<rect y="452" width="1200" height="78" fill="${RED}"/>`,
    `<rect x="56" y="470" width="92" height="42" fill="${AMBER}"/>`,
    `<text x="70" y="502" fill="${BLACK}" font-family="${MINCHO}" font-size="28" font-weight="900">注意</text>`,
    `<text x="166" y="503" fill="${BLACK}" font-family="${MINCHO}" font-size="30" font-weight="900">${NOTICE.strong}</text>`,
    // 分布。
    `<path d="M${box.x} ${box.y}H${box.x + box.w}V${box.y + box.h}H${box.x}Z" fill="none" stroke="${LINE}" stroke-width="2"/>`,
    cross ? `<path d="M${r(cx)} ${box.y}V${box.y + box.h}M${box.x} ${r(cy)}H${box.x + box.w}" stroke="${AMBER}" stroke-width="2"/>` : '',
    dots,
    `<text x="${box.x}" y="${box.y - 14}" fill="${MUTED}" font-family="${GOTHIC}" font-size="18" font-weight="700">${sourceKind === 'measured' ? `ギュられ分布 ${lastMonth.text}（実測${cross ? '' : '・データ不足'}）` : `ギュられ分布 ${lastMonth.text}（${sample.label}）`}</text>`,
    `<text x="56" y="590" fill="${MUTED}" font-family="${GOTHIC}" font-size="20" font-weight="700">${sourceKind === 'measured' ? '月次の推移と分布は実測です。データ不足の職種は数値を出していません。' : `図の値はすべて${sample.label}です。実測ではありません。`}</text>`,
    '</svg>',
  ].join('');
}
