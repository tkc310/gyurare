// 恐怖度の地形図を作る。頂上の高さ = 指数 B。ビルド時に SVG のパスまで計算する。
//
// 山は放物線の断面を持つドームで、裾の半径は高さに比例する。形そのものに意味は無い。
// 隣の山とは滑らかにつなぐが、どの山の裾も他の山の頂上には届かないので、
// 頂上の高さは必ず指数 B と一致する。

export interface Summit {
  id: string;
  /** viewBox 上の位置 */
  x: number;
  y: number;
  /** 指数 B（0〜100） */
  height: number;
}

export interface TerrainSpec {
  width: number;
  height: number;
  /** 指数 1 点あたりの裾の半径（viewBox の単位） */
  unitRadius: number;
  /** 等高線の間隔（線）。段彩は常に 10 点ごと。 */
  lineStep: number;
  /** 格子の一辺 */
  cell: number;
  /** 裾の輪郭を波打たせる量（半径に対する割合） */
  wobble: number;
  /** 等高線全体をゆらす量（viewBox の単位） */
  warp: number;
  /** パスの間引きの許容誤差 */
  tolerance: number;
}

export interface TerrainLayer {
  /** この線が表す高さ。裾の輪郭は 0。 */
  level: number;
  /** 段彩の段（塗るときだけ）。 */
  step: number | null;
  /** 線の種類: 裾 / 10 点ごと / その間 */
  line: 'coast' | 'major' | 'minor';
  d: string;
}

type Point = [number, number];

/** 山の断面の指数。2 = 放物線。頂上の帯が点にならず、目に見える広さを持つ。 */
const PROFILE = 2;
/** 山どうしをつなぐ滑らかさ（大きいほど max に近い）。 */
const BLEND = 4;
/** 裾の輪郭とみなす高さ。 */
const COAST = 0.6;
/** 継ぎ目を丸めるぼかしの回数。 */
const SMOOTH_PASSES = 6;
const BAND_STEP = 10;
const TAU = Math.PI * 2;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 文字列から決まる乱数列。ビルドのたびに同じ地形になる。 */
function seeded(text: string): () => number {
  let state = hash(text) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Lobe extends Summit {
  radius: number;
  waves: Array<{ k: number; amp: number; phase: number }>;
}

function makeLobe(summit: Summit, unitRadius: number, wobble: number): Lobe {
  const rand = seeded(summit.id);
  return {
    ...summit,
    radius: summit.height * unitRadius,
    waves: [
      { k: 2, amp: wobble * (0.55 + 0.45 * rand()), phase: rand() * TAU },
      { k: 3, amp: wobble * (0.35 + 0.45 * rand()), phase: rand() * TAU },
      { k: 5, amp: wobble * (0.15 + 0.3 * rand()), phase: rand() * TAU },
    ],
  };
}

/** 方角ごとの裾の半径。 */
function lobeRadius(lobe: Lobe, angle: number): number {
  let scale = 1;
  for (const wave of lobe.waves) scale += wave.amp * Math.cos(wave.k * angle + wave.phase);
  return lobe.radius * scale;
}

/** 裾の波打ちの上限（3 つの波の振幅の和）。 */
export const WOBBLE_GAIN = 2.25;

/** 裾がいちばん伸びる方角での半径。山どうしの間隔の検査に使う。 */
export const reach = (height: number, spec: Pick<TerrainSpec, 'unitRadius' | 'wobble' | 'warp'>): number =>
  height * spec.unitRadius * (1 + spec.wobble * WOBBLE_GAIN) + spec.warp * 1.5;

/** 頂上からの離れ具合（0 = 頂上、1 = 十分に離れている）。頂上の位置と高さを動かさないために使う。 */
function calmAt(lobes: Lobe[], x: number, y: number): number {
  let calm = 1;
  for (const lobe of lobes) {
    const d2 = (x - lobe.x) ** 2 + (y - lobe.y) ** 2;
    calm *= 1 - Math.exp(-d2 / (2 * (0.3 * lobe.radius) ** 2));
  }
  return calm;
}

function makeField(lobes: Lobe[], spec: TerrainSpec): (x: number, y: number) => number {
  const span = Math.max(spec.width, spec.height);
  const f = TAU / (span * 0.42);
  return (x, y) => {
    // 等高線をゆらす。頂上ではゆれを 0 にする。
    const calm = calmAt(lobes, x, y);
    const wx = spec.warp * calm * (Math.sin(y * f + 1.3) + 0.5 * Math.sin((x * 1.7 + y * 0.6) * f + 4.1));
    const wy = spec.warp * calm * (Math.sin(x * f * 0.9 + 2.2) + 0.5 * Math.sin((y * 1.5 - x * 0.7) * f + 0.7));
    const px = x + wx;
    const py = y + wy;

    let sum = 0;
    for (const lobe of lobes) {
      const dx = px - lobe.x;
      const dy = py - lobe.y;
      const r = Math.hypot(dx, dy);
      if (r > lobe.radius * 1.6) continue;
      const t = r / lobeRadius(lobe, Math.atan2(dy, dx));
      if (t >= 1) continue;
      sum += (lobe.height * (1 - t ** PROFILE)) ** BLEND;
    }
    return sum ** (1 / BLEND);
  };
}

interface Grid {
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  cell: number;
  values: Float64Array;
}

function sample(lobes: Lobe[], spec: TerrainSpec, pad: number): Grid {
  const field = makeField(lobes, spec);
  const nx = Math.ceil((spec.width + pad * 2) / spec.cell) + 1;
  const ny = Math.ceil((spec.height + pad * 2) / spec.cell) + 1;
  const raw = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      // 外周は 0 にして、どの等高線も必ず閉じるようにする。
      const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
      raw[j * nx + i] = edge ? 0 : field(i * spec.cell - pad, j * spec.cell - pad);
    }
  }

  // 山と山の継ぎ目にできる鋭い切れ込みを、軽いぼかしで丸める。
  // 頂上の近くではぼかさないので、頂上の高さは指数 B のまま。
  let blurred = raw;
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const next = new Float64Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        next[k] =
          (blurred[k]! * 4 +
            (blurred[k - 1]! + blurred[k + 1]! + blurred[k - nx]! + blurred[k + nx]!) * 2 +
            blurred[k - nx - 1]! + blurred[k - nx + 1]! + blurred[k + nx - 1]! + blurred[k + nx + 1]!) /
          16;
      }
    }
    blurred = next;
  }
  const values = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const calm = calmAt(lobes, i * spec.cell - pad, j * spec.cell - pad);
      values[k] = raw[k]! + (blurred[k]! - raw[k]!) * calm;
    }
  }
  return { nx, ny, x0: -pad, y0: -pad, cell: spec.cell, values };
}

/** マーチングスクエア。しきい値以上の領域の輪郭を、閉じた輪の配列で返す。 */
function rings(grid: Grid, level: number): Point[][] {
  const { nx, ny, x0, y0, cell, values } = grid;
  const at = (i: number, j: number): number => values[j * nx + i] ?? 0;
  // 辺の番号: 横の辺は偶数、縦の辺は奇数。
  const hEdge = (i: number, j: number): number => (j * nx + i) * 2;
  const vEdge = (i: number, j: number): number => (j * nx + i) * 2 + 1;
  const points = new Map<number, Point>();
  const links = new Map<number, number[]>();

  const cross = (a: number, b: number): number => (level - a) / (b - a);
  const hPoint = (i: number, j: number): number => {
    const key = hEdge(i, j);
    if (!points.has(key)) points.set(key, [x0 + (i + cross(at(i, j), at(i + 1, j))) * cell, y0 + j * cell]);
    return key;
  };
  const vPoint = (i: number, j: number): number => {
    const key = vEdge(i, j);
    if (!points.has(key)) points.set(key, [x0 + i * cell, y0 + (j + cross(at(i, j), at(i, j + 1))) * cell]);
    return key;
  };
  const link = (a: number, b: number): void => {
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const tl = at(i, j);
      const tr = at(i + 1, j);
      const br = at(i + 1, j + 1);
      const bl = at(i, j + 1);
      const code = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = (): number => hPoint(i, j);
      const bottom = (): number => hPoint(i, j + 1);
      const left = (): number => vPoint(i, j);
      const right = (): number => vPoint(i + 1, j);
      switch (code) {
        case 1: case 14: link(left(), bottom()); break;
        case 2: case 13: link(bottom(), right()); break;
        case 3: case 12: link(left(), right()); break;
        case 4: case 11: link(top(), right()); break;
        case 6: case 9: link(top(), bottom()); break;
        case 7: case 8: link(top(), left()); break;
        default: {
          // 鞍部。中央の値で、どちらの対角をつなぐかを決める。
          const centerHigh = (tl + tr + br + bl) / 4 >= level;
          if ((code === 5) === centerHigh) {
            link(top(), left());
            link(bottom(), right());
          } else {
            link(top(), right());
            link(left(), bottom());
          }
        }
      }
    }
  }

  const out: Point[][] = [];
  const seen = new Set<number>();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const ring: Point[] = [];
    let prev = -1;
    let current = start;
    while (!seen.has(current)) {
      seen.add(current);
      ring.push(points.get(current)!);
      const next = (links.get(current) ?? []).find((key) => key !== prev && !seen.has(key));
      if (next === undefined) break;
      prev = current;
      current = next;
    }
    if (ring.length >= 4) out.push(ring);
  }
  return out;
}

/** Ramer–Douglas–Peucker。閉じた輪を、形を保ったまま少ない点にする。 */
function simplify(ring: Point[], tolerance: number): Point[] {
  const keep = new Uint8Array(ring.length);
  // いちばん離れた 2 点を固定して、輪を 2 本の折れ線として間引く。
  let far = 0;
  let farDist = -1;
  ring.forEach(([x, y], i) => {
    const d = (x - ring[0]![0]) ** 2 + (y - ring[0]![1]) ** 2;
    if (d > farDist) {
      farDist = d;
      far = i;
    }
  });
  keep[0] = 1;
  keep[far] = 1;
  const stack: Array<[number, number]> = [[0, far], [far, ring.length]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = ring[a]!;
    const [bx, by] = ring[b % ring.length]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = -1;
    let worstDist = tolerance;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = ring[i]!;
      const d = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
      if (d > worstDist) {
        worstDist = d;
        worst = i;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return ring.filter((_, i) => keep[i] === 1);
}

/** 数の並びを、SVG のパスとして最短の区切りで書く（負の数の前の空白は省ける）。 */
const pack = (values: number[]): string => values.map((value, i) => (i > 0 && value >= 0 ? ` ${value}` : String(value))).join('');

/**
 * 点列の中点を通る 2 次ベジェで、滑らかな閉じたパスにする。
 * 座標は整数に丸め、相対座標で書く（HTML に埋め込む量を減らすため）。
 */
export function smoothPath(ring: Point[]): string {
  const n = ring.length;
  if (n < 3) return '';
  const mid = (a: Point, b: Point): Point => [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)];
  const start = mid(ring[n - 1]!, ring[0]!);
  let [cx, cy] = start;
  let d = `M${pack([cx, cy])}`;
  for (let i = 0; i < n; i++) {
    const control: Point = [Math.round(ring[i]![0]), Math.round(ring[i]![1])];
    const end = i === n - 1 ? start : mid(ring[i]!, ring[(i + 1) % n]!);
    d += `q${pack([control[0] - cx, control[1] - cy, end[0] - cx, end[1] - cy])}`;
    [cx, cy] = end;
  }
  return `${d}z`;
}

function area(ring: Point[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** 等高線と段彩のレイヤーを、低い順に返す。 */
export function buildTerrain(summits: Summit[], spec: TerrainSpec): TerrainLayer[] {
  if (summits.length === 0) return [];
  const lobes = summits.map((summit) => makeLobe(summit, spec.unitRadius, spec.wobble));
  const pad = Math.ceil(Math.max(...lobes.map((lobe) => reach(lobe.height, spec))) + spec.cell * 2);
  const grid = sample(lobes, spec, pad);
  const top = Math.max(...summits.map((summit) => summit.height));
  const minArea = spec.cell * spec.cell * 3;

  const layers: TerrainLayer[] = [];
  const levels = [COAST];
  for (let level = spec.lineStep; level <= top; level += spec.lineStep) levels.push(level);
  for (const level of levels) {
    const d = rings(grid, level)
      .filter((ring) => area(ring) >= minArea)
      .map((ring) => smoothPath(simplify(ring, spec.tolerance)))
      .join('');
    if (d === '') continue;
    const isCoast = level === COAST;
    const isBand = isCoast || level % BAND_STEP === 0;
    layers.push({
      level: isCoast ? 0 : level,
      step: isBand ? (isCoast ? 0 : level / BAND_STEP) : null,
      line: isCoast ? 'coast' : isBand ? 'major' : 'minor',
      d,
    });
  }
  return layers;
}

/** データ不足の職種の丘。高さを持たない記号で、破線の輪を 3 本だけ描く。 */
export function sketchHill(id: string, x: number, y: number, radius: number, wobble: number): string[] {
  const lobe = makeLobe({ id, x, y, height: 1 }, radius, wobble);
  return [1, 0.64, 0.3].map((scale) => {
    const ring: Point[] = [];
    const count = 18;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU;
      const r = lobeRadius(lobe, angle) * scale;
      ring.push([x + Math.cos(angle) * r, y + Math.sin(angle) * r]);
    }
    return smoothPath(ring);
  });
}
