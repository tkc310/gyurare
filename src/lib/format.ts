// 表示用の整形。日付は JSON の文字列をそのまま読み、実行環境のタイムゾーンに左右されないようにする。

const ZONE_LABELS: Record<string, string> = { 'Asia/Tokyo': 'JST' };

/** "2026-11-23T19:16:00+09:00" → "2026-11-23 19:16" */
export const dateTime = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/** "2026-11-23T19:16:00+09:00" → "11/23" */
export const monthDay = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** "2026-11-23T19:16:00+09:00" → "2026年11月23日" */
export const dateJa = (iso: string): string => `${iso.slice(0, 4)}年${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

export const zoneLabel = (timezone: string): string => ZONE_LABELS[timezone] ?? timezone;

/** 取得窓の日数（小数は四捨五入）。 */
export const spanDays = (start: string, end: string): number => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);

/** 件数から割合（整数 %）。分母が 0 なら 0。 */
export const percent = (count: number, total: number): number => (total > 0 ? Math.round((count / total) * 100) : 0);

/** 符号つきの数。0 は ±0、負はマイナス記号（U+2212）。 */
export function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '±0';
}

/** 指数は整数で見せる。小数が来たら 1 桁に丸める。 */
export const indexText = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** 3 桁区切り。 */
export const grouped = (value: number): string => value.toLocaleString('en-US');
