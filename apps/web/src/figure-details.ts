import type { Config, StoredTrade, WhoKnewNote } from '@angler-movers/core';
import { explorerPageUrl, formatValue } from './core.ts';
import { withoutSeries } from './format.ts';

/** What the figure is of the transactions: their USD, their number, or the wallets in them. */
export type Measure = 'usd' | 'count' | 'wallets';

export interface FigureDetail {
  label: string;
  value: string;
  /** The key of the transactions the figure adds up, in `sets`. */
  set?: string;
  measure?: Measure;
  url: string;
  /** The route that returned the value, without the key. */
  endpoint: string;
  fetchedAt: string;
}

export interface FigureDetails {
  figures: Record<string, FigureDetail>;
  sets: Record<string, StoredTrade[]>;
  /** Explorer addresses the sheet joins with a transaction or a wallet. */
  explorer: { tx: string; account: string };
}

/** Half a cent: the figures are summed in floating point. */
const SUM_TOLERANCE = 0.005;

const MS_PER_ISO = (iso: string) => Date.parse(iso);

function periodOf(note: WhoKnewNote, id: string | undefined): [number, number] | undefined {
  const value = note.evidence.find((item) => item.id === id)?.value;
  if (typeof value !== 'string') return undefined;
  const [from, to] = value.split(' to ').map(MS_PER_ISO);
  return from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)
    ? undefined
    : [from, to];
}

const within = (trades: readonly StoredTrade[], period: [number, number] | undefined) =>
  period ? trades.filter((trade) => trade.at >= period[0] && trade.at < period[1]) : [];

/**
 * The sheet of every figure of a note: its value, where it came from, and, where the note kept the
 * trades it adds up, those trades. A figure with no stored trades still opens its value and its
 * source. Nothing here is computed from outside the note: the sum the sheet shows is the sum of the
 * listed trades, so a reader can set it against the value.
 */
export function figureDetails(note: WhoKnewNote, config: Pick<Config, 'solana'>): FigureDetails {
  const figures: FigureDetails['figures'] = {};
  const sets: FigureDetails['sets'] = {};
  for (const item of note.evidence) {
    figures[item.id] = {
      label: withoutSeries(item.label),
      value: formatValue(item),
      url: item.source.url,
      endpoint: item.source.endpoint,
      fetchedAt: item.source.fetchedAt,
    };
  }
  // A figure lists its trades only when they add up to it: a figure that sums several signers' trades, which the note keeps once, is shown with its source alone.
  const adds = (id: string, trades: StoredTrade[], measure: Measure) => {
    const stored = note.evidence.find((item) => item.id === id)?.value;
    if (typeof stored !== 'number') return false;
    const total =
      measure === 'usd'
        ? trades.reduce((sum, trade) => sum + trade.usd, 0)
        : measure === 'count'
          ? trades.length
          : new Set(trades.map((trade) => trade.wallet)).size;
    return Math.abs(total - stored) < SUM_TOLERANCE;
  };
  const bind = (id: string | undefined, set: string, trades: StoredTrade[], measure: Measure) => {
    const figure = id ? figures[id] : undefined;
    if (!id || !figure || trades.length === 0 || !adds(id, trades, measure)) return;
    sets[set] = trades;
    Object.assign(figure, { set, measure });
  };

  const address = (id: string) => note.evidence.find((item) => item.id === id)?.value;
  for (const pool of note.summary ?? []) {
    const stored = note.trades?.find((entry) => entry.pool === pool.pool)?.trades ?? [];
    const window = within(stored, periodOf(note, pool.window));
    const buys = window.filter((trade) => trade.kind === 'buy');
    const sells = window.filter((trade) => trade.kind === 'sell');
    const key = (name: string) => `${pool.pool}:${name}`;
    bind(pool.buyUsd, key('buy'), buys, 'usd');
    bind(pool.buyCount, key('buy'), buys, 'count');
    bind(pool.sellUsd, key('sell'), sells, 'usd');
    bind(pool.sellCount, key('sell'), sells, 'count');
    bind(
      pool.wallets,
      key('wallets'),
      window.filter((trade) => trade.wallet),
      'wallets',
    );
    const earlier = within(stored, periodOf(note, pool.baseline?.range));
    bind(
      pool.baseline?.buyUsd,
      key('base-buy'),
      earlier.filter((trade) => trade.kind === 'buy'),
      'usd',
    );
    bind(
      pool.baseline?.sellUsd,
      key('base-sell'),
      earlier.filter((trade) => trade.kind === 'sell'),
      'usd',
    );
    for (const buyer of [...pool.buyers, ...(pool.boughtAndSold ?? [])]) {
      const wallet = address(buyer.wallet);
      const own = window.filter((trade) => trade.wallet === wallet);
      const name = (part: string) => key(`${wallet}:${part}`);
      const ownBuys = own.filter((trade) => trade.kind === 'buy');
      const ownSells = own.filter((trade) => trade.kind === 'sell');
      bind(buyer.usd, name('buy'), ownBuys, 'usd');
      bind(buyer.soldUsd, name('sell'), ownSells, 'usd');
      bind(buyer.soldCount, name('sell'), ownSells, 'count');
      if ('tx' in buyer) {
        const hash = address(buyer.tx);
        bind(
          buyer.tx,
          name(`tx:${hash}`),
          ownBuys.filter((trade) => trade.tx === hash),
          'usd',
        );
        bind(
          buyer.txUsd,
          name(`tx:${hash}`),
          ownBuys.filter((trade) => trade.tx === hash),
          'usd',
        );
      }
    }
  }
  const { explorerUrl, explorerTxPath, explorerAccountPath } = config.solana;
  return {
    figures,
    sets,
    explorer: {
      tx: explorerPageUrl(explorerUrl, explorerTxPath, ''),
      account: explorerPageUrl(explorerUrl, explorerAccountPath, ''),
    },
  };
}
