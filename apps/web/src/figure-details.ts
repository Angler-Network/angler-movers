import type { Config, StoredTrade, WhoKnewNote } from '@angler-movers/core';
import { explorerPageUrl, formatValue } from './core.ts';
import { withoutSeries } from './format.ts';

type Pool = NonNullable<WhoKnewNote['summary']>[number];
type Buyer = Pool['buyers'][number];

/** What the figure is of the transactions: their USD, their number, or the wallets in them. */
export type Measure = 'usd' | 'count' | 'wallets';

export interface FigureDetail {
  label: string;
  value: string;
  /** The key of the transactions the figure adds up, in `sets`. */
  set?: string;
  measure?: Measure;
  /** The wallet that received the token, when it is not the signer whose trades the figure adds up. */
  receiver?: string;
  url: string;
  /** The route that returned the value, without the key. */
  endpoint: string;
  fetchedAt: string;
}

export interface FigureDetails {
  figures: Record<string, FigureDetail>;
  /** Every trade of the note once; a set names its trades by their place here. */
  trades: StoredTrade[];
  sets: Record<string, number[]>;
  /** Explorer addresses the sheet joins with a transaction or a wallet. */
  explorer: { tx: string; account: string };
}

/** Half a cent: the figures are summed in floating point. */
const SUM_TOLERANCE = 0.005;

const parseIso = (iso: string) => Date.parse(iso);

function periodOf(note: WhoKnewNote, id: string | undefined): [number, number] | undefined {
  const value = note.evidence.find((item) => item.id === id)?.value;
  if (typeof value !== 'string') return undefined;
  const [from, to] = value.split(' to ').map(parseIso);
  return from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)
    ? undefined
    : [from, to];
}

/** A trade of a pool and its place in the page's list of trades. */
interface Placed {
  trade: StoredTrade;
  index: number;
}

/** What the binders share: the figures to fill in, and the way to bind a figure to its trades. */
interface Binder {
  note: WhoKnewNote;
  figures: FigureDetails['figures'];
  sets: FigureDetails['sets'];
  bind: (id: string | undefined, set: string, trades: Placed[], measure: Measure) => void;
  address: (id: string | undefined) => unknown;
}

const within = (trades: readonly Placed[], period: [number, number] | undefined) =>
  period ? trades.filter(({ trade }) => trade.at >= period[0] && trade.at < period[1]) : [];
const ofKind = (trades: readonly Placed[], kind: StoredTrade['kind']) =>
  trades.filter(({ trade }) => trade.kind === kind);

/** The sums of the window of one pool: bought and sold, their counts, and the wallets. */
function bindWindow({ bind }: Binder, pool: Pool, window: Placed[]) {
  const key = (name: string) => `${pool.pool}:${name}`;
  bind(pool.buyUsd, key('buy'), ofKind(window, 'buy'), 'usd');
  bind(pool.buyCount, key('buy'), ofKind(window, 'buy'), 'count');
  bind(pool.sellUsd, key('sell'), ofKind(window, 'sell'), 'usd');
  bind(pool.sellCount, key('sell'), ofKind(window, 'sell'), 'count');
  bind(
    pool.wallets,
    key('wallets'),
    window.filter(({ trade }) => trade.wallet),
    'wallets',
  );
}

/** The same sums for the period before the window. */
function bindBaseline({ bind, note }: Binder, pool: Pool, stored: Placed[]) {
  const earlier = within(stored, periodOf(note, pool.baseline?.range));
  bind(pool.baseline?.buyUsd, `${pool.pool}:base-buy`, ofKind(earlier, 'buy'), 'usd');
  bind(pool.baseline?.sellUsd, `${pool.pool}:base-sell`, ofKind(earlier, 'sell'), 'usd');
}

/** What each listed wallet bought and sold in the window, and its largest transaction. */
function bindBuyers(binder: Binder, pool: Pool, window: Placed[]) {
  const { bind, address, figures } = binder;
  for (const buyer of [...pool.buyers, ...(pool.boughtAndSold ?? [])] as Buyer[]) {
    const wallet = address(buyer.wallet);
    const own = window.filter(({ trade }) => trade.wallet === wallet);
    const name = (part: string) => `${pool.pool}:${String(wallet)}:${part}`;
    bind(buyer.usd, name('buy'), ofKind(own, 'buy'), 'usd');
    bind(buyer.soldUsd, name('sell'), ofKind(own, 'sell'), 'usd');
    bind(buyer.soldCount, name('sell'), ofKind(own, 'sell'), 'count');
    const hash = address(buyer.tx);
    bind(
      buyer.txUsd,
      name(`tx:${String(hash)}`),
      own.filter(({ trade }) => trade.tx === hash),
      'usd',
    );
    const receiver = address(buyer.receiver);
    if (typeof receiver === 'string' && receiver !== wallet) {
      for (const id of [buyer.usd, buyer.soldUsd, buyer.soldCount, buyer.txUsd]) {
        const figure = id ? figures[id] : undefined;
        if (figure?.set) figure.receiver = receiver;
      }
    }
  }
}

/**
 * The sheet of every figure of a note: its value, where it came from, and, where the note kept the
 * trades it adds up, those trades. A figure with no stored trades, or whose trades were cut or do not
 * add up to its value, still opens its value and its source. The sum the sheet shows is the sum of
 * the listed trades, so a reader can set it against the value.
 */
export function figureDetails(note: WhoKnewNote, config: Pick<Config, 'solana'>): FigureDetails {
  const figures: FigureDetails['figures'] = {};
  const sets: FigureDetails['sets'] = {};
  const trades: StoredTrade[] = [];
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  for (const item of note.evidence) {
    figures[item.id] = {
      label: withoutSeries(item.label),
      value: formatValue(item),
      url: item.source.url,
      endpoint: item.source.endpoint,
      fetchedAt: item.source.fetchedAt,
    };
  }

  const adds = (id: string, listed: Placed[], measure: Measure) => {
    const stored = byId.get(id)?.value;
    if (typeof stored !== 'number') return false;
    const total =
      measure === 'usd'
        ? listed.reduce((sum, { trade }) => sum + trade.usd, 0)
        : measure === 'count'
          ? listed.length
          : new Set(listed.map(({ trade }) => trade.wallet)).size;
    return Math.abs(total - stored) < SUM_TOLERANCE;
  };
  const binder: Binder = {
    note,
    figures,
    sets,
    address: (id) => (id ? byId.get(id)?.value : undefined),
    bind(id, set, listed, measure) {
      const figure = id ? figures[id] : undefined;
      if (!id || !figure || listed.length === 0 || !adds(id, listed, measure)) return;
      sets[set] = listed.map(({ index }) => index);
      Object.assign(figure, { set, measure });
    },
  };

  for (const pool of note.summary ?? []) {
    const entry = note.trades?.find((stored) => stored.pool === pool.pool);
    // A pool whose trades were cut has no sum to show: the figures keep their call and source.
    if (!entry || entry.cut) continue;
    const placed = entry.trades.map((trade): Placed => {
      trades.push(trade);
      return { trade, index: trades.length - 1 };
    });
    const window = within(placed, periodOf(note, pool.window));
    bindWindow(binder, pool, window);
    bindBaseline(binder, pool, placed);
    bindBuyers(binder, pool, window);
  }

  const { explorerUrl, explorerTxPath, explorerAccountPath } = config.solana;
  return {
    figures,
    trades,
    sets,
    explorer: {
      tx: explorerPageUrl(explorerUrl, explorerTxPath, ''),
      account: explorerPageUrl(explorerUrl, explorerAccountPath, ''),
    },
  };
}
