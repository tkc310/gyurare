// data/ の JSON をビルド時に読み込み、検査し、画面で使う形に整える。実行時の取得はしない。
import scoringRaw from '../../data/scoring.json';
import { parseScoring, parseWeek } from './schema';
import type { Category, DummyWeek, MeasuredJob, MeasuredWeek, Week } from './schema';

const weekModules = import.meta.glob<{ default: unknown }>('../../data/weeks/*.json', { eager: true });

export const scoring = parseScoring(scoringRaw, 'data/scoring.json');

export const weeks: Week[] = Object.entries(weekModules)
  .map(([path, mod]) => parseWeek(mod.default, path.replace(/^(\.\.\/)+/, ''), scoring))
  .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));

{
  const ids = weeks.map((week) => week.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) throw new Error(`data/weeks: 週の id「${dup}」が重複しています`);
}

const measuredWeeks = weeks.filter((week): week is MeasuredWeek => week.kind === 'measured-sample');
const latest = measuredWeeks.at(-1);
if (!latest) throw new Error('data/weeks: kind が measured-sample の週が 1 つも無いため、画面を作れません');

/** 画面の「今週」。いちばん新しい実測週。 */
export const currentWeek: MeasuredWeek = latest;
/** 1 つ前の実測週。kind が dummy の週は前週比の根拠にしないので、ここには入らない。 */
export const previousMeasuredWeek: MeasuredWeek | undefined = measuredWeeks.at(-2);
export const dummyWeeks = weeks.filter((week): week is DummyWeek => week.kind === 'dummy');

export interface RankedJob extends MeasuredJob {
  /** 順位。データ不足は null。 */
  rank: number | null;
  /** 前週比（指数 B の差）。前週の実測が無い、またはどちらかがデータ不足なら null。 */
  delta: number | null;
}

function buildRanking(): RankedJob[] {
  const ranked = currentWeek.jobs.filter((job) => job.ranked).sort((a, b) => b.indexB - a.indexB);
  const unranked = currentWeek.jobs.filter((job) => !job.ranked);
  const withRank = ranked.map((job, i): RankedJob => {
    const sameAsPrev = i > 0 && ranked[i - 1]!.indexB === job.indexB;
    return { ...job, rank: sameAsPrev ? -1 : i + 1, delta: deltaFor(job) };
  });
  // 同点は同じ順位にそろえる。
  withRank.forEach((job, i) => {
    if (job.rank === -1) job.rank = withRank[i - 1]!.rank;
  });
  return [...withRank, ...unranked.map((job): RankedJob => ({ ...job, rank: null, delta: null }))];
}

function deltaFor(job: MeasuredJob): number | null {
  const before = previousMeasuredWeek?.jobs.find((item) => item.id === job.id);
  if (!before || !before.ranked || !job.ranked) return null;
  return job.indexB - before.indexB;
}

/** ランキング順（順位あり → データ不足）。 */
export const ranking: RankedJob[] = buildRanking();
export const rankedCount = ranking.filter((job) => job.rank !== null).length;
export const jobById = (id: string): RankedJob | undefined => ranking.find((job) => job.id === id);

function topBy(jobs: RankedJob[], value: (job: RankedJob) => number): RankedJob[] {
  if (jobs.length === 0) return [];
  const max = Math.max(...jobs.map(value));
  return jobs.filter((job) => value(job) === max);
}

/** ヒーローの「今週の測点」。事実の範囲だけを言う。 */
export const summary = {
  highest: topBy(ranking.filter((job) => job.rank !== null), (job) => job.indexB),
  mostExperience: topBy(ranking, (job) => job.experienceCount).filter((job) => job.experienceCount > 0),
  unranked: ranking.filter((job) => job.rank === null),
  mostHits: topBy(ranking, (job) => job.hits7d),
};

/** 分類の表示順。分類点の高い順に並べ、指数 B に入らない分類を最後に置く。 */
export const categoriesByStrength: Category[] = [
  ...scoring.categories.filter((cat) => cat.countedInIndexB).sort((a, b) => b.points - a.points),
  ...scoring.categories.filter((cat) => !cat.countedInIndexB),
];

export interface TrendPoint {
  weekId: string;
  end: string;
  kind: Week['kind'];
  label: string;
  /** 指数 B。その週にデータ不足なら null。 */
  value: number | null;
}

/** 推移グラフ用。dummy の週と実測の週を時系列に並べる。 */
export function trendFor(jobId: string): TrendPoint[] {
  return weeks.flatMap((week): TrendPoint[] => {
    const job = week.jobs.find((item) => item.id === jobId);
    if (!job) return [];
    const hidden = week.kind === 'measured-sample' && !job.ranked;
    return [{ weekId: week.id, end: week.end, kind: week.kind, label: week.label, value: hidden ? null : job.indexB }];
  });
}
