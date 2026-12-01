// data/months/*.json（kind: "measured"）を、図が使う月ごと・職種ごとの配列にする。
// ファイルが 1 つも無ければ null。呼び出し側は data/samples/charts.json（kind: "dummy"）に戻る。
// 投稿本文、投稿 ID、ハンドル、URL、個人名、会社名はここから先へ渡さない。
import { currentWeek, scoring } from './data';

export interface MeasuredJobSeries {
  id: string;
  indexB: Array<number | null>;
  volume: Array<number | null>;
}

export interface MeasuredWordSeries {
  term: string;
  weight: number;
  counts: number[];
}

export interface MeasuredMonths {
  kind: 'measured';
  label: '実測';
  note: string;
  months: string[];
  monthly: MeasuredJobSeries[];
  words: MeasuredWordSeries[];
}

interface MonthJob {
  id: string;
  status: string;
  indexB: number | null;
  volume: number | null;
}

interface MonthWord {
  term: string;
  count: number;
}

interface MonthFile {
  month: string;
  jobs: MonthJob[];
  words: MonthWord[];
}

const MONTH_ID = /^\d{4}-(?:0[1-9]|1[0-2])$/;

function fail(file: string, message: string): never {
  throw new Error(`${file}: ${message}`);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseMonthFile(value: unknown, file: string): MonthFile {
  if (!isRecord(value)) fail(file, 'オブジェクトにしてください');
  if (value.kind !== 'measured') fail(file, 'kind は "measured" にしてください（ダミーは data/samples/charts.json の "dummy"）');
  if (typeof value.month !== 'string' || !MONTH_ID.test(value.month)) fail(file, 'month は YYYY-MM にしてください');
  const base = file.slice(file.lastIndexOf('/') + 1).replace(/\.json$/, '');
  if (value.month !== base) fail(file, `ファイル名と month（${value.month}）が違います`);
  if (!Array.isArray(value.jobs)) fail(file, 'jobs は配列にしてください');
  if (!Array.isArray(value.words)) fail(file, 'words は配列にしてください');

  const jobRows = value.jobs;
  const wordRows = value.words;
  const seenJobs = new Set<string>();
  const jobs = jobRows.map((job: unknown, i: number): MonthJob => {
    if (!isRecord(job)) fail(file, `jobs[${i}] はオブジェクトにしてください`);
    if (typeof job.id !== 'string' || job.id === '') fail(file, `jobs[${i}].id がありません`);
    if (seenJobs.has(job.id)) fail(file, `jobs の id「${job.id}」が重複しています`);
    seenJobs.add(job.id);
    if (typeof job.status !== 'string' || job.status === '') fail(file, `jobs[${i}].status がありません`);
    // ok 以外（insufficient など）は、ファイルに数があっても使わない。数を作らない。
    if (job.status !== 'ok') return { id: job.id, status: job.status, indexB: null, volume: null };
    const indexB = finiteOrNull(job.indexB);
    const volume = finiteOrNull(job.volume);
    if (typeof indexB !== 'number' || typeof volume !== 'number') fail(file, `jobs[${i}]（${job.id}）は status が ok なのに indexB と volume が数値でありません`);
    if (indexB < 0 || indexB > 100) fail(file, `jobs[${i}]（${job.id}）の indexB は 0〜100 にしてください`);
    return { id: job.id, status: job.status, indexB, volume };
  });

  const seenWords = new Set<string>();
  const words = wordRows.map((word: unknown, i: number): MonthWord => {
    if (!isRecord(word)) fail(file, `words[${i}] はオブジェクトにしてください`);
    if (typeof word.term !== 'string' || word.term === '') fail(file, `words[${i}].term がありません`);
    if (seenWords.has(word.term)) fail(file, `words の term「${word.term}」が重複しています`);
    seenWords.add(word.term);
    if (typeof word.count !== 'number' || !Number.isInteger(word.count) || word.count < 0) fail(file, `words[${i}].count は 0 以上の整数にしてください`);
    return { term: word.term, count: word.count };
  });

  return { month: value.month, jobs, words };
}

/** 月次ファイルが無ければ null。あるときは検査して、図の配列にする。 */
export function loadMeasuredMonths(): MeasuredMonths | null {
  const modules = import.meta.glob<{ default: unknown }>('../../data/months/*.json', { eager: true });
  const entries = Object.entries(modules);
  if (entries.length === 0) return null;

  const files = entries
    .map(([path, mod]) => parseMonthFile(mod.default, path.replace(/^(\.\.\/)+/, '')))
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
  const months = files.map((file) => file.month);
  const dup = months.find((id, i) => months.indexOf(id) !== i);
  if (dup) fail('data/months', `月「${dup}」のファイルが重なっています`);

  const jobIds = currentWeek.jobs.map((job) => job.id);
  const monthly: MeasuredJobSeries[] = jobIds.map((id) => ({
    id,
    indexB: files.map((file) => file.jobs.find((job) => job.id === id)?.indexB ?? null),
    volume: files.map((file) => file.jobs.find((job) => job.id === id)?.volume ?? null),
  }));

  const weights = new Map<string, number>();
  scoring.lexicon.bands.forEach((band) => {
    band.terms.forEach((term) => {
      if (!weights.has(term)) weights.set(term, band.weight);
    });
  });

  const order: string[] = [];
  const counts = new Map<string, number[]>();
  files.forEach((file, k) => {
    file.words.forEach((word) => {
      const weight = weights.get(word.term);
      // 採点表に無い語は出さない。重みは採点表から引く（月次ファイルの値は使わない）。
      if (weight === undefined) return;
      let row = counts.get(word.term);
      if (!row) {
        row = Array(files.length).fill(0);
        counts.set(word.term, row);
        order.push(word.term);
      }
      row[k] = word.count;
    });
  });

  const note = 'data/months の実測です。status が ok でない職種の月は、ギュられ度とギュられ量を出していません。エンジニアの領域分けは月次データに無いため、サンプル（ダミー）のままです。';
  return {
    kind: 'measured',
    label: '実測',
    note,
    months,
    monthly,
    words: order.flatMap((term) => {
      const weight = weights.get(term);
      const row = counts.get(term);
      return weight === undefined || row === undefined ? [] : [{ term, weight, counts: row }];
    }),
  };
}
