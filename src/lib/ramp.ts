// 段彩（10 点ごとの色）を、tokens.css の 3 つのアンカーから作る。
// 補間は OKLab の直線。ブラウザの color-mix に頼らず、ビルド時に決める。
import tokensCss from '../styles/tokens.css?raw';

type Rgb = [number, number, number];
type Lab = [number, number, number];

/** tokens.css から色のトークンを読む。 */
export function token(name: string): string {
  const match = tokensCss.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match?.[1]) throw new Error(`tokens.css に --${name} がありません`);
  return match[1];
}

const toLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const toGamma = (c: number): number => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

function parseHex(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const formatHex = (rgb: Rgb): string => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

function toOklab([r, g, b]: Rgb): Lab {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function mix(from: string, to: string, t: number): string {
  const a = toOklab(parseHex(from));
  const b = toOklab(parseHex(to));
  return formatHex(fromOklab([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]));
}

const luminance = (hex: string): number => {
  const [r, g, b] = parseHex(hex).map(toLinear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 段の数。0〜100 を 10 点ごとに。 */
export const STEPS = 10;

const low = token('color-tint-low');
const mid = token('color-tint-mid');
const high = token('color-tint-high');

// 0〜40 は低地の緑から中腹の橙へ等間隔。
const LOWER_STOPS = [0, 0.25, 0.5, 0.75, 1];
// 50〜90 は中腹の橙から高地の褐へ。50 台と 60 台の間で明度を大きく落とす。
// 墨の文字でも用紙色の文字でも 4.5:1 を割る明度帯があり、段彩がそこを踏まないようにするため。
const UPPER_STOPS = [0.2, 0.56, 0.7, 0.85, 1];

/** 段彩の 10 色。添字 0 が 0〜10、9 が 90〜100。 */
export const RAMP: string[] = [...LOWER_STOPS.map((t) => mix(low, mid, t)), ...UPPER_STOPS.map((t) => mix(mid, high, t))];

/** 指数（0〜100）が入る段。100 は最上段に入れる。 */
export const stepOf = (value: number): number => Math.min(STEPS - 1, Math.max(0, Math.floor(value / 10)));

/** 段の上に載せる文字色のトークン名。暗い段では用紙色に切り替える。 */
export const INK_ON_STEP: Array<'text' | 'bg'> = RAMP.map((hex) =>
  contrast(token('color-text'), hex) >= contrast(token('color-bg'), hex) ? 'text' : 'bg',
);

// コントラストの床。段の上の文字が 4.5:1 を割る配色になったら、ビルドを止める。
RAMP.forEach((hex, i) => {
  const ink = token(INK_ON_STEP[i] === 'text' ? 'color-text' : 'color-bg');
  const ratio = contrast(ink, hex);
  if (ratio < 4.5) throw new Error(`段彩 ${i * 10}〜${i * 10 + 10} の上の文字が ${ratio.toFixed(2)}:1 で、4.5:1 を割っています`);
});

/** :root に流し込む宣言。--tint-0 〜 --tint-9。 */
export const rampCss = `:root{${RAMP.map((hex, i) => `--tint-${i}:${hex}`).join(';')}}`;
