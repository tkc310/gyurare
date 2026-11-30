// 図の別案（/patterns/）で使うデータの整形。観測図と同じ JSON を読み、値は変えない。
import { categoriesByStrength, currentWeek, ranking, trendFor } from './data';
import type { RankedJob, TrendPoint } from './data';
import { indexText, monthDay, signed } from './format';
import type { Category } from './schema';

/** 図の中の並び順。指数 B の高い順で、データ不足は最後（ランキングと同じ）。 */
export const jobs: RankedJob[] = ranking;
export const rankedJobs = ranking.filter((job) => job.rank !== null);
export const unrankedJobs = ranking.filter((job) => job.rank === null);

/** 1 職種あたりの分類件数（25）。 */
export const limit = currentWeek.sampling.limitPerJob;
/** 仕切りを正方形に並べるときの 1 辺（25 件なら 5）。 */
export const traySide = Math.ceil(Math.sqrt(limit));

/** 順位に入れた職種の、指数 B の最小と最大。図の説明文に使う。 */
export const rankedRange = {
  min: rankedJobs.length > 0 ? Math.min(...rankedJobs.map((job) => job.indexB)) : 0,
  max: rankedJobs.length > 0 ? Math.max(...rankedJobs.map((job) => job.indexB)) : 0,
};

/** 職種名を「／」のあとでだけ折れるように分ける。 */
export const nameParts = (name: string): string[] => name.split(/(?<=／)/);

/** 1 件ずつの分類。分類点の高い順に並べ、指数 B に入らない分類を最後に置く。 */
export function grainsOf(job: RankedJob): Category[] {
  return categoriesByStrength.flatMap((cat) => Array.from({ length: job.classified[cat.id] ?? 0 }, () => cat));
}

/** 内訳の読み上げ文。 */
export function breakdownText(job: RankedJob): string {
  const groups = categoriesByStrength.map((cat) => ({ cat, count: job.classified[cat.id] ?? 0 })).filter((group) => group.count > 0);
  return `${job.displayName}の ${job.classifiedCount} 件の内訳: ${groups.map((group) => `${group.cat.label} ${group.count} 件`).join('、')}`;
}

/** 分類点の表記。指数 B に入らない分類は点を付けない。 */
export const pointsText = (cat: Category): string => (cat.countedInIndexB ? (cat.points === 0 ? '0' : signed(cat.points)) : '粒なし。指数 B に入れない');

/** 小図の例に使う職種。順位がいちばん上の職種（無ければ先頭）。 */
export const exemplar: RankedJob = rankedJobs[0] ?? ranking[0]!;
/** 例の職種の週の系列。実測でない週の値は JSON のまま。 */
export const exemplarWeeks: TrendPoint[] = trendFor(exemplar.id);

export interface WeekRun {
  from: number;
  to: number;
  label: string;
}

/** 実測ではない週が続く区間。札の文言は JSON（week.label）から受け取る。 */
export function idleRuns(points: TrendPoint[]): WeekRun[] {
  const runs: WeekRun[] = [];
  points.forEach((point, i) => {
    if (point.kind === 'measured-sample') return;
    const last = runs.at(-1);
    if (last && last.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i, label: point.label });
  });
  return runs;
}

/** 週の系列の読み上げ文。 */
export function weeksText(points: TrendPoint[]): string {
  const idle = idleRuns(points).map((run) => `${monthDay(points[run.from]!.end)} から ${monthDay(points[run.to]!.end)} までの ${run.to - run.from + 1} 週は${run.label}（実測ではありません）`);
  const measured = points
    .filter((point) => point.kind === 'measured-sample')
    .map((point) => `${monthDay(point.end)} の週は${point.label}で、${point.value === null ? 'データ不足' : `恐怖度 ${indexText(point.value)}`}`);
  return [...idle, ...measured].join('。');
}
