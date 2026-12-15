// data/raw（分類済みの取得結果）から、月次の集計 data/months/<YYYY-MM>.json を作る。
//   npm run months
// 書き出すのは、その月の全日・全職種・全時間帯のマスが ledger.json で done になった月だけ（取得の途中の月は書かない）。
// 途中の月を書くと、件数の合計であるギュられ量が少なく出て、月どうしを比べられなくなるため。
// 職種の status は、関連件数が collection.json の targets.minRelatedPerMonth 以上なら ok、届かなければ insufficient。
// 投稿本文、投稿 ID、ハンドル、URL は raw にも無く、ここからも出さない。
import { readFile, readdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const exists = async (path) => readFile(new URL(path, root)).then(() => true, () => false);

// 端数の .5 は偶数の側へ丸める（2026-11 の最初の集計と同じ丸め方）。
const roundTo = (digits) => (x) => {
  const f = 10 ** digits;
  const y = x * f;
  const lo = Math.floor(y);
  const r = y - lo === 0.5 ? (lo % 2 === 0 ? lo : lo + 1) : Math.round(y);
  return r / f;
};
const round1 = roundTo(1);
const round3 = roundTo(3);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** 月の日付（YYYY-MM-DD）の一覧。 */
export function daysOf(month) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** 語ごとの重み。同じ語が複数の段にあるときは、先に出た段の重み。 */
export function weightsOf(scoring) {
  const weights = new Map();
  for (const band of scoring.lexicon.bands) for (const term of band.terms) if (!weights.has(term)) weights.set(term, band.weight);
  return weights;
}

/**
 * 1 職種の 1 か月分。posts は raw の posts を全日分つないだもの。
 * ギュられ度（indexB）= 関連投稿（宣伝・無関係を除く）の点数の平均 × 10。指数 A は宣伝・無関係も 0 点として入れた平均 × 10。
 * ギュられ量（volume）= 投稿ごとに、含む語の重みを 1 語 1 回ずつ足した合計。
 */
export function aggregateJob({ id, posts, cellsDone, cellsTotal, weights, minRelated, multiplier }) {
  const related = posts.filter((post) => post.cat !== 'promoUnrelated');
  const scores = related.map((post) => post.score * multiplier);
  const indexB = related.length > 0 ? mean(scores) : null;
  const sd = related.length > 1 ? Math.sqrt(scores.reduce((acc, x) => acc + (x - indexB) ** 2, 0) / (related.length - 1)) : null;
  const half = sd === null ? null : (1.96 * sd) / Math.sqrt(related.length);
  let volume = 0;
  for (const post of posts) for (const term of new Set(post.terms)) volume += weights.get(term) ?? 0;
  const coverage = cellsTotal > 0 ? cellsDone / cellsTotal : 0;
  const ok = coverage === 1 && related.length >= minRelated;
  return {
    id,
    classified: posts.length,
    related: related.length,
    relatedRate: posts.length > 0 ? round3(related.length / posts.length) : null,
    indexA: posts.length > 0 ? round1(mean(posts.map((post) => post.score * multiplier))) : null,
    indexBRaw: indexB === null ? null : round1(indexB),
    indexB: indexB === null ? null : round1(indexB),
    sd: sd === null ? null : round1(sd),
    ci95: half === null ? null : [round1(indexB - half), round1(indexB + half)],
    shrinkage: null,
    volume,
    coverage: round3(coverage),
    status: ok ? 'ok' : 'insufficient',
    ranked: ok,
    rank: null,
    delta: null,
  };
}

/** 語ごとの件数（1 投稿で同じ語は 1 回）。多い順、同数は先に出た順。 */
export function countWords(posts) {
  const counts = new Map();
  for (const post of posts) for (const term of new Set(post.terms)) counts.set(term, (counts.get(term) ?? 0) + 1);
  return [...counts].map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count);
}

/** ok の職種に、ギュられ度の高い順の順位と、前月（ok のとき）との差を付ける。 */
export function rankJobs(jobs, previous) {
  const ok = jobs.filter((job) => job.status === 'ok').sort((a, b) => b.indexB - a.indexB);
  ok.forEach((job, i) => {
    job.rank = i + 1;
    const before = previous?.jobs.find((row) => row.id === job.id);
    job.delta = before?.status === 'ok' && typeof before.indexB === 'number' ? round1(job.indexB - before.indexB) : null;
  });
  return jobs;
}

async function main() {
  const collection = await readJson('data/collection.json');
  const scoring = await readJson('data/scoring.json');
  const ledger = await readJson('data/raw/ledger.json');
  const weights = weightsOf(scoring);
  const jobIds = collection.jobs.map((job) => job.id);
  const windowCount = collection.windows.length;

  const rawDays = (await readdir(new URL('data/raw/', root))).filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name));
  const monthIds = [...new Set(rawDays.map((day) => day.slice(0, 7)))].sort();

  let previous = null;
  for (const month of monthIds) {
    const days = daysOf(month);
    const cellsTotal = days.length * windowCount * jobIds.length;
    const doneOf = (day, job) => (ledger.cells[day]?.[job] ?? []).filter((cell) => cell.status === 'done').length;
    const cellsDone = days.reduce((acc, day) => acc + jobIds.reduce((a, job) => a + doneOf(day, job), 0), 0);
    if (cellsDone < cellsTotal) {
      console.log(`${month}: 取得の途中（${cellsDone}/${cellsTotal} マス）なので書きません`);
      continue;
    }

    const versions = { collection: collection.version, query: collection.versions.query, scoring: null, rubric: collection.versions.rubric };
    const classifiers = new Set();
    const scoringVersions = new Set();
    let postCount = 0;
    const jobs = [];
    const allPosts = [];
    for (const id of jobIds) {
      const posts = [];
      for (const day of days) {
        const raw = await readJson(`data/raw/${day}/${id}.json`);
        posts.push(...raw.posts);
        classifiers.add(raw.classifier);
        scoringVersions.add(raw.versions?.scoring ?? null);
      }
      postCount += posts.length;
      allPosts.push(...posts);
      jobs.push(aggregateJob({
        id,
        posts,
        cellsDone: days.reduce((acc, day) => acc + doneOf(day, id), 0),
        cellsTotal: days.length * windowCount,
        weights,
        minRelated: collection.targets.minRelatedPerMonth,
        multiplier: scoring.indexMultiplier,
      }));
    }

    const changes = [];
    if (scoringVersions.size === 1) versions.scoring = [...scoringVersions][0];
    else changes.push(`raw の versions.scoring が日によって違う（${[...scoringVersions].map(String).join('、')}）ため versions.scoring は null`);
    const okCount = jobs.filter((job) => job.status === 'ok').length;
    changes.unshift(`${days[0]}〜${days.at(-1)} の全 ${cellsTotal} マスから集計（scripts/make-months.mjs）。ok ${okCount} 職種、データ不足 ${jobIds.length - okCount} 職種`);

    const path = `data/months/${month}.json`;
    const before = (await exists(path)) ? await readJson(path) : null;
    const body = { jobs: rankJobs(jobs, previous), words: countWords(allPosts) };
    // 中身が前回と同じなら書き直さない（版と時刻だけが変わる差分を作らない）。
    if (before && JSON.stringify({ jobs: before.jobs, words: before.words }) === JSON.stringify(body)) {
      console.log(`${month}: 変わりなし`);
      previous = before;
      continue;
    }
    const file = {
      schemaVersion: 1,
      month,
      timezone: collection.timezone,
      kind: 'measured',
      revision: before ? before.revision + 1 : 1,
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      series: collection.series,
      versions,
      classifiers: [...classifiers],
      inputs: { days: days.length, cellsTotal, cellsDone, cellsExpired: 0, cellsFailed: 0, posts: postCount },
      jobMean: null,
      ...body,
      changes,
    };
    await writeFile(new URL(path, root), `${JSON.stringify(file, null, 1)}\n`);
    console.log(`${month}: ${path} を書きました（ok ${okCount} 職種）`);
    previous = file;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
