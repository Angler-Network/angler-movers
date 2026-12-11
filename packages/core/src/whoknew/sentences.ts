import type { SubjectMatch } from '../arrival/subject.ts';
import { matchPlace } from '../arrival/translation.ts';
import type { NoteDraft } from '../model.ts';
import { plural } from '../note/index.ts';
import type { SeriesFlow } from '../prenews/index.ts';
import type { Receiver } from '../sources/solana/index.ts';
import type { After } from './after.ts';
import type { PoolSummary, WhoKnewNote } from './model.ts';
import { type Ids, present, say, type Tagged } from './say.ts';

type Key = (name: string) => string;

const tradedUsd = (flow: SeriesFlow) => flow.analysis.window.buyUsd + flow.analysis.window.sellUsd;
const tradesInWindow = (flow: SeriesFlow) =>
  flow.analysis.window.buyCount + flow.analysis.window.sellCount > 0;

/**
 * The series a pool is described by. A series that holds trades in the window wins over one that
 * holds none, even if the empty one covers the window: "no trade above the threshold" must not
 * hide the smaller trades of the other series. Among the candidates, the one whose data holds the
 * whole window; else the one that has the most USD traded in the window, because on a busy pool
 * the series of all trades starts after the window while the large trades reach back into it; a
 * tie goes to all trades. The note and the recorder both read the note, so they share this choice.
 */
export function chooseFlow(flows: readonly SeriesFlow[]): SeriesFlow | undefined {
  const traded = flows.filter(tradesInWindow);
  const candidates = traded.length > 0 ? traded : flows;
  const covering = candidates.find((flow) => flow.analysis.coverage.windowCovered);
  if (covering) return covering;
  return candidates.reduce<SeriesFlow | undefined>(
    (best, flow) => (best === undefined || tradedUsd(flow) > tradedUsd(best) ? flow : best),
    candidates.find((flow) => flow.name === 'all'),
  );
}

/** The series in words: "all trades" or "trades above [[min]] only", with its evidence placeholder. */
const seriesName = (flow: SeriesFlow, key: Key) =>
  flow.name === 'large' ? `trades above [[${key('series.minUsd')}]] only` : 'all trades';

/** Why a window whose data starts early enough is still not covered, when the data ends before the publication. */
const endReason = (key: Key, ids: Ids) =>
  ids.has(key('dataEnd')) ? ` The data ends [[${key('dataEnd')}]].` : '';

function coverageSentence(key: Key, flow: SeriesFlow, demo: boolean, ids: Ids) {
  const options = { cite: [key('windowCovered')], brief: true };
  const covered = flow.analysis.coverage.windowCovered;
  const large = flow.name === 'large';
  if (demo) {
    return say(
      ids,
      `This is recorded demo data, so it is never counted as a complete window: these trades${large ? ` above [[${key('series.minUsd')}]]` : ''} do not cover the whole window.`,
      options,
    );
  }
  if (large) {
    return say(
      ids,
      covered
        ? `The data of trades above [[${key('series.minUsd')}]] covers the whole window. It does not cover smaller trades.`
        : `These trades above [[${key('series.minUsd')}]] do not cover the whole window, so the figures describe part of it.${endReason(key, ids)} They do not cover smaller trades.`,
      options,
    );
  }
  return say(
    ids,
    covered
      ? 'The trade data covers the whole window.'
      : `These trades do not cover the whole window, so the figures describe part of it.${endReason(key, ids)}`,
    options,
  );
}

function baselineSentence(key: Key, flow: SeriesFlow, ids: Ids) {
  const { windowCovered, baselineCovered } = flow.analysis.coverage;
  if (windowCovered && baselineCovered) {
    return say(
      ids,
      `In the baseline window [[${key('baselineRange')}]] before it, among ${seriesName(flow, key)}, buys were [[${key('baseline.buyUsd')}]] and sells [[${key('baseline.sellUsd')}]], made by [[${key('baseline.wallets')}]] ${plural(flow.analysis.baseline.wallets, 'wallet')}.`,
    );
  }
  return say(
    ids,
    `Among ${seriesName(flow, key)}, the data does not hold the baseline window [[${key('baselineRange')}]], so the flow is not compared with the flow before it.`,
  );
}

/** Who received the token in each listed buyer's largest purchase; undefined where the transaction did not settle it. */
type Receivers = readonly (Receiver | undefined)[];

/**
 * A listed wallet is the signer of its transactions. The note calls it a buyer only where the
 * transaction shows it, or the wallet it credited, received the token; else it is a signer.
 */
function buyerSentences(key: Key, flow: SeriesFlow, receivers: Receivers, ids: Ids) {
  const { largestBuyers, boughtAndSold, buyCount } = flow.analysis.window;
  const listed = largestBuyers.map((buyer, index) => {
    const name = (field: string) => key(`buyer.${index}.${field}`);
    const sold = `The same signer sold [[${name('soldUsd')}]] in [[${name('soldCount')}]] sell ${plural(buyer.soldCount, 'trade')} in the window.`;
    const receiver = receivers[index];
    if (receiver?.status === 'other') {
      return say(
        ids,
        `Buyer before publication: wallet [[${name('receiver')}]] received the token in transaction [[${name('tx')}]], which wallet [[${name('wallet')}]] signed. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold}`,
        { brief: true },
      );
    }
    if (receiver?.status === 'same') {
      return say(
        ids,
        `Buyer before publication: wallet [[${name('wallet')}]] signed transaction [[${name('tx')}]] and received the token in it. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold}`,
        { cite: [name('receiver')], brief: true },
      );
    }
    return say(
      ids,
      `Signer of buys before publication: wallet [[${name('wallet')}]] signed transaction [[${name('tx')}]]. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold} The data does not show which wallet received the token.`,
      { brief: true },
    );
  });
  const both = boughtAndSold.map((buyer, index) => {
    const name = (field: string) => key(`both.${index}.${field}`);
    return say(
      ids,
      `Bought and sold in the window: wallet [[${name('wallet')}]] signed buys worth [[${name('usd')}]] and [[${name('soldCount')}]] sell ${plural(buyer.soldCount, 'trade')} worth [[${name('soldUsd')}]]. It sold as much as it bought or more, so the note does not list it as a buyer before publication.`,
    );
  });
  if (listed.length === 0 && both.length === 0) {
    return [
      say(
        ids,
        `The data lists no wallet that bought [[${key('buyers.minUsd')}]] or more before publication, out of [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')}.`,
        { brief: true },
      ),
    ];
  }
  if (listed.length === 0) {
    return [
      say(
        ids,
        `The data lists no buyer before publication: no wallet bought [[${key('buyers.minUsd')}]] or more and more than it sold, out of [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')}.`,
        { brief: true },
      ),
      ...both,
    ];
  }
  return [...listed, ...both];
}

/** The sentences about the price after of one pool: its measure and horizon, or why there is none. */
export function afterSentences(
  pool: string,
  { candles, complete, read }: Chosen['after'],
  ids: Ids,
): Tagged[] {
  const key = (name: string) => `${pool}.after.${name}`;
  const horizon = complete
    ? `The horizon of the price after publication is [[${key('horizon')}]], and it had passed when the data was read.`
    : `The horizon of the price after publication is [[${key('horizon')}]]. It had not passed when the data was read, so the price after covers only part of it.`;
  const measured = say(
    ids,
    `After publication the pool price went from [[${key('open')}]] to [[${key('close')}]] over [[${key('range')}]], measured on [[${key('candles')}]] ${plural(candles, 'candle')}, a change of [[${key('change')}]]. In that time it ranged from [[${key('low')}]] to [[${key('high')}]].`,
    { brief: true },
  );
  const noPrice = say(
    ids,
    read
      ? `The data has no whole candle after publication for the pool [[${pool}.address]] within the horizon, so it shows no price change after it.`
      : `The candles of the pool [[${pool}.address]] could not be read, so the note shows no price change after publication.`,
    { brief: true },
  );
  // The horizon is the first thing a short post drops: the range of the candles already says what the price covers.
  const horizonNote = say(ids, horizon, { cite: [key('complete')] });
  return present([measured ?? noPrice, horizonNote]).map((tagged) => ({ ...tagged, after: pool }));
}

/**
 * A pool with no trade in the window gets one line, not a page of zeros. "Holds no trade" is said
 * only of a window the data covers; where the data starts after the window starts, the line says
 * there is no data for the window and, outside demo mode, when the data starts. A recording has no
 * real range, so it gives no start.
 */
function emptySentence(
  pool: string,
  flow: SeriesFlow,
  key: Key,
  { demo, anyFlow }: { demo: boolean; anyFlow: boolean },
  ids: Ids,
) {
  const { windowCovered, from } = flow.analysis.coverage;
  const noData = !windowCovered && from > flow.analysis.windowStart;
  // A pool with no data is the first card a short post drops, unless no pool of the note has any.
  const options = { cite: [key('windowCovered')], brief: !noData || !anyFlow };
  const scope =
    flow.name === 'large' ? ` above [[${key('series.minUsd')}]] and nothing smaller` : '';
  if (noData) {
    return say(
      ids,
      demo
        ? `The recorded trades of the pool [[${pool}.address]]${scope} do not reach back to the window [[${key('windowRange')}]] before publication, so the note has no data for it and shows no figure for it.`
        : `The trade data of the pool [[${pool}.address]]${scope} starts at [[${key('dataStart')}]]; trades before it were not read. The window [[${key('windowRange')}]] before publication begins earlier, so the note has no data for it and shows no figure for it.`,
      options,
    );
  }
  if (!windowCovered) {
    return say(
      ids,
      `The data holds no trade${flow.name === 'large' ? ` above [[${key('series.minUsd')}]]` : ''} of the pool [[${pool}.address]] in the part of the window [[${key('windowRange')}]] before publication that it covers. It does not cover the whole window${flow.name === 'large' ? ' or smaller trades' : ''}.${endReason(key, ids)}`,
      options,
    );
  }
  return say(
    ids,
    flow.name === 'large'
      ? `The data holds no trade above [[${key('series.minUsd')}]] of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication. It does not cover smaller trades.`
      : `The data holds no trade of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication.`,
    options,
  );
}

/** What one pool's trades showed before the publication, then what its price did after. */
function poolSentences(
  { pool, flow, receivers, after }: Chosen,
  context: { demo: boolean; anyFlow: boolean },
  ids: Ids,
): Tagged[] {
  const { demo } = context;
  const key = (name: string) => `${pool}.${flow.name}.${name}`;
  const { buyCount, sellCount } = flow.analysis.window;
  if (buyCount + sellCount === 0) {
    return present([
      emptySentence(pool, flow, key, context, ids),
      ...afterSentences(pool, after, ids),
    ]);
  }
  return present([
    say(
      ids,
      `Trades of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication (${seriesName(flow, key)}).`,
      { brief: true },
    ),
    coverageSentence(key, flow, demo, ids),
    say(
      ids,
      `Before publication, among ${seriesName(flow, key)}, the data holds [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')} worth [[${key('window.buyUsd')}]] and [[${key('window.sellCount')}]] sell ${plural(sellCount, 'trade')} worth [[${key('window.sellUsd')}]], made by [[${key('window.wallets')}]] ${plural(flow.analysis.window.wallets, 'wallet')}.`,
      { brief: true },
    ),
    baselineSentence(key, flow, ids),
    ...buyerSentences(key, flow, receivers, ids),
    ...afterSentences(pool, after, ids),
  ]);
}

/** The ids of the evidence a view shows in a table: nothing here is computed, every cell is an item. */
function summaryOf(
  pool: string,
  flow: SeriesFlow,
  demo: boolean,
  ids: Ids,
): PoolSummary | undefined {
  const key = (name: string) => `${pool}.${flow.name}.${name}`;
  const id = (name: string) => ids.get(name);
  const address = id(`${pool}.address`);
  if (!address) return undefined;
  const { buyCount, sellCount, largestBuyers, boughtAndSold } = flow.analysis.window;
  const { windowCovered, from } = flow.analysis.coverage;
  const dataFor = windowCovered ? 'whole' : from > flow.analysis.windowStart ? 'none' : 'part';
  const dataStart = dataFor === 'none' && !demo ? id(key('dataStart')) : undefined;
  const dataEnd = id(key('dataEnd'));
  return {
    pool: address,
    series: flow.name,
    minTrade: id(key('series.minUsd')),
    empty: buyCount + sellCount === 0,
    dataFor,
    ...(dataStart && { dataStart }),
    ...(dataEnd && { dataEnd }),
    window: id(key('windowRange')),
    covered: id(key('windowCovered')),
    buyUsd: id(key('window.buyUsd')),
    buyCount: id(key('window.buyCount')),
    sellUsd: id(key('window.sellUsd')),
    sellCount: id(key('window.sellCount')),
    wallets: id(key('window.wallets')),
    ...baselineSummary(key, ids),
    buyers: largestBuyers.flatMap((_, index) => {
      const wallet = id(key(`buyer.${index}.wallet`));
      const usd = id(key(`buyer.${index}.usd`));
      const tx = id(key(`buyer.${index}.tx`));
      const txUsd = id(key(`buyer.${index}.txUsd`));
      const receiver = id(key(`buyer.${index}.receiver`));
      const soldUsd = id(key(`buyer.${index}.soldUsd`));
      const soldCount = id(key(`buyer.${index}.soldCount`));
      return wallet && usd && tx && txUsd
        ? [
            {
              wallet,
              usd,
              tx,
              txUsd,
              ...(receiver && { receiver }),
              ...(soldUsd && { soldUsd }),
              ...(soldCount && { soldCount }),
            },
          ]
        : [];
    }),
    boughtAndSold: boughtAndSold.flatMap((_, index) => {
      const wallet = id(key(`both.${index}.wallet`));
      const usd = id(key(`both.${index}.usd`));
      const soldUsd = id(key(`both.${index}.soldUsd`));
      const soldCount = id(key(`both.${index}.soldCount`));
      return wallet && usd && soldUsd && soldCount ? [{ wallet, usd, soldUsd, soldCount }] : [];
    }),
    ...afterSummary(pool, ids),
  };
}

/** The ids of the baseline items of one series, when the data holds its period. */
function baselineSummary(key: Key, ids: Ids): Pick<PoolSummary, 'baseline'> {
  const range = ids.get(key('baselineRange'));
  const covered = ids.get(key('baselineCovered'));
  if (!range || !covered) return {};
  const buyUsd = ids.get(key('baseline.buyUsd'));
  const sellUsd = ids.get(key('baseline.sellUsd'));
  return { baseline: { range, covered, ...(buyUsd && { buyUsd }), ...(sellUsd && { sellUsd }) } };
}

/** The ids of the price-after items of one pool, when it has a change to show. */
export function afterSummary(pool: string, ids: Ids): Pick<PoolSummary, 'after'> {
  const after = (name: string) => ids.get(`${pool}.after.${name}`);
  return after('change') === undefined
    ? {}
    : {
        after: {
          horizon: after('horizon'),
          complete: after('complete'),
          candles: after('candles'),
          range: after('range'),
          open: after('open'),
          close: after('close'),
          change: after('change'),
        },
      };
}

/** Why the news is about the token, in words: what the sentence names, the figures stay evidence. */
function whySentence(match: SubjectMatch | undefined, hasCoin: boolean, ids: Ids) {
  if (!match) return undefined;
  const where = matchPlace(match);
  const name = match.kind === 'symbol' ? 'its symbol' : 'its name';
  return say(
    ids,
    `Angler tagged the news with [[news.tag]]${hasCoin ? ' and names the coin [[news.coin]]' : ''}. The news is linked to this token because ${name} stands as a whole word in ${where}: “[[news.match]]”.`,
  );
}

/** One pool of the note: its key prefix, the series that describes it, and who received the token for each listed buyer. */
export interface Chosen {
  pool: string;
  flow: SeriesFlow;
  receivers: Receivers;
  after: Pick<After, 'candles' | 'complete' | 'read'>;
}

export interface DraftParts {
  pools: readonly Chosen[];
  demo: boolean;
  /** What made the news about the coin; absent when the subject rule was off. */
  match?: SubjectMatch | undefined;
  /** The headline is Angler's English title of a post in another language. */
  titleTranslated?: boolean | undefined;
}

export type AfterPart = NonNullable<NonNullable<WhoKnewNote['priceAfter']>['pools']>[number];

/** The evidence ids and sentence indexes of the price after of each pool. */
function afterPartsOf(tagged: readonly Tagged[], pools: readonly Chosen[], ids: Ids): AfterPart[] {
  return pools.flatMap(({ pool }) => {
    const address = ids.get(`${pool}.address`);
    if (!address) return [];
    const prefix = `${pool}.after.`;
    return [
      {
        pool: address,
        items: [...ids].filter(([key]) => key.startsWith(prefix)).map(([, id]) => id),
        sentences: tagged.flatMap((t, index) => (t.after === pool ? [index] : [])),
      },
    ];
  });
}

export interface BuiltDraft {
  draft: NoteDraft;
  summary: PoolSummary[];
  why?: WhoKnewNote['why'];
  /** Where the price after of each pool stands in the note, so a later read replaces only that. */
  afterParts: AfterPart[];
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

/** The CoinGecko range of trades of each pool: the source of the limit sentences, which state what those trades show. */
const tradesRanges = (pools: readonly Chosen[]) =>
  pools.map(({ pool, flow }) => `${pool}.${flow.name}.windowRange`);

/** What the limits say about the signer, from how many of the listed transactions the agent could read. */
function signerSentence(pools: readonly Chosen[]): string {
  const listed = pools.flatMap(({ receivers }) => receivers);
  const found = listed.filter((receiver) => receiver !== undefined).length;
  const lead =
    'CoinGecko names the wallet that signed each transaction, which can differ from the wallet that received the token.';
  if (listed.length === 0) return lead;
  if (found === listed.length) {
    return `${lead} The agent read each listed transaction on Solana to find the receiving wallet.`;
  }
  return found === 0
    ? `${lead} The agent could not tell from the listed transactions which wallet received the token, so the wallets are signers.`
    : `${lead} The agent found the receiving wallet in some of the listed transactions only; the other wallets are signers.`;
}

/** The note: the news, each pool, and what the data cannot show. Every figure is a placeholder. */
export function buildDraft(parts: DraftParts, ids: Ids): BuiltDraft | undefined {
  const headline = say(ids, '[[token.symbol]]: trades before the news came out');
  const anyFlow = parts.pools.some(
    ({ flow }) => flow.analysis.window.buyCount + flow.analysis.window.sellCount > 0,
  );
  const tagged = present([
    say(
      ids,
      parts.titleTranslated
        ? 'The post, which Angler titles in English as [[news.title]], came out at [[news.published]].'
        : 'The news [[news.title]] came out at [[news.published]].',
      { brief: true },
    ),
    say(ids, 'Angler ingested it at [[news.ingested]].'),
    whySentence(parts.match, ids.has('news.coin'), ids),
    ...parts.pools.flatMap((chosen) => poolSentences(chosen, { demo: parts.demo, anyFlow }, ids)),
    say(
      ids,
      'This note shows trades in the covered range only. It does not show who owns the wallets or why they traded.',
      { cite: tradesRanges(parts.pools), brief: true },
    ),
    say(ids, signerSentence(parts.pools), { cite: tradesRanges(parts.pools), brief: true }),
  ]);
  if (!headline || tagged.length === 0) return undefined;
  return {
    draft: { headline: headline.sentence.text, sentences: tagged.map((t) => t.sentence) },
    summary: parts.pools.flatMap(({ pool, flow }) => summaryOf(pool, flow, parts.demo, ids) ?? []),
    ...(ids.has('news.tag') && ids.has('news.match') && { why: whyIds(ids) }),
    afterParts: afterPartsOf(tagged, parts.pools, ids),
    brief: tagged.flatMap((t, index) => (t.brief ? [index] : [])),
  };
}
