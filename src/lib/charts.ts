// 月次の推移と、4 象限の分布。data/samples/charts.json をビルド時に読み、検査し、図の座標まで作る。
// 値はすべて人工のサンプル（kind: "dummy"）。同じ形の JSON に差し替えれば、次のビルドで図が置き換わる。
import raw from '../../data/samples/charts.json';
import { currentWeek, scoring } from './data';
import { signed } from './format';

const FILE = 'data/samples/charts.json';
const fail = (message: string): never => {
  throw new Error(`${FILE}: ${message}`);
};

if (raw.kind !== 'dummy') fail('kind は "dummy" にしてください（実測の月次はまだ扱いません）');
if (typeof raw.label !== 'string' || !raw.label.includes('ダミー')) fail('label に「ダミー」を入れてください');
if (!raw.months.every((month) => /^\d{4}-\d{2}$/.test(month))) fail('months は YYYY-MM の配列にしてください');

export const sample = { label: raw.label, note: raw.note };

export interface Month {
  /** 0 始まりの位置。 */
  k: number;
  id: string;
  year: number;
  month: number;
  /** "2026年11月" */
  text: string;
}

export const months: Month[] = raw.months.map((id, k) => {
  const year = Number(id.slice(0, 4));
  const month = Number(id.slice(5, 7));
  return { k, id, year, month, text: `${year}年${month}月` };
});
export const lastMonth = months.at(-1)!;

export interface ChartJob {
  id: string;
  name: string;
  short: string;
  /** 月ごとの指数 B。データ不足の月は null。 */
  values: Array<number | null>;
  /** 最新月の値。 */
  latest: number | null;
  /** 月ごとのギュられ量（語の重み × その語を含む投稿の件数、の合計）。データ不足の月は null。 */
  volumes: Array<number | null>;
}

export const classifiedPerJob = raw.classifiedPerJob;

const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);

// 職種の一覧と並びは、今週の実測ファイルに合わせる（色もこの並びで固定する）。
export const jobs: ChartJob[] = currentWeek.jobs.map((job) => {
  const monthly = raw.monthly.find((item) => item.id === job.id) ?? fail(`monthly に ${job.id} がありません`);
  if (monthly.volume.length !== months.length) fail(`monthly.${job.id}.volume は ${months.length} 個にしてください`);
  monthly.volume.forEach((value, k) => {
    if ((value === null) !== (monthly.indexB[k] === null)) fail(`monthly.${job.id} の ${months[k]!.id} は、indexB と volume のデータ不足がそろっていません`);
  });
  monthly.indexB.forEach((value) => {
    if (value !== null && (value < 0 || value > 100)) fail(`monthly.${job.id}.indexB は 0〜100 にしてください`);
  });
  return {
    id: job.id,
    name: job.displayName,
    short: job.shortName,
    values: monthly.indexB,
    latest: monthly.indexB.at(-1) ?? null,
    volumes: monthly.volume,
  };
});

/** 最新月の値が高い順。データ不足は最後。 */
export const jobsByLatest: ChartJob[] = [...jobs].sort((a, b) => (b.latest ?? -1) - (a.latest ?? -1));

// ---------- ギュられ度の段 ----------
// 20 点ごとに名前を付ける。数字だけでは高いのか低いのかが伝わりにくいため。
export const LEVELS = [
  { from: 0, label: '凪' },
  { from: 20, label: 'ざわつき' },
  { from: 40, label: '警戒' },
  { from: 60, label: '厳戒' },
  { from: 80, label: '総員退避' },
] as const;
/** その値から始まる段の名前。段の境目でなければ null。 */
export const levelAt = (value: number): string | null => LEVELS.find((level) => level.from === value)?.label ?? null;

// ---------- 折れ線 ----------

const peak = Math.max(...jobs.flatMap((job) => job.values.filter((value): value is number => value !== null)));
/** 縦軸の上端。20 点刻みで、最高値の上に余白を残す。基線は 0 のまま。 */
export const Y_MAX = Math.min(100, Math.ceil((peak + 4) / 20) * 20);
export const Y_TICKS: number[] = Array.from({ length: Y_MAX / 20 + 1 }, (_, i) => i * 20);
/** SVG の横幅（viewBox）。1 か月 = 100。縦は Y_MAX。 */
export const VIEW_W = months.length * 100;

export const xOf = (k: number): number => (k + 0.5) * 100;
export const leftOf = (k: number): number => ((k + 0.5) / months.length) * 100;
export const topOf = (value: number): number => (1 - value / Y_MAX) * 100;

type Point = [number, number];
const r = (n: number): string => String(Math.round(n * 100) / 100);

/** 単調な 3 次補間。点のあいだで値を行き過ぎさせない。 */
function curve(points: Point[]): string {
  if (points.length === 1) return `M${r(points[0]![0])} ${r(points[0]![1])}`;
  const n = points.length;
  const slope = points.slice(1).map((p, i) => (p[1] - points[i]![1]) / (p[0] - points[i]![0]));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0]!;
    if (i === n - 1) return slope[n - 2]!;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${r(points[0]![0])} ${r(points[0]![1])}`;
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const h = (x1 - x0) / 3;
    d += `C${r(x0 + h)} ${r(y0 + tangent[i]! * h)} ${r(x1 - h)} ${r(y1 - tangent[i + 1]! * h)} ${r(x1)} ${r(y1)}`;
  }
  return d;
}

/** 値のある月が続く区間ごとに分ける。データ不足の月は線でまたがない。 */
function runsOf(values: Array<number | null>): Point[][] {
  const runs: Point[][] = [];
  let open: Point[] | null = null;
  values.forEach((value, k) => {
    if (value === null) {
      open = null;
      return;
    }
    if (!open) {
      open = [];
      runs.push(open);
    }
    open.push([xOf(k), Y_MAX - value]);
  });
  return runs;
}

export interface Trace {
  job: ChartJob;
  line: string;
  area: string;
  /** 線が 1 点だけで終わる月（前後がデータ不足）。点で描く。 */
  lone: number[];
}

export const traces: Trace[] = jobs.map((job) => {
  const runs = runsOf(job.values);
  return {
    job,
    line: runs.filter((run) => run.length > 1).map(curve).join(''),
    area: runs
      .filter((run) => run.length > 1)
      .map((run) => `${curve(run)}L${r(run.at(-1)![0])} ${Y_MAX}L${r(run[0]![0])} ${Y_MAX}Z`)
      .join(''),
    lone: runs.filter((run) => run.length === 1).map((run) => Math.round(run[0]![0] / 100 - 0.5)),
  };
});

/** 右端の名札の位置（%）。近い値どうしは、最低の間隔だけ上下にずらす。 */
export const endTags: Array<{ job: ChartJob; top: number }> = (() => {
  const GAP = 4.6;
  const list = jobsByLatest.filter((job) => job.latest !== null).map((job) => ({ job, top: topOf(job.latest!) }));
  list.forEach((item, i) => {
    if (i > 0) item.top = Math.max(item.top, list[i - 1]!.top + GAP);
  });
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const limit = i === list.length - 1 ? 100 : list[i + 1]!.top - GAP;
    list[i]!.top = Math.min(list[i]!.top, limit);
  }
  return list;
})();

/** 前月比。どちらかがデータ不足なら null。 */
export const deltaOf = (job: ChartJob, k: number): number | null => {
  const now = job.values[k];
  const before = k > 0 ? job.values[k - 1] : null;
  return now === null || now === undefined || before === null || before === undefined ? null : now - before;
};
export const deltaText = (delta: number | null): string => (delta === null ? '—' : signed(delta));

// ---------- 4 象限の分布 ----------
// 横 = ギュられ量、縦 = ギュられ度。月ごとに 1 枚で、12 か月ぶんを同じ目盛りに置く。
// 十字は 1 年間の全職種の平均（月を動かしても動かない基準）。
// 目盛りは 0 から始めず、点の広がりに合わせる（位置を読む図で、長さを比べる図ではないため）。

export const weightText = (weight: number): string => (weight === 0 ? '0' : signed(weight));

type Side = 'r' | 'l' | 't' | 'b' | 'tr' | 'tl' | 'br' | 'bl' | 'te' | 'be';

export interface Spot {
  /** ギュられ量。 */
  volume: number;
  /** ギュられ度。 */
  level: number;
  left: number;
  top: number;
  /** 名前を点のどちら側に置くか。 */
  side: Side;
}

const widthOf = (text: string): number => sum([...text].map((ch) => (ch.codePointAt(0)! < 0x2000 ? 0.62 : 1)));
// 名前の側は、4 つの変数（自分の幅に対する割合と、点からの距離）で表す。月ごとに切り替えられる。
const SIDE_VARS: Record<Side, string> = {
  r: '--nx:0%;--ny:-50%;--ox:1;--oy:0',
  l: '--nx:-100%;--ny:-50%;--ox:-1;--oy:0',
  t: '--nx:-50%;--ny:-100%;--ox:0;--oy:-1',
  b: '--nx:-50%;--ny:0%;--ox:0;--oy:1',
  tr: '--nx:0%;--ny:-100%;--ox:0.6;--oy:-0.6',
  br: '--nx:0%;--ny:0%;--ox:0.6;--oy:0.6',
  tl: '--nx:-100%;--ny:-100%;--ox:-0.6;--oy:-0.6',
  bl: '--nx:-100%;--ny:0%;--ox:-0.6;--oy:0.6',
  te: '--nx:-100%;--ny:-100%;--ox:0.6;--oy:-1',
  be: '--nx:-100%;--ny:0%;--ox:0.6;--oy:1',
};

// 再生の拍。「再生」のチェックが入っているあいだ、点が 12 か月の曲線をたどり、月の表示と一覧の数字も同じ拍で切り替わる。
// 最後の月でひと呼吸おいてから、最初の月に戻る。
const BEAT = 0.8; // 1 か月の秒数
const REST = 1.6; // 最後の月で止まる秒数
const SUB = 8; // 1 か月の曲線を、いくつに刻んで渡すか
export const PLAY_SECONDS = Math.round((BEAT * months.length + REST) * 10) / 10;
const pctAt = (seconds: number): string => `${r((seconds / PLAY_SECONDS) * 100)}%`;
const stopAt = (k: number): number => BEAT / 2 + BEAT * k;

const mean = (list: number[]): number => sum(list) / list.length;
const STEP = 20;
const ticksIn = ([min, max]: [number, number], step: number): number[] => {
  const list: number[] = [];
  for (let v = Math.ceil(min / step) * step; v < max; v += step) if (v > min) list.push(v);
  return list;
};

/** 分布に置く 1 点ぶんの系列。職種でも、エンジニアの領域でも同じ形。 */
export interface Dot {
  id: string;
  short: string;
  values: Array<number | null>;
  volumes: Array<number | null>;
}

export interface Spread {
  xTicks: number[];
  yTicks: number[];
  left: (volume: number) => number;
  top: (level: number) => number;
  /** 十字の位置。1 年間の全点の平均。 */
  cross: { volume: number; level: number };
  /** spots[月][点の並び]。データ不足の月は null。 */
  spots: Array<Array<Spot | null>>;
  /** 1 年間の足あと（点の通り道）。viewBox は 0〜100 の正方形。データ不足の月では切る。 */
  trails: Array<{ id: string; d: string }>;
  /** 月ごとの位置の規則。 */
  css: string[];
  /** 再生の規則。 */
  play: string[];
}

/** 分布を 1 枚ぶん作る。attr は点の属性名（data-j / data-e）、key はアニメーション名の頭。 */
function makeSpread(items: Dot[], attr: string, key: string): Spread {
  const allVolumes = items.flatMap((item) => item.volumes.filter((value): value is number => value !== null));
  const allLevels = items.flatMap((item) => item.values.filter((value): value is number => value !== null));
  const xDomain: [number, number] = [Math.floor((Math.min(...allVolumes) - 8) / STEP) * STEP, Math.ceil((Math.max(...allVolumes) + 5) / STEP) * STEP];
  const yDomain: [number, number] = [Math.max(0, Math.floor((Math.min(...allLevels) - 8) / STEP) * STEP), Math.ceil((Math.max(...allLevels) + 8) / STEP) * STEP];
  const left = (volume: number): number => ((volume - xDomain[0]) / (xDomain[1] - xDomain[0])) * 100;
  const top = (level: number): number => ((yDomain[1] - level) / (yDomain[1] - yDomain[0])) * 100;
  const cross = { volume: Math.round(mean(allVolumes)), level: Math.round(mean(allLevels)) };

  // 名前の置き場所。いちばん狭い図（幅 288 × 高さ 340 相当）で、ほかの点や名前と重ならない側を選ぶ。
  function placeNames(points: Array<{ id: string; chars: number; x: number; y: number }>): Map<string, Side> {
    const W = 288;
    const H = 340;
    const DOT = 8;
    const GAP = 12;
    const DIAG = 7;
    type Box = [number, number, number, number];
    const hit = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const dots: Box[] = points.map((p) => [p.x - DOT, p.y - DOT, p.x + DOT, p.y + DOT]);
    const crossY = (top(cross.level) / 100) * H;
    // 横の十字の左端に「平均」の札がある。そこは空けておく。
    const fixed: Box[] = [[0, crossY - 10, 64, crossY + 10]];
    const optionsOf = (p: (typeof points)[number]): Array<[Side, Box]> => {
      const w = p.chars * 14 + 4;
      const h = 18;
      return [
        ['r', [p.x + GAP, p.y - h / 2, p.x + GAP + w, p.y + h / 2]],
        ['l', [p.x - GAP - w, p.y - h / 2, p.x - GAP, p.y + h / 2]],
        ['t', [p.x - w / 2, p.y - GAP - h, p.x + w / 2, p.y - GAP]],
        ['b', [p.x - w / 2, p.y + GAP, p.x + w / 2, p.y + GAP + h]],
        ['tr', [p.x + DIAG, p.y - DIAG - h, p.x + DIAG + w, p.y - DIAG]],
        ['br', [p.x + DIAG, p.y + DIAG, p.x + DIAG + w, p.y + DIAG + h]],
        ['tl', [p.x - DIAG - w, p.y - DIAG - h, p.x - DIAG, p.y - DIAG]],
        ['bl', [p.x - DIAG - w, p.y + DIAG, p.x - DIAG, p.y + DIAG + h]],
        ['te', [p.x + DOT - w, p.y - GAP - h, p.x + DOT, p.y - GAP]],
        ['be', [p.x + DOT - w, p.y + GAP, p.x + DOT, p.y + GAP + h]],
      ];
    };
    const outside = (box: Box): boolean => box[0] < 0 || box[2] > W || box[1] < 22 || box[3] > H - 22;
    // 全員を右に置いてから、1 人ずつ「いちばん重なりの少ない側」へ動かす。動かなくなるまで繰り返す。
    const chosen: Array<[Side, Box]> = points.map((p) => optionsOf(p)[0]!);
    const cost = (box: Box, self: number): number =>
      (outside(box) ? 100 : 0) +
      sum(chosen.map(([, other], i) => (i !== self && hit(box, other) ? 10 : 0))) +
      sum(fixed.map((other) => (hit(box, other) ? 10 : 0))) +
      sum(dots.map((dot, i) => (i !== self && hit(box, dot) ? 6 : 0)));
    for (let pass = 0; pass < 8; pass += 1) {
      let moved = false;
      points.forEach((p, i) => {
        const best = optionsOf(p).sort((a, b) => cost(a[1], i) - cost(b[1], i))[0]!;
        if (cost(best[1], i) < cost(chosen[i]![1], i)) {
          chosen[i] = best;
          moved = true;
        }
      });
      if (!moved) break;
    }
    // それでも重なりが残るときは、重なりの無い組み合わせを順に探す（点は 8 つなので、すぐ終わる）。
    if (sum(points.map((_, i) => cost(chosen[i]![1], i))) > 0) {
      const keep = chosen.slice();
      const free = (box: Box, self: number): boolean =>
        !outside(box) && !fixed.some((other) => hit(box, other)) && !dots.some((dot, i) => i !== self && hit(box, dot)) && !chosen.slice(0, self).some(([, other]) => hit(box, other));
      const search = (i: number): boolean => {
        if (i === points.length) return true;
        for (const option of optionsOf(points[i]!)) {
          if (!free(option[1], i)) continue;
          chosen[i] = option;
          if (search(i + 1)) return true;
        }
        return false;
      };
      if (!search(0)) keep.forEach((item, i) => (chosen[i] = item));
    }
    return new Map(points.map((p, i) => [p.id, chosen[i]![0]] as const));
  }

  const spots: Array<Array<Spot | null>> = months.map((month) => {
    const present = items.flatMap((item) => {
      const volume = item.volumes[month.k];
      const level = item.values[month.k];
      return volume === null || volume === undefined || level === null || level === undefined ? [] : [{ item, volume, level }];
    });
    const sides = placeNames(present.map((p) => ({ id: p.item.id, chars: widthOf(p.item.short), x: (left(p.volume) / 100) * 288, y: (top(p.level) / 100) * 340 })));
    return items.map((item) => {
      const p = present.find((one) => one.item.id === item.id);
      return p ? { volume: p.volume, level: p.level, left: left(p.volume), top: top(p.level), side: sides.get(item.id)! } : null;
    });
  });

  // 点の通り道は、月ごとの位置をなめらかにつないだ曲線（Catmull-Rom）にする。足あとの線も、再生の動きも、同じ曲線を使う。
  type Pt = [number, number];
  const at = (j: number, k: number): Pt | null => {
    const spot = spots[k]?.[j];
    return spot ? [spot.left, spot.top] : null;
  };
  /** 月 k から k+1 のあいだの、曲線の制御点（3 次ベジェ）。前後の月が無ければ、端の点で代用する。 */
  const bezier = (j: number, k: number): [Pt, Pt, Pt, Pt] | null => {
    const p1 = at(j, k);
    const p2 = at(j, k + 1);
    if (!p1 || !p2) return null;
    const p0 = at(j, k - 1) ?? p1;
    const p3 = at(j, k + 2) ?? p2;
    return [p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2];
  };
  const onBezier = ([a, b, c, d]: [Pt, Pt, Pt, Pt], t: number): Pt => {
    const u = 1 - t;
    return [0, 1].map((i) => u * u * u * a[i]! + 3 * u * u * t * b[i]! + 3 * u * t * t * c[i]! + t * t * t * d[i]!) as Pt;
  };

  const trails = items.map((item, j) => {
    let d = '';
    let open = false;
    months.forEach((month) => {
      const curve = bezier(j, month.k);
      if (!curve) {
        open = false;
        return;
      }
      if (!open) d += `M${r(curve[0][0])} ${r(curve[0][1])}`;
      d += `C${r(curve[1][0])} ${r(curve[1][1])} ${r(curve[2][0])} ${r(curve[2][1])} ${r(curve[3][0])} ${r(curve[3][1])}`;
      open = true;
    });
    return { id: item.id, d };
  });

  // 点は図と同じ大きさの透明な層に載せ、層ごと translate で動かす（% が図の幅と高さになる。配置の計算をやり直さないので、動きがなめらか）。
  const spotCss = (spot: Spot | null): string => (spot ? `translate:${r(spot.left)}% ${r(spot.top)}%;visibility:visible;${SIDE_VARS[spot.side]}` : 'visibility:hidden');
  const pt = (id: string): string => `.sc__pt[data-${attr}="${id}"]`;
  const css = [
    // まず最新月の位置に置き、月を選ぶとその月の位置へ動く。
    ...items.map((item, j) => `${pt(item.id)}{${spotCss(spots[lastMonth.k]![j]!)}}`),
    ...months.flatMap((month) => items.map((item, j) => `.viz:has(#m-${month.k}:checked) ${pt(item.id)}{${spotCss(spots[month.k]![j]!)}}`)),
  ];

  /** データ不足の月は、前後の値のある月の位置で待つ。 */
  const holdOf = (j: number, k: number): Spot | null => {
    for (let step = 0; step < months.length; step += 1) {
      const after = spots[k + step]?.[j];
      if (after) return after;
      const before = spots[k - step]?.[j];
      if (before) return before;
    }
    return null;
  };
  const frameCss = (j: number, k: number): string => {
    const spot = spots[k]![j];
    const hold = spot ?? holdOf(j, k);
    if (!hold) return 'visibility:hidden';
    return `translate:${r(hold.left)}% ${r(hold.top)}%;visibility:${spot ? 'visible' : 'hidden'};${SIDE_VARS[hold.side]}`;
  };
  const framesOf = (j: number): string => {
    let frames = `0%{${frameCss(j, 0)}}`;
    months.forEach((month) => {
      frames += `${pctAt(stopAt(month.k))}{${frameCss(j, month.k)}}`;
      const curve = bezier(j, month.k);
      if (!curve) return;
      // 月と月のあいだは、曲線の上の点を細かく渡す。名前の側は月の位置だけで決め、あいだは自動でつながる。
      for (let step = 1; step < SUB; step += 1) {
        const [x, y] = onBezier(curve, step / SUB);
        frames += `${pctAt(stopAt(month.k) + (BEAT * step) / SUB)}{translate:${r(x)}% ${r(y)}%}`;
      }
    });
    return `${frames}to{${frameCss(j, lastMonth.k)}}`;
  };
  const play = [
    ...items.map((item, j) => `@keyframes ${key}-${item.id}{${framesOf(j)}}`),
    ...items.map((item) => `.viz:has(#play:checked) ${pt(item.id)}{animation:${key}-${item.id} ${PLAY_SECONDS}s linear infinite}`),
  ];

  return { xTicks: ticksIn(xDomain, STEP * 2), yTicks: ticksIn(yDomain, STEP), left, top, cross, spots, trails, css, play };
}

/** 職種の分布。 */
export const spread = makeSpread(jobs, 'j', 'sc');
export const X_TICKS = spread.xTicks;
export const Y_TICKS_SPOT = spread.yTicks;
export const spotLeft = spread.left;
export const spotTop = spread.top;
export const cross = spread.cross;
/** 月ごと、職種ごとの点。データ不足の月は null。spotsByMonth[月][職種の並び]。 */
export const spotsByMonth = spread.spots;
export const trails = spread.trails;

/** 最新月のギュられ量の多い順。データ不足は最後。 */
export const jobsByVolume: ChartJob[] = [...jobs].sort((a, b) => (b.volumes.at(-1) ?? -1) - (a.volumes.at(-1) ?? -1));

// ---------- エンジニアの中の分布 ----------
// エンジニアを領域（フロントエンド、バックエンドなど）に分けて、同じ 2 軸に置く。目盛りと十字は、この図の中だけで決める。

export interface Role extends Dot {
  name: string;
}
const engineerJob = jobs.findIndex((job) => job.id === 'engineer');
if (engineerJob < 0) fail('職種に engineer がありません');
export const roles: Role[] = raw.engineer.roles.map((role) => {
  if (!/^[a-z]+$/.test(role.id)) fail(`engineer.roles の id「${role.id}」は英小文字にしてください`);
  if (role.indexB.length !== months.length || role.volume.length !== months.length) fail(`engineer.roles.${role.id} は ${months.length} 個ずつにしてください`);
  if (role.indexB.some((value) => value < 0 || value > 100)) fail(`engineer.roles.${role.id}.indexB は 0〜100 にしてください`);
  return { id: role.id, name: role.name, short: role.short, values: role.indexB, volumes: role.volume };
});
export const classifiedPerRole = raw.engineer.classifiedPerRole;
export const engineer = makeSpread(roles, 'e', 'se');
/** 最新月のギュられ量の多い順。 */
export const rolesByVolume: Role[] = [...roles].sort((a, b) => b.volumes.at(-1)! - a.volumes.at(-1)!);

/** 語の重みの一覧。重みの高い順。 */
export const lexicon = [...scoring.lexicon.bands]
  .sort((a, b) => b.weight - a.weight)
  .map((band) => ({ weight: band.weight, basis: band.basis ?? null, terms: band.terms.slice(0, 8).join('・'), more: Math.max(0, band.terms.length - 8), condition: band.condition ?? null }));
export const lexiconSize = sum(scoring.lexicon.bands.map((band) => band.terms.length));

// ---------- 選択の状態（CSS だけで切り替える） ----------
// 職種と月はラジオボタンで選ぶ。:has() で選択を読み、線と点の強調、月の読み値を切り替える。
// :has() の無いブラウザでは、最初の状態（すべての職種、最新の月）のまま読める。
// ---------- 語の大きさ ----------
// 職種をまたいで数えた、語ごとの件数。文字の大きさが件数を表す。位置は 1 年間で最大の大きさのときに重ならないよう、ビルド時に決めて動かさない。
// 月が変わると、文字はその場で大きさだけを変える。

export interface CloudWord {
  i: number;
  term: string;
  label: string;
  weight: number;
  counts: number[];
  /** 最大のときの文字の大きさ（図の幅に対する割合、cqw）。 */
  size: number;
  /** 中心の位置（%）。 */
  left: number;
  top: number;
  vertical: boolean;
  /** 月ごとの倍率（最大のときを 1 とする）。 */
  scales: number[];
}

const CLOUD_W = 358; // 割り付けの基準の幅（px 相当）
/** 件数から文字の大きさ。面積がおよそ件数に比例するよう、平方根を取る。 */
const sizeOf = (count: number): number => 10 + 3.1 * Math.sqrt(count);

export const cloud: { words: CloudWord[]; ratio: number } = (() => {
  const known = new Set(scoring.lexicon.bands.flatMap((band) => band.terms));
  type Box = [number, number, number, number];
  const hit = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const items = raw.words.map((word, i) => {
    if (!known.has(word.term)) fail(`words[${i}].term「${word.term}」が data/scoring.json の語にありません`);
    if (word.counts.length !== months.length) fail(`words[${i}].counts は ${months.length} 個にしてください`);
    const label = 'label' in word && typeof word.label === 'string' ? word.label : word.term;
    const max = sizeOf(Math.max(...word.counts));
    return { i, term: word.term, label, weight: word.weight, counts: word.counts, max };
  });
  const order = [...items].sort((a, b) => b.max - a.max);
  const placed: Box[] = [];
  const spots = new Map<number, { x: number; y: number; vertical: boolean }>();
  order.forEach((item, n) => {
    // 3 つに 1 つは縦に組む（いちばん大きい語は横）。
    const vertical = n % 3 === 2;
    const long = widthOf(item.label) * item.max * 1.04 + 6;
    const short = item.max * 1.12 + 4;
    const [w, h] = vertical ? [short, long] : [long, short];
    for (let t = 0; t < 4000; t += 1) {
      const angle = t * 0.35;
      const radius = t * 0.42;
      const x = CLOUD_W / 2 + radius * Math.cos(angle) * 0.8;
      const y = radius * Math.sin(angle) * 1.25;
      const box: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (box[0] < 2 || box[2] > CLOUD_W - 2) continue;
      if (placed.some((other) => hit(box, other))) continue;
      placed.push(box);
      spots.set(item.i, { x, y, vertical });
      return;
    }
    fail(`語「${item.label}」を図に置けませんでした`);
  });
  const top = Math.min(...placed.map((box) => box[1])) - 4;
  const bottom = Math.max(...placed.map((box) => box[3])) + 4;
  const height = bottom - top;
  return {
    ratio: CLOUD_W / height,
    words: items.map((item) => {
      const spot = spots.get(item.i)!;
      return {
        i: item.i,
        term: item.term,
        label: item.label,
        weight: item.weight,
        counts: item.counts,
        size: (item.max / CLOUD_W) * 100,
        left: (spot.x / CLOUD_W) * 100,
        top: ((spot.y - top) / height) * 100,
        vertical: spot.vertical,
        scales: item.counts.map((count) => sizeOf(count) / item.max),
      };
    }),
  };
})();
/** 最新月の件数の多い順。 */
export const cloudByCount: CloudWord[] = [...cloud.words].sort((a, b) => b.counts.at(-1)! - a.counts.at(-1)!);
/** 語の色の段。重みで決める。 */
export const toneOf = (weight: number): string => (weight < 0 ? `n${Math.min(2, -weight)}` : `p${Math.min(4, weight)}`);

export const stateCss = [
  // 名前の側の変数を数として登録する。月が変わるとき、名前も点のまわりをなめらかに回り込む。
  '@property --nx{syntax:"<percentage>";inherits:true;initial-value:0%}',
  '@property --ny{syntax:"<percentage>";inherits:true;initial-value:-50%}',
  '@property --ox{syntax:"<number>";inherits:true;initial-value:1}',
  '@property --oy{syntax:"<number>";inherits:true;initial-value:0}',
  ...jobs.map((job, i) => `[data-j="${job.id}"]{--c:var(--series-${i + 1})}`),
  '.viz:has(.pick__job:checked) [data-j]{--on:0}',
  ...jobs.map((job) => `.viz:has(#j-${job.id}:checked) [data-j="${job.id}"]{--on:2}`),
  '.viz:has(.pick__month:checked) [data-m]{visibility:hidden}',
  ...months.map((month) => `.viz:has(#m-${month.k}:checked) [data-m="${month.k}"]{visibility:visible}`),
  // 分布の点（職種と、エンジニアの領域）。
  ...spread.css,
  ...engineer.css,
  `.spread--eng{--c:var(--series-${engineerJob + 1})}`,
  ...months.map((month) => `.viz:has(#m-${month.k}:checked) .sc__mtick[data-mk="${month.k}"]{--sel:1}`),
  // 語の大きさ。まず最新月、月を選ぶとその月の大きさへ。
  ...cloud.words.map((word) => `.wc__w[data-w="${word.i}"]{scale:${r(word.scales.at(-1)!)}}`),
  ...months.flatMap((month) => cloud.words.map((word) => `.viz:has(#m-${month.k}:checked) .wc__w[data-w="${word.i}"]{scale:${r(word.scales[month.k]!)}}`)),
].join('');

// ---------- 再生（CSS のアニメーションだけ） ----------
// prefers-reduced-motion: no-preference のときにだけ読み込む（index.astro）。
const showFrames = (name: string, seconds: number): string => `@keyframes ${name}{0%{visibility:visible}${pctAt(seconds)}{visibility:hidden}to{visibility:hidden}}`;
export const playCss = [
  showFrames('sc-show', BEAT),
  showFrames('sc-show-last', BEAT + REST),
  ...spread.play,
  ...engineer.play,
  ...cloud.words.map((word) => `@keyframes wc-${word.i}{0%{scale:${r(word.scales[0]!)}}${months.map((month) => `${pctAt(stopAt(month.k))}{scale:${r(word.scales[month.k]!)}}`).join('')}to{scale:${r(word.scales.at(-1)!)}}}`),
  ...cloud.words.map((word) => `.viz:has(#play:checked) .wc__w[data-w="${word.i}"]{animation:wc-${word.i} ${PLAY_SECONDS}s linear infinite}`),
  '.wc__w{transition:scale var(--dur-move) var(--ease-move)}',
  `.viz:has(#play:checked) .play-scope [data-m]{visibility:hidden;animation:sc-show ${PLAY_SECONDS}s linear infinite}`,
  ...months.map((month) => `.viz:has(#play:checked) .play-scope [data-m="${month.k}"]{animation-delay:${r(BEAT * month.k - PLAY_SECONDS)}s}`),
  `.viz:has(#play:checked) .play-scope [data-m="${lastMonth.k}"]{animation-name:sc-show-last}`,
  '.viz:has(#play:checked) .sc__mtick[data-mk]{--sel:0}',
  '.viz:has(#play:checked) .play__go{display:none}',
  '.viz:has(#play:checked) .play__stop{display:inline}',
  '.sc__pt{transition:translate var(--dur-move) var(--ease-move),--nx var(--dur-move) var(--ease-move),--ny var(--dur-move) var(--ease-move),--ox var(--dur-move) var(--ease-move),--oy var(--dur-move) var(--ease-move)}',
].join('');
