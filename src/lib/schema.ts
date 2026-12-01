// data/ の JSON の型と、ビルド時の検査。
// 取得スクリプトが同じ形で出力すれば、次のビルドで画面が置き換わる。
// design-nexus: keep R19 because the brief requires every dummy week to carry a label that says so, and this validator enforces the wording

export type WeekKind = 'measured-sample' | 'dummy';

export interface Category {
  id: string;
  label: string;
  points: number;
  countedInIndexB: boolean;
}

export interface LexiconBand {
  weight: number;
  terms: string[];
  condition?: string;
  /** この重みに振り分ける基準。 */
  basis?: string;
}

export interface Scoring {
  schemaVersion: 1;
  lexicon: { rule: string; bands: LexiconBand[] };
  categories: Category[];
  postScore: { min: number; max: number };
  indexMultiplier: number;
  minimumRule: { status: 'tentative' | 'fixed'; minRelevant: number; text: string };
  narrators: Array<{ narrator: string; classifiedAs: string }>;
}

export interface Quote {
  text: string;
  speakerLabel: string | null;
}

export interface MeasuredJob {
  id: string;
  displayName: string;
  shortName: string;
  hits7d: number;
  classifiedCount: number;
  classified: Record<string, number>;
  relevantCount: number;
  experienceCount: number;
  indexA: number;
  indexB: number;
  ranked: boolean;
  unrankedReason: string | null;
  keywords: string[];
  quotes: Quote[];
  /** 引用全体への注記（本人の声がほぼ無い、など）。無ければ null。 */
  quotesNote: string | null;
  notes: string[];
}

export interface DummyJob {
  id: string;
  indexB: number;
  ranked: false;
}

interface WeekBase {
  schemaVersion: 1;
  id: string;
  start: string;
  end: string;
  timezone: string;
  label: string;
}

export interface MeasuredWeek extends WeekBase {
  kind: 'measured-sample';
  source: string;
  sampling: { order: string; limitPerJob: number; hasMore: boolean; note: string };
  query: { skeleton: string; language: string; excludeRetweets: boolean };
  /** この週の標本から言えること・言えないこと。 */
  findings: { supported: string[]; unsupported: string[] };
  /** 週全体への注記。 */
  notes: string[];
  jobs: MeasuredJob[];
}

export interface DummyWeek extends WeekBase {
  kind: 'dummy';
  note: string;
  jobs: DummyJob[];
}

export type Week = MeasuredWeek | DummyWeek;

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
// 匿名化の最後の砦。URL と @ハンドルが data/ に入っていたらビルドを止める。
const URL_PATTERN = /https?:\/\//i;
const HANDLE_PATTERN = /(^|[^A-Za-z0-9_])[@＠][A-Za-z0-9_]{2,}/;

type Bag = Record<string, unknown>;

class Checker {
  readonly errors: string[] = [];
  constructor(private readonly file: string) {}

  fail(path: string, message: string): void {
    this.errors.push(`${this.file}: ${path} ${message}`);
  }

  object(value: unknown, path: string): Bag | null {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Bag;
    this.fail(path, 'はオブジェクトにしてください');
    return null;
  }

  text(value: unknown, path: string): string {
    if (typeof value === 'string' && value.trim() !== '') return value;
    this.fail(path, 'は空でない文字列にしてください');
    return '';
  }

  flag(value: unknown, path: string): boolean {
    if (typeof value === 'boolean') return value;
    this.fail(path, 'は true か false にしてください');
    return false;
  }

  count(value: unknown, path: string): number {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
    this.fail(path, 'は 0 以上の整数にしてください');
    return 0;
  }

  num(value: unknown, path: string): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    this.fail(path, 'は数値にしてください');
    return 0;
  }

  index(value: unknown, path: string): number {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) return value;
    this.fail(path, 'は 0〜100 の数値にしてください');
    return 0;
  }

  list(value: unknown, path: string): unknown[] {
    if (Array.isArray(value)) return value;
    this.fail(path, 'は配列にしてください');
    return [];
  }

  texts(value: unknown, path: string): string[] {
    return this.list(value, path).map((item, i) => this.text(item, `${path}[${i}]`));
  }

  /** すべての文字列を走査して、URL と @ハンドルを拒む。 */
  anonymized(value: unknown, path: string): void {
    if (typeof value === 'string') {
      if (URL_PATTERN.test(value)) this.fail(path, 'に URL が含まれています。匿名化してから保存してください');
      if (HANDLE_PATTERN.test(value)) this.fail(path, 'に @ハンドルが含まれています。匿名化してから保存してください');
    } else if (Array.isArray(value)) {
      value.forEach((item, i) => this.anonymized(item, `${path}[${i}]`));
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, item] of Object.entries(value)) this.anonymized(item, path ? `${path}.${key}` : key);
    }
  }

  done(): void {
    if (this.errors.length > 0) {
      throw new Error(`data/ の JSON に問題があります:\n- ${this.errors.join('\n- ')}`);
    }
  }
}

export function parseScoring(raw: unknown, file: string): Scoring {
  const c = new Checker(file);
  c.anonymized(raw, '');
  const root = c.object(raw, '(全体)') ?? {};
  if (root.schemaVersion !== 1) c.fail('schemaVersion', 'は 1 にしてください');

  const lexicon = c.object(root.lexicon, 'lexicon') ?? {};
  const bands = c.list(lexicon.bands, 'lexicon.bands').map((item, i): LexiconBand => {
    const band = c.object(item, `lexicon.bands[${i}]`) ?? {};
    const out: LexiconBand = {
      weight: c.num(band.weight, `lexicon.bands[${i}].weight`),
      terms: c.texts(band.terms, `lexicon.bands[${i}].terms`),
    };
    if (band.condition !== undefined) out.condition = c.text(band.condition, `lexicon.bands[${i}].condition`);
    if (band.basis !== undefined) out.basis = c.text(band.basis, `lexicon.bands[${i}].basis`);
    return out;
  });

  const categories = c.list(root.categories, 'categories').map((item, i): Category => {
    const cat = c.object(item, `categories[${i}]`) ?? {};
    const id = c.text(cat.id, `categories[${i}].id`);
    return {
      id,
      label: c.text(cat.label, `categories[${i}].label`),
      points: c.num(cat.points, `categories[${i}].points`),
      countedInIndexB: c.flag(cat.countedInIndexB, `categories[${i}].countedInIndexB`),
    };
  });
  if (new Set(categories.map((cat) => cat.id)).size !== categories.length) c.fail('categories', 'の id が重複しています');

  const postScore = c.object(root.postScore, 'postScore') ?? {};
  const rule = c.object(root.minimumRule, 'minimumRule') ?? {};
  const status = rule.status === 'fixed' ? 'fixed' : 'tentative';
  if (rule.status !== 'fixed' && rule.status !== 'tentative') c.fail('minimumRule.status', 'は tentative か fixed にしてください');

  const narrators = c.list(root.narrators, 'narrators').map((item, i) => {
    const row = c.object(item, `narrators[${i}]`) ?? {};
    return {
      narrator: c.text(row.narrator, `narrators[${i}].narrator`),
      classifiedAs: c.text(row.classifiedAs, `narrators[${i}].classifiedAs`),
    };
  });

  const scoring: Scoring = {
    schemaVersion: 1,
    lexicon: { rule: c.text(lexicon.rule, 'lexicon.rule'), bands },
    categories,
    postScore: { min: c.num(postScore.min, 'postScore.min'), max: c.num(postScore.max, 'postScore.max') },
    indexMultiplier: c.num(root.indexMultiplier, 'indexMultiplier'),
    minimumRule: {
      status,
      minRelevant: c.count(rule.minRelevant, 'minimumRule.minRelevant'),
      text: c.text(rule.text, 'minimumRule.text'),
    },
    narrators,
  };
  c.done();
  return scoring;
}

export function parseWeek(raw: unknown, file: string, scoring: Scoring): Week {
  const c = new Checker(file);
  c.anonymized(raw, '');
  const root = c.object(raw, '(全体)') ?? {};
  if (root.schemaVersion !== 1) c.fail('schemaVersion', 'は 1 にしてください');

  const id = c.text(root.id, 'id');
  if (id && !ID_PATTERN.test(id)) c.fail('id', 'は半角の英小文字・数字・ハイフンにしてください');
  const expectedName = `${id}.json`;
  if (id && !file.endsWith(`/${expectedName}`)) c.fail('id', `とファイル名（${expectedName}）をそろえてください`);

  const start = c.text(root.start, 'start');
  const end = c.text(root.end, 'end');
  for (const [key, value] of [['start', start], ['end', end]] as const) {
    if (value && !ISO_WITH_OFFSET.test(value)) c.fail(key, 'は 2026-11-23T19:16:00+09:00 の形（時差つき ISO 8601）にしてください');
  }
  if (start && end && !(Date.parse(end) > Date.parse(start))) c.fail('end', 'は start より後にしてください');

  const base = {
    schemaVersion: 1 as const,
    id,
    start,
    end,
    timezone: c.text(root.timezone, 'timezone'),
    label: c.text(root.label, 'label'),
  };
  const jobItems = c.list(root.jobs, 'jobs');

  let week: Week;
  if (root.kind === 'dummy') {
    if (base.label && !base.label.includes('ダミー')) c.fail('label', 'は kind が dummy の週では「ダミー」を含めてください（例: サンプル（ダミー）データ）');
    week = {
      ...base,
      kind: 'dummy',
      note: c.text(root.note, 'note'),
      jobs: jobItems.map((item, i): DummyJob => {
        const job = c.object(item, `jobs[${i}]`) ?? {};
        if (job.ranked !== false) c.fail(`jobs[${i}].ranked`, 'は dummy の週では false にしてください（ダミーを順位の根拠にしない）');
        return { id: c.text(job.id, `jobs[${i}].id`), indexB: c.index(job.indexB, `jobs[${i}].indexB`), ranked: false };
      }),
    };
  } else if (root.kind === 'measured-sample') {
    const sampling = c.object(root.sampling, 'sampling') ?? {};
    const query = c.object(root.query, 'query') ?? {};
    const findings = c.object(root.findings, 'findings') ?? {};
    week = {
      ...base,
      kind: 'measured-sample',
      source: c.text(root.source, 'source'),
      sampling: {
        order: c.text(sampling.order, 'sampling.order'),
        limitPerJob: c.count(sampling.limitPerJob, 'sampling.limitPerJob'),
        hasMore: c.flag(sampling.hasMore, 'sampling.hasMore'),
        note: c.text(sampling.note, 'sampling.note'),
      },
      query: {
        skeleton: c.text(query.skeleton, 'query.skeleton'),
        language: c.text(query.language, 'query.language'),
        excludeRetweets: c.flag(query.excludeRetweets, 'query.excludeRetweets'),
      },
      findings: {
        supported: c.texts(findings.supported, 'findings.supported'),
        unsupported: c.texts(findings.unsupported, 'findings.unsupported'),
      },
      notes: root.notes === undefined ? [] : c.texts(root.notes, 'notes'),
      jobs: jobItems.map((item, i) => parseMeasuredJob(c, item, `jobs[${i}]`, scoring)),
    };
  } else {
    c.fail('kind', 'は measured-sample か dummy にしてください');
    week = { ...base, kind: 'dummy', note: '', jobs: [] };
  }

  const ids = week.jobs.map((job) => job.id);
  if (new Set(ids).size !== ids.length) c.fail('jobs', 'の id が重複しています');
  c.done();
  return week;
}

function parseMeasuredJob(c: Checker, item: unknown, path: string, scoring: Scoring): MeasuredJob {
  const job = c.object(item, path) ?? {};
  const id = c.text(job.id, `${path}.id`);
  if (id && !ID_PATTERN.test(id)) c.fail(`${path}.id`, 'は半角の英小文字・数字・ハイフンにしてください（URL の一部になります）');

  const classifiedRaw = c.object(job.classified, `${path}.classified`) ?? {};
  const classified: Record<string, number> = {};
  for (const cat of scoring.categories) classified[cat.id] = c.count(classifiedRaw[cat.id], `${path}.classified.${cat.id}`);
  for (const key of Object.keys(classifiedRaw)) {
    if (!(key in classified)) c.fail(`${path}.classified.${key}`, 'は scoring.json の categories にありません');
  }

  const classifiedCount = c.count(job.classifiedCount, `${path}.classifiedCount`);
  const relevantCount = c.count(job.relevantCount, `${path}.relevantCount`);
  const experienceCount = c.count(job.experienceCount, `${path}.experienceCount`);
  const total = Object.values(classified).reduce((sum, n) => sum + n, 0);
  const excluded = scoring.categories.filter((cat) => !cat.countedInIndexB).reduce((sum, cat) => sum + (classified[cat.id] ?? 0), 0);
  if (total !== classifiedCount) c.fail(`${path}.classified`, `の合計（${total}）が classifiedCount（${classifiedCount}）と合いません`);
  if (relevantCount !== classifiedCount - excluded) c.fail(`${path}.relevantCount`, `は classifiedCount から宣伝・無関係を引いた値（${classifiedCount - excluded}）にしてください`);
  if ('experience' in classified && experienceCount !== classified.experience) c.fail(`${path}.experienceCount`, `は classified.experience（${classified.experience}）と同じにしてください`);

  const ranked = c.flag(job.ranked, `${path}.ranked`);
  let unrankedReason: string | null = null;
  if (!ranked) unrankedReason = c.text(job.unrankedReason, `${path}.unrankedReason`);
  else if (job.unrankedReason !== null && job.unrankedReason !== undefined) c.fail(`${path}.unrankedReason`, 'は ranked が true のとき null にしてください');

  const quotes = c.list(job.quotes, `${path}.quotes`).map((q, i): Quote => {
    const quote = c.object(q, `${path}.quotes[${i}]`) ?? {};
    const label = quote.speakerLabel;
    return {
      text: c.text(quote.text, `${path}.quotes[${i}].text`),
      speakerLabel: label === null || label === undefined ? null : c.text(label, `${path}.quotes[${i}].speakerLabel`),
    };
  });
  if (quotes.length > 2) c.fail(`${path}.quotes`, 'は 2 件までにしてください');

  const displayName = c.text(job.displayName, `${path}.displayName`);
  return {
    id,
    displayName,
    shortName: job.shortName === undefined ? displayName : c.text(job.shortName, `${path}.shortName`),
    hits7d: c.count(job.hits7d, `${path}.hits7d`),
    classifiedCount,
    classified,
    relevantCount,
    experienceCount,
    indexA: c.index(job.indexA, `${path}.indexA`),
    indexB: c.index(job.indexB, `${path}.indexB`),
    ranked,
    unrankedReason,
    keywords: c.texts(job.keywords, `${path}.keywords`),
    quotes,
    quotesNote: job.quotesNote === null || job.quotesNote === undefined ? null : c.text(job.quotesNote, `${path}.quotesNote`),
    notes: job.notes === undefined ? [] : c.texts(job.notes, `${path}.notes`),
  };
}
