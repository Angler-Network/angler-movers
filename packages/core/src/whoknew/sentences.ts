import type { SubjectMatch } from '../arrival/subject.ts';
import type { NoteDraft } from '../model.ts';
import { plural } from '../note/index.ts';
import type { SeriesFlow } from '../prenews/index.ts';
import type { PoolSummary, WhoKnewNote } from './model.ts';
import { type Ids, present, say, type Tagged } from './say.ts';

type Key = (name: string) => string;

const tradedUsd = (flow: SeriesFlow) => flow.analysis.window.buyUsd + flow.analysis.window.sellUsd;

/**
 * The series a pool is described by: the one whose data holds the whole window; else the one that
 * has the most USD traded in the window, because on a busy pool the series of all trades starts
 * after the window while the large trades reach back into it; a tie goes to all trades. The note and
 * the recorder both read the note, so they share this choice.
 */
export function chooseFlow(flows: readonly SeriesFlow[]): SeriesFlow | undefined {
  const covering = flows.find((flow) => flow.analysis.coverage.windowCovered);
  if (covering) return covering;
  return flows.reduce<SeriesFlow | undefined>(
    (best, flow) => (best === undefined || tradedUsd(flow) > tradedUsd(best) ? flow : best),
    flows.find((flow) => flow.name === 'all'),
  );
}

function coverageSentence(key: Key, covered: boolean, demo: boolean, ids: Ids) {
  const options = { cite: [key('windowCovered')], brief: true };
  if (demo) {
    return say(
      ids,
      'This is recorded demo data, so it is never counted as a complete window: these trades do not cover the whole window.',
      options,
    );
  }
  return say(
    ids,
    covered
      ? 'The trade data covers the whole window.'
      : 'These trades do not cover the whole window, so the figures describe part of it.',
    options,
  );
}

function baselineSentence(key: Key, flow: SeriesFlow, ids: Ids) {
  const { windowCovered, baselineCovered } = flow.analysis.coverage;
  if (windowCovered && baselineCovered) {
    return say(
      ids,
      `In the baseline window [[${key('baselineRange')}]] before it, buys were [[${key('baseline.buyUsd')}]] and sells [[${key('baseline.sellUsd')}]], made by [[${key('baseline.wallets')}]] ${plural(flow.analysis.baseline.wallets, 'wallet')}.`,
    );
  }
  return say(
    ids,
    `The data does not hold the baseline window [[${key('baselineRange')}]], so the flow is not compared with the flow before it.`,
  );
}

function buyerSentences(key: Key, flow: SeriesFlow, ids: Ids) {
  const { largestBuyers } = flow.analysis.window;
  if (largestBuyers.length === 0) {
    return [
      say(
        ids,
        `The data lists no buyer wallet before publication, out of [[${key('window.buyCount')}]] buy ${plural(flow.analysis.window.buyCount, 'trade')}.`,
      ),
    ];
  }
  return largestBuyers.map((_, index) =>
    say(
      ids,
      `Buyer before publication: wallet [[${key(`buyer.${index}.wallet`)}]] bought [[${key(`buyer.${index}.usd`)}]] in the window, and its largest purchase was [[${key(`buyer.${index}.txUsd`)}]], in transaction [[${key(`buyer.${index}.tx`)}]].`,
    ),
  );
}

function afterSentence(pool: string, ids: Ids) {
  const key = (name: string) => `${pool}.after.${name}`;
  return (
    say(
      ids,
      `After publication the pool price went from [[${key('open')}]] to [[${key('close')}]] over [[${key('range')}]], a change of [[${key('change')}]]. In that time it ranged from [[${key('low')}]] to [[${key('high')}]].`,
    ) ??
    say(
      ids,
      `The data has no whole candle after publication for the pool [[${pool}.address]], so it shows no price change after it.`,
    )
  );
}

/** A pool with no trade in the window gets one line, not a page of zeros. */
function emptySentence(pool: string, key: Key, covered: boolean, ids: Ids) {
  return say(
    ids,
    covered
      ? `The data holds no trade of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication.`
      : `The data holds no trade of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication. These trades do not cover the whole window.`,
    { cite: [key('windowCovered')], brief: true },
  );
}

/** What one pool's trades showed before the publication, then what its price did after. */
function poolSentences(pool: string, flow: SeriesFlow, demo: boolean, ids: Ids): Tagged[] {
  const key = (name: string) => `${pool}.${flow.name}.${name}`;
  const { windowCovered } = flow.analysis.coverage;
  const { buyCount, sellCount } = flow.analysis.window;
  if (buyCount + sellCount === 0) {
    return present([emptySentence(pool, key, windowCovered, ids), afterSentence(pool, ids)]);
  }
  const size = flow.name === 'large' ? 'large ' : '';
  return present([
    say(
      ids,
      `Trades of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication.`,
    ),
    flow.name === 'large'
      ? say(ids, 'The figures below count only the large trades of the pool.', {
          cite: [key('windowCovered')],
        })
      : undefined,
    coverageSentence(key, windowCovered, demo, ids),
    say(
      ids,
      `Before publication the data holds [[${key('window.buyCount')}]] ${size}buy ${plural(buyCount, 'trade')} worth [[${key('window.buyUsd')}]] and [[${key('window.sellCount')}]] ${size}sell ${plural(sellCount, 'trade')} worth [[${key('window.sellUsd')}]], made by [[${key('window.wallets')}]] ${plural(flow.analysis.window.wallets, 'wallet')}.`,
    ),
    baselineSentence(key, flow, ids),
    ...buyerSentences(key, flow, ids),
    afterSentence(pool, ids),
  ]);
}

/** The ids of the evidence a view shows in a table: nothing here is computed, every cell is an item. */
function summaryOf(pool: string, flow: SeriesFlow, ids: Ids): PoolSummary | undefined {
  const key = (name: string) => `${pool}.${flow.name}.${name}`;
  const id = (name: string) => ids.get(name);
  const address = id(`${pool}.address`);
  if (!address) return undefined;
  const { buyCount, sellCount, largestBuyers } = flow.analysis.window;
  const after = (name: string) => id(`${pool}.after.${name}`);
  return {
    pool: address,
    series: flow.name,
    empty: buyCount + sellCount === 0,
    window: id(key('windowRange')),
    covered: id(key('windowCovered')),
    buyUsd: id(key('window.buyUsd')),
    buyCount: id(key('window.buyCount')),
    sellUsd: id(key('window.sellUsd')),
    sellCount: id(key('window.sellCount')),
    wallets: id(key('window.wallets')),
    buyers: largestBuyers.flatMap((_, index) => {
      const wallet = id(key(`buyer.${index}.wallet`));
      const usd = id(key(`buyer.${index}.usd`));
      const tx = id(key(`buyer.${index}.tx`));
      const txUsd = id(key(`buyer.${index}.txUsd`));
      return wallet && usd && tx && txUsd ? [{ wallet, usd, tx, txUsd }] : [];
    }),
    ...(after('change') !== undefined && {
      after: {
        range: after('range'),
        open: after('open'),
        close: after('close'),
        change: after('change'),
      },
    }),
  };
}

/** Why the news is about the token, in words: what the sentence names, the figures stay evidence. */
function whySentence(match: SubjectMatch | undefined, hasCoin: boolean, ids: Ids) {
  if (!match) return undefined;
  const where = `the ${match.field} of the news`;
  const name = match.kind === 'symbol' ? 'its symbol' : 'its name';
  return say(
    ids,
    `Angler tagged the news with [[news.tag]]${hasCoin ? ' and names the coin [[news.coin]]' : ''}. The news is linked to this token because ${name} stands as a whole word in ${where}: [[news.match]].`,
  );
}

export interface DraftParts {
  /** Per pool: its key prefix and the series that describes it. */
  pools: readonly { pool: string; flow: SeriesFlow }[];
  demo: boolean;
  /** What made the news about the coin; absent when the subject rule was off. */
  match?: SubjectMatch | undefined;
}

export interface BuiltDraft {
  draft: NoteDraft;
  summary: PoolSummary[];
  why?: WhoKnewNote['why'];
  /** Indexes of the sentences a short post keeps. */
  brief: number[];
}

function whyIds(ids: Ids): NonNullable<WhoKnewNote['why']> {
  const coin = ids.get('news.coin');
  return {
    tag: ids.get('news.tag') ?? '',
    match: ids.get('news.match') ?? '',
    ...(coin && { coin }),
  };
}

/** The note: the news, each pool, and what the data cannot show. Every figure is a placeholder. */
export function buildDraft(parts: DraftParts, ids: Ids): BuiltDraft | undefined {
  const headline = say(ids, '[[token.symbol]]: trades before the news came out');
  const tagged = present([
    say(ids, 'The news [[news.title]] came out at [[news.published]].'),
    say(ids, 'Angler ingested it at [[news.ingested]].'),
    whySentence(parts.match, ids.has('news.coin'), ids),
    ...parts.pools.flatMap(({ pool, flow }) => poolSentences(pool, flow, parts.demo, ids)),
    say(
      ids,
      'This note shows trades in the covered range only. It does not show who owns the wallets or why they traded.',
      { cite: ['news.published'], brief: true },
    ),
  ]);
  if (!headline || tagged.length === 0) return undefined;
  return {
    draft: { headline: headline.sentence.text, sentences: tagged.map((t) => t.sentence) },
    summary: parts.pools.flatMap(({ pool, flow }) => summaryOf(pool, flow, ids) ?? []),
    ...(ids.has('news.tag') && ids.has('news.match') && { why: whyIds(ids) }),
    brief: tagged.flatMap((t, index) => (t.brief ? [index] : [])),
  };
}
