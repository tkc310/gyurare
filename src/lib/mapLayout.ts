// 地形図の割り付け。東西 = 実体験の件数、南北 = 関連件数、標高 = 指数 B。
// 広い画面用（横長）と狭い画面用（縦長）の 2 版を、同じデータから作る。
import { ranking, scoring } from './data';
import type { RankedJob } from './data';
import { STEPS, stepOf } from './ramp';
import { buildTerrain, reach, sketchHill, WOBBLE_GAIN } from './terrain';
import type { Summit, TerrainLayer, TerrainSpec } from './terrain';

export type Side = 'e' | 'w' | 'n' | 's';
export type LayoutName = 'wide' | 'tall';

interface LayoutSpec {
  name: LayoutName;
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  /** 指数 1 点あたりの裾の半径の上限 */
  maxUnitRadius: number;
  lineStep: number;
  cell: number;
  wobble: number;
  warp: number;
  tolerance: number;
  /** データ不足の丘の半径 */
  hillRadius: number;
  /**
   * ラベルの見積もりに使う表示条件。scale は viewBox 1 単位あたりの CSS px で、
   * その条件でいちばん小さく表示されるときの値。short は職種名を前半だけにするか。
   */
  regimes: Array<{ scale: number; short: boolean; valueSize: number; nameSize: number }>;
  /** 図の中の段彩の帯の大きさ（CSS px）。位置はデータ不足域の境のすぐ上、右寄せ。 */
  key: { width: number; height: number };
}

const SPECS: Record<LayoutName, LayoutSpec> = {
  wide: {
    name: 'wide',
    width: 960,
    height: 600,
    margin: { top: 105, right: 130, bottom: 85, left: 150 },
    maxUnitRadius: 2.35,
    lineStep: 5,
    cell: 4,
    wobble: 0.12,
    warp: 6,
    tolerance: 1.2,
    hillRadius: 32,
    // 560px 幅では前半だけ、768px 幅からは正式名。
    regimes: [
      { scale: 0.54, short: true, valueSize: 20, nameSize: 14 },
      { scale: 0.74, short: false, valueSize: 25, nameSize: 14 },
    ],
    key: { width: 150, height: 62 },
  },
  // 縦長の版。南北を 1 件あたり 30px ほど取り、頂上のラベルが 1 行ずつ収まるようにする。
  tall: {
    name: 'tall',
    width: 720,
    height: 1360,
    margin: { top: 156, right: 76, bottom: 204, left: 124 },
    maxUnitRadius: 2.2,
    lineStep: 5,
    cell: 4,
    wobble: 0.12,
    warp: 5,
    tolerance: 1.2,
    hillRadius: 46,
    regimes: [{ scale: 0.38, short: true, valueSize: 20, nameSize: 13 }],
    key: { width: 132, height: 62 },
  },
};

export interface MapPeak {
  job: RankedJob;
  /** viewBox 上の位置 */
  x: number;
  y: number;
  /** 位置（%） */
  left: number;
  top: number;
  side: Side;
  /** 頂上の段彩の段。データ不足は null。 */
  step: number | null;
}

export interface MapTick {
  value: number;
  /** viewBox 上の位置 */
  at: number;
  /** 位置（%） */
  percent: number;
}

export interface MapView {
  name: LayoutName;
  width: number;
  height: number;
  layers: TerrainLayer[];
  /** 等高線の間隔（線） */
  lineStep: number;
  hills: Array<{ id: string; rings: string[] }>;
  peaks: MapPeak[];
  xTicks: MapTick[];
  yTicks: MapTick[];
  /** データ不足域の境（関連がこの件数未満）。 */
  zone: { minRelevant: number; y: number; percent: number };
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));

/** 全角 1.07、半角 0.6 として文字幅を見積もる（字間を含む）。 */
const textWidth = (text: string, size: number): number => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x2000 ? 0.6 : 1.07), 0) * size;

function tickStep(span: number): number {
  if (span <= 8) return 1;
  if (span <= 16) return 2;
  return 5;
}

function buildView(spec: LayoutSpec): MapView {
  const jobs = ranking;
  const { width, height, margin } = spec;
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const minRelevant = scoring.minimumRule.minRelevant;

  const xMax = Math.max(5, ...jobs.map((job) => job.experienceCount));
  const yMax = Math.max(minRelevant + 5, ...jobs.map((job) => job.relevantCount));
  const yMin = Math.min(minRelevant - 1, ...jobs.map((job) => job.relevantCount));
  const xOf = (experience: number): number => margin.left + (experience / xMax) * plotW;
  const yOf = (relevant: number): number => margin.top + ((yMax - relevant) / (yMax - yMin)) * plotH;

  // 同じ位置に重なる職種は、横に少しずらして描く。
  const seen = new Map<string, number>();
  const placed = jobs.map((job) => {
    const key = `${job.experienceCount}/${job.relevantCount}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    const nudge = nth === 0 ? 0 : (nth % 2 === 1 ? 1 : -1) * Math.ceil(nth / 2) * 0.3;
    return { job, x: xOf(job.experienceCount + nudge), y: yOf(job.relevantCount) };
  });

  // どの山の裾も、他の山の頂上に届かない大きさにする（頂上の高さ = 指数 B を保つため）。
  const mountains = placed.filter((p) => p.job.rank !== null);
  let unitRadius = spec.maxUnitRadius;
  for (const a of mountains) {
    for (const b of mountains) {
      if (a === b) continue;
      const room = Math.hypot(a.x - b.x, a.y - b.y) - spec.warp * 1.5;
      unitRadius = Math.min(unitRadius, (room / (a.job.indexB * (1 + spec.wobble * WOBBLE_GAIN))) * 0.97);
    }
  }

  const terrainSpec: TerrainSpec = { width, height, unitRadius, lineStep: spec.lineStep, cell: spec.cell, wobble: spec.wobble, warp: spec.warp, tolerance: spec.tolerance };
  const summits: Summit[] = mountains.map((p) => ({ id: p.job.id, x: p.x, y: p.y, height: p.job.indexB }));
  for (const a of summits) {
    for (const b of summits) {
      if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < reach(a.height, terrainSpec)) {
        throw new Error(`地形図: ${a.id} の裾が ${b.id} の頂上に届いています。割り付けを見直してください`);
      }
    }
  }

  const hills = placed.filter((p) => p.job.rank === null).map((p) => ({ id: p.job.id, rings: sketchHill(p.job.id, p.x, p.y, spec.hillRadius, spec.wobble) }));

  const zoneY = yOf(minRelevant);
  const sides = placeLabels(spec, placed, zoneY);
  const peaks = placed.map((p, i): MapPeak => ({
    job: p.job,
    x: p.x,
    y: p.y,
    left: (p.x / width) * 100,
    top: (p.y / height) * 100,
    side: sides[i] ?? 'e',
    step: p.job.rank === null ? null : Math.min(STEPS - 1, stepOf(p.job.indexB)),
  }));

  const xStep = tickStep(xMax);
  const xTicks: MapTick[] = [];
  for (let v = 0; v <= xMax; v += xStep) xTicks.push({ value: v, at: xOf(v), percent: (xOf(v) / width) * 100 });
  const yTicks: MapTick[] = [];
  for (let v = Math.ceil(yMin / 5) * 5; v <= yMax; v += 5) yTicks.push({ value: v, at: yOf(v), percent: (yOf(v) / height) * 100 });

  return {
    name: spec.name,
    width,
    height,
    layers: buildTerrain(summits, terrainSpec),
    lineStep: spec.lineStep,
    hills,
    peaks,
    xTicks,
    yTicks,
    zone: { minRelevant, y: zoneY, percent: (zoneY / height) * 100 },
  };
}

/**
 * 頂上のラベルを、東・西・北・南のどこに置くかを決める。
 * 高い山から順に、他のラベル・頂上の印・凡例・目盛りと重ならない向きを選ぶ。
 */
function placeLabels(spec: LayoutSpec, placed: Array<{ job: RankedJob; x: number; y: number }>, zoneY: number): Side[] {
  const { width, height } = spec;
  const minScale = Math.min(...spec.regimes.map((regime) => regime.scale));
  /** CSS px を viewBox の単位に直す（いちばん小さく表示される条件で）。 */
  const px = (cssPx: number): number => cssPx / minScale;
  const gap = px(11);
  const obstacles: Box[] = [
    // 図の中の段彩の帯（境の注記のすぐ上）
    { x1: width - px(10 + spec.key.width), y1: zoneY - px(34 + spec.key.height), x2: width - px(6), y2: zoneY - px(28) },
    // 目盛りの列と行、軸の題
    { x1: 0, y1: 0, x2: px(26), y2: height },
    { x1: 0, y1: height - px(26), x2: width, y2: height },
    { x1: 0, y1: 0, x2: px(110), y2: px(26) },
    // データ不足域の境の注記（線の右側、線のすぐ上）
    { x1: width - px(256), y1: zoneY - px(26), x2: width, y2: zoneY },
    // 頂上の印
    ...placed.map((p) => ({ x1: p.x - px(8), y1: p.y - px(9), x2: p.x + px(8), y2: p.y + px(8) })),
  ];
  const frame: Box = { x1: px(4), y1: px(4), x2: width - px(4), y2: height - px(4) };

  return placed.map((p) => {
    const ranked = p.job.rank !== null;
    // 表示条件ごとの幅のうち、いちばん場所を取るものに合わせる。
    const w = Math.max(
      ...spec.regimes.map((regime) => {
        const name = regime.short ? p.job.shortName : p.job.displayName;
        const nameWidth = textWidth(name, regime.nameSize);
        // 順位あり: 数字 + 間 + 名前 + 左右の余白。データ不足: 名前 + 間 + 札。
        const cssWidth = ranked ? textWidth(String(p.job.indexB), regime.valueSize) + 5 + nameWidth + 6 : nameWidth + 5 + 86 + 6;
        return cssWidth / regime.scale;
      }),
    );
    const h = px(28);
    const candidates: Array<[Side, Box]> = [
      ['e', { x1: p.x + gap, y1: p.y - h / 2, x2: p.x + gap + w, y2: p.y + h / 2 }],
      ['w', { x1: p.x - gap - w, y1: p.y - h / 2, x2: p.x - gap, y2: p.y + h / 2 }],
      ['n', { x1: p.x - w / 2, y1: p.y - gap - h, x2: p.x + w / 2, y2: p.y - gap }],
      ['s', { x1: p.x - w / 2, y1: p.y + gap, x2: p.x + w / 2, y2: p.y + gap + h }],
    ];
    let best: Side = 'e';
    let bestCost = Number.POSITIVE_INFINITY;
    for (const [side, box] of candidates) {
      const outside = (box.x2 - box.x1) * (box.y2 - box.y1) - overlap(box, frame);
      const cost = obstacles.reduce((sum, other) => sum + overlap(box, other), 0) + outside * 4;
      if (cost < bestCost - 0.5) {
        best = side;
        bestCost = cost;
      }
    }
    const chosen = candidates.find(([side]) => side === best)![1];
    obstacles.push(chosen);
    return best;
  });
}

const views: Record<LayoutName, MapView> = { wide: buildView(SPECS.wide), tall: buildView(SPECS.tall) };

/** 割り付け済みの地形図。ビルド中に 1 度だけ計算する。 */
export const mapViews = views;
