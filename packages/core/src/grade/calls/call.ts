import { LOOKBACK_SEC, liveFeatures } from '../../backtest/table/live.ts';
import type { Config } from '../../config/config.ts';
import type { Evidence, Move, NoteSection, Source } from '../../data-model.ts';
import { PRICE_CHANGE_LABEL } from '../../evidence/items/coingecko-items.ts';
import { sourceOf } from '../../evidence/items/source.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { errorName } from '../../util/error-name.ts';
import { withoutTrailingSlash } from '../../util/net/url.ts';
import { iso, MS_PER_SEC } from '../../util/time.ts';
import { poolOf } from '../grading/pool.ts';
import { asOfFeatures, type FeatureRow } from '../model/features.ts';
import { type Pipeline, scoreFeatures, stated } from '../model/pipeline.ts';
import { type Driver, type ThreeCalls, threeCallsSchema } from '../schema/expectation-schema.ts';
import { type FigureItem, figureOf } from './call-figures.ts';
import { recordSentences } from './call-record.ts';

/**
 * The three calls of a note, the evidence items they name as their drivers and the held-out record
 * they are measured by, to be added to the note's evidence; `record` is the sentences that state it.
 */
export type Calls = {
  expectation: ThreeCalls;
  evidence: Evidence[];
  record: NoteSection['sentences'];
  /** The stored item that holds the fall which counts as a sharp drop: the edge the risk call is judged by. */
  crash: string;
};

/** The track record page of the web view when the note base URL is set, else the results file. */
function recordUrl({ noteBaseUrl, grade }: Pick<Config, 'noteBaseUrl' | 'grade'>): string {
  return noteBaseUrl ? `${withoutTrailingSlash(noteBaseUrl)}/${GRADES_PATH}` : grade.resultsUrl;
}

type Features = Record<string, number | null>;

const GRADES_PATH = 'grades';

/** The signs that pushed the predicted class up the most: weight times the standardized value, positive only. */
function contributions({ model }: Pipeline, predicted: string, features: Features) {
  const weights = model.heads[predicted]?.weights ?? [];
  return model.features
    .map((feature, j) => {
      const value = features[feature];
      const z =
        typeof value === 'number' ? (value - (model.means[j] ?? 0)) / (model.stds[j] ?? 1) : 0;
      return { feature, contribution: (weights[j] ?? 0) * z };
    })
    .filter(({ contribution }) => contribution > 0)
    .sort((a, b) => b.contribution - a.contribution);
}

/** The features of the move as they were at the note, from the candles of its pool; undefined when they cannot be read. */
async function liveRow(
  move: Move,
  config: Config,
  coingecko: Pick<CoingeckoSource, 'ohlcv' | 'trades' | 'tokenPools' | 'poolPageUrl'>,
  pool: string,
  at: string,
  warn: (message: string) => void,
): Promise<FeatureRow | undefined> {
  try {
    const pools = await coingecko.tokenPools(move.token.mint);
    const createdAt =
      pools.data.data.find((p) => p.attributes.address === pool)?.attributes.pool_created_at ??
      null;
    const live = await liveFeatures(coingecko, config, {
      pool,
      window: move.window,
      at: new Date(at),
      createdAt,
    });
    if (!live) return undefined;
    return { ...live, window: move.window, moveDirection: move.changePct > 0 ? 'up' : 'down' };
  } catch (error) {
    warn(`calls: could not read the candles of ${move.token.symbol}: ${errorName(error)}`);
    return undefined;
  }
}

/**
 * The calls of one note, from the models of `backtest/model.json` scored on the features of the move
 * as they were at the note: computed from live candles by the function the recorder used for the
 * table. Size and risk always stand. The direction is stated only when the model is sure enough; with
 * the committed model it never is (no threshold made it beat its baselines on the held-out moves), so
 * it says "unclear". The driving signs become stored evidence items of the pool's candles, so every
 * figure of the note traces to an item. Undefined when the candles cannot be read: a note that does
 * not know its inputs states no call.
 */
export async function expectCalls(
  evidence: readonly Evidence[],
  move: Move,
  config: Config,
  coingecko: Pick<CoingeckoSource, 'ohlcv' | 'trades' | 'tokenPools' | 'poolPageUrl'>,
  warn: (message: string) => void = console.warn,
): Promise<Calls | undefined> {
  const change = evidence.find((e) => e.kind === 'price_change' && e.label === PRICE_CHANGE_LABEL);
  const pool = poolOf(evidence);
  if (!change || !pool) return undefined;
  const { backtest, grade } = config;
  const file = grade.model;
  const at = change.source.fetchedAt;

  const row = await liveRow(move, config, coingecko, pool, at, warn);
  if (!row) return undefined;

  const features = asOfFeatures(row);
  const items: Evidence[] = [];
  const idOf = new Map<string, string>();
  const firstId = Math.max(0, ...evidence.map((e) => Number(e.id.slice(1)))) + 1;
  const source = sourceOf(
    {
      endpoint: `/onchain/networks/${config.coingecko.network}/pools/${pool}/ohlcv/minute`,
      pageUrl: coingecko.poolPageUrl(pool),
    },
    at,
  );
  /** One stored item for each figure a driver or the record names, however many calls or features use it. */
  const storeFrom =
    (from: Source) =>
    ({ kind, label, unit, value }: FigureItem): string => {
      const known = idOf.get(label);
      if (known) return known;
      const id = `e${firstId + items.length}`;
      items.push({ id, kind, label, value, unit, source: from });
      idOf.set(label, id);
      return id;
    };
  const store = storeFrom(source);

  const drivers = (pipeline: Pipeline, predicted: string): Driver[] => {
    const named = new Map<string, Driver>();
    for (const { feature, contribution } of contributions(pipeline, predicted, features)) {
      const figure = figureOf(feature, row, grade.candleSec);
      const key = figure?.items.map(({ label }) => label).join('|');
      if (!figure || !key || named.has(key)) continue;
      const ids = figure.items.map(store);
      named.set(key, { feature, contribution, evidence: ids, phrase: figure.phrase(ids) });
      if (named.size === grade.callDrivers) break;
    }
    return [...named.values()];
  };

  const pipelines = {
    size: { model: file.size.model, filter: file.size.filter },
    risk: { model: file.risk.model, filter: file.risk.filter },
    direction: { model: file.continuation.model, filter: file.continuation.filter },
  };
  const size = scoreFeatures(pipelines.size, { features });
  const risk = scoreFeatures(pipelines.risk, { features });
  const direction = scoreFeatures(pipelines.direction, { features });
  const said = stated(direction, file.continuation.threshold);

  const parsed = threeCallsSchema.safeParse({
    rule: 'three_calls',
    at,
    pool,
    model: file.trainUntil,
    moveDirection: row.moveDirection,
    edges: {
      flatPct: backtest.sizeFlatPct,
      largePct: backtest.sizeLargePct,
      crashPct: backtest.crashPct,
    },
    size: {
      predicted: size.predicted,
      confidence: size.confidence,
      drivers: drivers(pipelines.size, size.predicted),
    },
    risk: {
      predicted: risk.predicted,
      confidence: risk.confidence,
      drivers: drivers(pipelines.risk, risk.predicted),
    },
    direction: {
      call: said ?? 'unclear',
      confidence: direction.confidence,
      drivers: said ? drivers(pipelines.direction, said) : [],
    },
    evidence: [change.id, ...items.map((item) => item.id)],
  });
  if (!parsed.success) {
    warn(`calls: the model gave a call the note cannot hold for ${move.token.symbol}`);
    return undefined;
  }
  const atMs = Date.parse(at);
  const fromRecord = storeFrom({
    provider: 'backtest',
    url: recordUrl(config),
    endpoint: grade.resultsFile,
    fetchedAt: at,
  });
  const record = recordSentences(
    config.grade.results,
    `${iso(atMs - LOOKBACK_SEC * MS_PER_SEC)} to ${at}`,
    { record: fromRecord, candles: store },
  );
  const crash = fromRecord({
    kind: 'track_record',
    label: 'Fall of the lowest price of the hour that counts as a sharp drop',
    unit: 'pct',
    value: backtest.crashPct,
  });
  return { expectation: parsed.data, evidence: items, record, crash };
}
