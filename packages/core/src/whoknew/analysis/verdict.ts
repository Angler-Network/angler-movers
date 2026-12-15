import type { Evidence } from '../../data-model.ts';
import { MS_PER_SEC, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import type { PoolSummary, WhoKnewNote } from '../note-schema.ts';

/** What the trades before the news were, by fixed rules over stored figures; the model writes none of it. */
export type VerdictLabel =
  | 'unusual-buying'
  | 'unusual-selling'
  | 'nothing-unusual'
  | 'not-enough-data';

export const VERDICT_TEXT: Record<VerdictLabel, string> = {
  'unusual-buying': 'Unusual buying before',
  'unusual-selling': 'Unusual selling before',
  'nothing-unusual': 'Nothing unusual',
  'not-enough-data': 'Not enough data',
};

export interface VerdictRules {
  /** Buys (or sells) must be at least this many times the other side. */
  ratio: number;
  /** Buys (or sells) must be at least this many USD. */
  minUsd: number;
}

/** A figure of the verdict: the label a view shows and the stored item it reads. */
export interface VerdictTile {
  label: string;
  id: string;
  /** The figure is zero: a view says "none", not "$0.00". */
  none?: boolean;
}

export interface Verdict {
  label: VerdictLabel;
  /** Placeholders `{eN}` for each figure, as a note sentence: render it like one. */
  text: string;
  /** The one-line form of the card, with placeholders too. */
  short: string;
  /** Every item the text and the tiles rest on. */
  evidence: string[];
  tiles: VerdictTile[];
}

type Input = Pick<WhoKnewNote, 'summary' | 'evidence' | 'token'>;

export const numberOf = (
  byId: ReadonlyMap<string, Pick<Evidence, 'value'>>,
  id: string | undefined,
) => {
  const value = id === undefined ? undefined : byId.get(id)?.value;
  return typeof value === 'number' ? value : undefined;
};

/** The length in seconds of an item whose value is `<start> to <end>`. */
function lengthSec(
  byId: ReadonlyMap<string, Evidence>,
  id: string | undefined,
): number | undefined {
  const value = id === undefined ? undefined : byId.get(id)?.value;
  if (typeof value !== 'string') return undefined;
  const [from, to] = value.split(' to ').map(Date.parse);
  return from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)
    ? undefined
    : Math.round((to - from) / MS_PER_SEC);
}

/** A length in everyday words: "hour", "15 minutes". Undefined when it is neither whole hours nor whole minutes. */
function phrase(sec: number): string | undefined {
  if (sec === SEC_PER_HOUR) return 'hour';
  if (sec % SEC_PER_HOUR === 0) return `${sec / SEC_PER_HOUR} hours`;
  if (sec % SEC_PER_MIN === 0)
    return sec === SEC_PER_MIN ? 'minute' : `${sec / SEC_PER_MIN} minutes`;
  return undefined;
}

/** "buys were $8.85K and sells $684.00"; a side with nothing is said as "there were no sells", never as a zero. */
function sides(buy: number, buyId: string, sell: number, sellId: string): string {
  if (buy === 0 && sell === 0) return 'there were no trades';
  const buys = buy === 0 ? 'there were no buys' : `buys were {${buyId}}`;
  const sells =
    sell === 0 ? 'there were no sells' : `${buy === 0 ? 'sells were' : 'sells'} {${sellId}}`;
  return `${buys} and ${sells}`;
}

/** The pool the verdict speaks of, and the note leads with: the one with the most USD traded before the news. */
export function leadPool(
  summary: readonly PoolSummary[],
  byId: ReadonlyMap<string, Pick<Evidence, 'value'>>,
) {
  const traded = (pool: PoolSummary) =>
    (numberOf(byId, pool.buyUsd) ?? 0) + (numberOf(byId, pool.sellUsd) ?? 0);
  return summary
    .filter((pool) => !pool.empty)
    .reduce<PoolSummary | undefined>(
      (best, pool) => (best === undefined || traded(pool) > traded(best) ? pool : best),
      undefined,
    );
}

const isYes = (byId: ReadonlyMap<string, Evidence>, id: string | undefined) =>
  id !== undefined && byId.get(id)?.value === 'yes';

/**
 * The verdict of a note, from the items its summary points to. Undefined where no pool holds a
 * trade, or the note has no summary. The label needs the whole window and a whole baseline; with
 * less, the label says so and the sentence says how much the data covers. A figure is a stored
 * item; the only numbers the template adds are the lengths of the periods, read from the items
 * that hold them.
 */
export function verdictOf(note: Input, rules: VerdictRules): Verdict | undefined {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const pool = leadPool(note.summary ?? [], byId);
  if (!pool?.buyUsd || !pool.sellUsd || !pool.wallets) return undefined;
  const buy = numberOf(byId, pool.buyUsd);
  const sell = numberOf(byId, pool.sellUsd);
  if (buy === undefined || sell === undefined) return undefined;

  const whole = isYes(byId, pool.covered);
  const { baseline, after } = pool;
  const baselineWhole = baseline !== undefined && isYes(byId, baseline.covered);
  const baseBuy = baselineWhole ? numberOf(byId, baseline.buyUsd) : undefined;
  const baseSell = baselineWhole ? numberOf(byId, baseline.sellUsd) : undefined;
  const compared = whole && baseBuy !== undefined && baseSell !== undefined;

  const label: VerdictLabel = !compared
    ? 'not-enough-data'
    : buy >= rules.minUsd && buy >= rules.ratio * sell && buy >= baseBuy
      ? 'unusual-buying'
      : sell >= rules.minUsd && sell >= rules.ratio * buy && sell >= baseSell
        ? 'unusual-selling'
        : 'nothing-unusual';

  const windowLength = lengthSec(byId, pool.window);
  const before = windowLength === undefined ? undefined : phrase(windowLength);
  const period = before ? `the ${before} before the article` : 'the period before the article';
  const symbol = note.token.symbol;
  const when = whole ? period : `part of ${period}`;

  const wallets = numberOf(byId, pool.wallets);
  const parts = [
    `${whole ? 'In' : 'The trade data covers only part of'} ${period}${whole ? ',' : `${pool.covers ? ` ({${pool.covers}})` : ''}. In it,`} {${pool.wallets}} ${wallets === 1 ? 'wallet' : 'wallets'} traded ${symbol}: ${sides(buy, pool.buyUsd, sell, pool.sellUsd)}.`,
  ];
  const evidence = [pool.wallets, pool.buyUsd, pool.sellUsd];
  if (pool.window) evidence.push(pool.window);
  if (!whole && pool.covers) evidence.push(pool.covers);
  if (baseline && baselineWhole && baseline.buyUsd && baseline.sellUsd) {
    const baseLength = lengthSec(byId, baseline.range);
    const baseWords = baseLength === undefined ? undefined : phrase(baseLength);
    parts.push(
      `In ${baseWords ? `the ${baseWords}` : 'the period'} before that, ${sides(baseBuy ?? 1, baseline.buyUsd, baseSell ?? 1, baseline.sellUsd)}.`,
    );
    evidence.push(baseline.buyUsd, baseline.sellUsd, baseline.range);
  } else if (whole && !baselineWhole) {
    // The window is whole, so the label rests on the period before it: say why that period cannot rate it.
    const baseLength = lengthSec(byId, baseline?.range);
    const baseWords = baseLength === undefined ? undefined : phrase(baseLength);
    parts.push(
      `The trade data does not cover the whole ${baseWords ?? 'period'} before that, so the flow is not compared with it.`,
    );
    if (baseline?.range) evidence.push(baseline.range);
    if (baseline?.covered) evidence.push(baseline.covered);
  }
  if (after?.change) {
    const horizonLength = lengthSec(byId, after.horizon);
    const horizon = horizonLength === undefined ? undefined : phrase(horizonLength);
    const passed = isYes(byId, after.complete);
    const span = horizon ? `the ${horizon}` : 'the period';
    parts.push(
      `${passed ? `In ${span} after` : `So far, in the part of ${span} after that has passed`}, the pool price changed {${after.change}}.`,
    );
    evidence.push(after.change);
    if (after.horizon) evidence.push(after.horizon);
    if (after.complete) evidence.push(after.complete);
  }

  const tiles: VerdictTile[] = [
    { label: 'Bought', id: pool.buyUsd, none: buy === 0 },
    { label: 'Sold', id: pool.sellUsd, none: sell === 0 },
    { label: 'Wallets', id: pool.wallets },
    ...(baseline?.buyUsd && baselineWhole
      ? [
          {
            label: 'Bought before that',
            id: baseline.buyUsd,
            none: numberOf(byId, baseline.buyUsd) === 0,
          },
        ]
      : []),
    ...(after?.change ? [{ label: 'Price after', id: after.change }] : []),
  ];
  const short = `${buy === 0 ? 'Bought nothing' : `Bought {${pool.buyUsd}}`}, ${sell === 0 ? 'sold nothing' : `sold {${pool.sellUsd}}`} in ${when}`;
  return { label, text: parts.join(' '), short, evidence: [...new Set(evidence)], tiles };
}
