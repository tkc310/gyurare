// サイトの共通情報と、相対パスの組み立て。
// 公開ファイルに origin を書かないため、絶対 URL が要るときだけビルド時の環境変数で渡す。

export const SITE_NAME = 'ギュられマップ';
export const SITE_TAGLINE = 'AI に仕事を奪われる不安の語られ方を、職種ごとの「ギュられ度」で見る';
/** 全ページの最上部に出す注意書き。後半を強調する。 */
export const NOTICE = {
  lead: 'これは日本語の X における語られ方の指数です。',
  strong: '失業者数や失業率ではありません。',
} as const;

const env = (name: string): string => (process.env[name] ?? '').trim();

function readOrigin(): string {
  const value = env('SITE_ORIGIN').replace(/\/+$/, '');
  if (value === '') return '';
  if (!/^https?:\/\/[^/\s]+$/.test(value)) {
    throw new Error('SITE_ORIGIN はスキームとホストだけにしてください（パスは BASE_PATH へ）');
  }
  return value;
}

function readBasePath(): string {
  const value = env('BASE_PATH');
  if (value === '' || value === '/') return '/';
  return `/${value.replace(/^\/+|\/+$/g, '')}/`;
}

/** 例: 公開先のスキームとホスト。未設定なら空文字。 */
export const SITE_ORIGIN = readOrigin();
/** サブパス配信のときの土台。未設定なら "/"。404 ページと絶対 URL にだけ使う。 */
export const BASE_PATH = readBasePath();

/** ページの深さから、サイトの根への相対パスを作る。"/" → "./"、"/jobs/writer/" → "../../" */
export function rootFrom(pathname: string): string {
  const depth = pathname.split('/').filter(Boolean).length;
  return depth === 0 ? './' : '../'.repeat(depth);
}

/** SITE_ORIGIN があるときだけ絶対 URL を返す。無ければ null。 */
export function absoluteUrl(path: string): string | null {
  if (SITE_ORIGIN === '') return null;
  return `${SITE_ORIGIN}${BASE_PATH}${path.replace(/^\/+/, '')}`;
}
