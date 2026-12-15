import type { Config, StoredTrade, WhoKnewNote } from '@angler-movers/core';
import { explorerPageUrl, formatPeriod, formatTime, formatValue } from '../../core.ts';
import { withoutSeries } from '../../lib/format/format.ts';

type Pool = NonNullable<WhoKnewNote['summary']>[number];
type Buyer = Pool['buyers'][number];

/** What the figure is of the transactions: their USD, their number, or the wallets in them. */
export type Measure = 'usd' | 'count' | 'wallets';

/** What a sheet says of a figure that is not a sum of stored transactions. */
const FROM_CANDLES =
  'A price read from the one-minute candles of the pool. The call below returned them.';
const NO_LIST =
  'The note keeps no list of the transactions behind this figure. The call below returned it.';

export interface FigureDetail {
  label: string;
  /** "Bought, 7 Dec 2026, 05:05 to 05:20 UTC": what a sum is and the period it covers. Absent for a figure that is not a sum. */
  heading?: string;
  value: string;
  /** What the figure is, for one that is not a sum of stored transactions. */
  what: string;
  /** The key of the transactions the figure adds up, in `sets`. */
  set?: string;
  measure?: Measure;
  /** The wallet that received the token, when it is not the signer whose trades the figure adds up. */
  receiver?: string;
  url: string;
  /** The route that returned the value, without the key. */
  endpoint: string;
  /** When the route was read, in the site's time format. */
  read: string;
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

/** ", 7 Dec 2026, 05:05 to 05:20 UTC" for the period an item holds; nothing where it holds none. */
function periodText(note: WhoKnewNote, id: string | undefined): string {
  const value = note.evidence.find((item) => item.id === id)?.value;
  return typeof value === 'string' && periodOf(note, id) ? `, ${formatPeriod(value)}` : '';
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
  bind: (
    id: string | undefined,
    set: string,
    trades: Placed[],
    measure: Measure,
    heading: string,
  ) => void;
  address: (id: string | undefined) => unknown;
}

const within = (trades: readonly Placed[], period: [number, number] | undefined) =>
  period ? trades.filter(({ trade }) => trade.at >= period[0] && trade.at < period[1]) : [];
const ofKind = (trades: readonly Placed[], kind: StoredTrade['kind']) =>
  trades.filter(({ trade }) => trade.kind === kind);

/** The sums of the window of one pool: bought and sold, their counts, and the wallets. */
function bindWindow({ bind, note }: Binder, pool: Pool, window: Placed[]) {
  const key = (name: string) => `${pool.pool}:${name}`;
  const period = periodText(note, pool.window);
  bind(pool.buyUsd, key('buy'), ofKind(window, 'buy'), 'usd', `Bought${period}`);
  bind(pool.buyCount, key('buy'), ofKind(window, 'buy'), 'count', `Buys${period}`);
  bind(pool.sellUsd, key('sell'), ofKind(window, 'sell'), 'usd', `Sold${period}`);
  bind(pool.sellCount, key('sell'), ofKind(window, 'sell'), 'count', `Sells${period}`);
  bind(
    pool.wallets,
    key('wallets'),
    window.filter(({ trade }) => trade.wallet),
    'wallets',
    `Wallets that traded${period}`,
  );
}

/** The same sums for the period before the window. */
function bindBaseline({ bind, note }: Binder, pool: Pool, stored: Placed[]) {
  const earlier = within(stored, periodOf(note, pool.baseline?.range));
  const period = periodText(note, pool.baseline?.range);
  bind(
    pool.baseline?.buyUsd,
    `${pool.pool}:base-buy`,
    ofKind(earlier, 'buy'),
    'usd',
    `Bought before that${period}`,
  );
  bind(
    pool.baseline?.sellUsd,
    `${pool.pool}:base-sell`,
    ofKind(earlier, 'sell'),
    'usd',
    `Sold before that${period}`,
  );
}

/** What each listed wallet bought and sold in the window, and its largest transaction. */
function bindBuyers(binder: Binder, pool: Pool, window: Placed[]) {
  const { bind, address, figures, note } = binder;
  const period = periodText(note, pool.window);
  for (const buyer of [...pool.buyers, ...(pool.boughtAndSold ?? [])] as Buyer[]) {
    const wallet = address(buyer.wallet);
    const own = window.filter(({ trade }) => trade.wallet === wallet);
    const name = (part: string) => `${pool.pool}:${String(wallet)}:${part}`;
    bind(buyer.usd, name('buy'), ofKind(own, 'buy'), 'usd', `Bought by this wallet${period}`);
    bind(buyer.soldUsd, name('sell'), ofKind(own, 'sell'), 'usd', `Sold by this wallet${period}`);
    bind(
      buyer.soldCount,
      name('sell'),
      ofKind(own, 'sell'),
      'count',
      `Sells by this wallet${period}`,
    );
    const hash = address(buyer.tx);
    bind(
      buyer.txUsd,
      name(`tx:${String(hash)}`),
      own.filter(({ trade }) => trade.tx === hash),
      'usd',
      'Largest transaction of this wallet',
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
      what: item.source.endpoint.includes('/ohlcv/') ? FROM_CANDLES : NO_LIST,
      url: item.source.url,
      endpoint: item.source.endpoint,
      read: formatTime(item.source.fetchedAt),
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
    bind(id, set, listed, measure, heading) {
      const figure = id ? figures[id] : undefined;
      if (!id || !figure || listed.length === 0 || !adds(id, listed, measure)) return;
      sets[set] = listed.map(({ index }) => index);
      Object.assign(figure, { set, measure, heading });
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
