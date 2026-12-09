import { MS_PER_SEC } from '../time.ts';
import type { Series } from './series.ts';
import type { Trade } from './trade.ts';

export interface Buyer {
  wallet: string;
  /** Everything the wallet bought in the window. */
  usd: number;
  /** Its largest single buy. */
  txHash: string;
  /** The USD of that buy. */
  txUsd: number;
  /** What the same wallet sold in the same window: USD and number of sells. */
  soldUsd: number;
  soldCount: number;
}

export interface FlowFigures {
  buyUsd: number;
  sellUsd: number;
  buyCount: number;
  sellCount: number;
  /** Wallets that bought or sold. Trades with no wallet are not counted. */
  wallets: number;
  /** Wallets that bought more than they sold in the window. */
  largestBuyers: Buyer[];
  /** Wallets that bought and sold: the sells are as much as the buys or more. Never counted as buyers. */
  boughtAndSold: Buyer[];
}

export interface Coverage {
  /** Oldest and newest trade used, after the anomalous trades are dropped; null when none. */
  firstTradeAt: number | null;
  lastTradeAt: number | null;
  /** The range the buffer is complete for. */
  from: number;
  to: number;
  /** Seconds between the end of the data and the publication, rounded up; 0 when the data reaches it. */
  endGapSec: number;
  /** The buffer is complete from the start of the window to the publication. */
  windowCovered: boolean;
  /** The buffer is complete from the start of the baseline to the publication. */
  baselineCovered: boolean;
}

export interface FlowAnalysis {
  publishedAt: number;
  /** Start of the window and of the baseline, epoch ms. */
  windowStart: number;
  baselineStart: number;
  window: FlowFigures;
  baseline: FlowFigures;
  coverage: Coverage;
}

export interface AnalysisOptions {
  windowSec: number;
  topBuyers: number;
  /** A wallet that bought less than this in the window is not listed as a buyer. Its trades still count in the volume. */
  minBuyUsd: number;
}

function figures(trades: readonly Trade[], topBuyers: number, minBuyUsd: number): FlowFigures {
  let buyUsd = 0;
  let sellUsd = 0;
  let buyCount = 0;
  let sellCount = 0;
  const wallets = new Set<string>();
  const buyers = new Map<string, Omit<Buyer, 'soldUsd' | 'soldCount'> & { largest: number }>();
  const sold = new Map<string, { usd: number; count: number }>();
  for (const trade of trades) {
    if (trade.wallet) wallets.add(trade.wallet);
    if (trade.kind === 'sell') {
      sellUsd += trade.usd;
      sellCount++;
      if (trade.wallet) {
        const total = sold.get(trade.wallet) ?? { usd: 0, count: 0 };
        sold.set(trade.wallet, { usd: total.usd + trade.usd, count: total.count + 1 });
      }
      continue;
    }
    buyUsd += trade.usd;
    buyCount++;
    if (!trade.wallet) continue;
    const buyer = buyers.get(trade.wallet) ?? {
      wallet: trade.wallet,
      usd: 0,
      txHash: trade.txHash,
      txUsd: trade.usd,
      largest: -1,
    };
    buyer.usd += trade.usd;
    if (trade.usd > buyer.largest) {
      buyer.largest = trade.usd;
      buyer.txHash = trade.txHash;
      buyer.txUsd = trade.usd;
    }
    buyers.set(trade.wallet, buyer);
  }
  const listed = [...buyers.values()]
    .filter((buyer) => buyer.usd >= minBuyUsd)
    .sort((a, b) => b.usd - a.usd || a.wallet.localeCompare(b.wallet))
    .map(({ wallet, usd, txHash, txUsd }) => ({
      wallet,
      usd,
      txHash,
      txUsd,
      soldUsd: sold.get(wallet)?.usd ?? 0,
      soldCount: sold.get(wallet)?.count ?? 0,
    }));
  const largestBuyers = listed.filter((buyer) => buyer.usd > buyer.soldUsd).slice(0, topBuyers);
  const boughtAndSold = listed.filter((buyer) => buyer.usd <= buyer.soldUsd).slice(0, topBuyers);
  return {
    buyUsd,
    sellUsd,
    buyCount,
    sellCount,
    wallets: wallets.size,
    largestBuyers,
    boughtAndSold,
  };
}

/**
 * Flow before a publication at `publishedAt` (epoch ms). The window is the `windowSec` before it, the
 * baseline the same length before the window. Both include their start and leave out their end, so a
 * trade at the publication time is not "before" it. Only the buffered trades are read: a range the
 * buffer does not cover is reported through `coverage`, never filled in.
 */
export function analyzeFlow(
  series: Series,
  publishedAt: number,
  { windowSec, topBuyers, minBuyUsd }: AnalysisOptions,
): FlowAnalysis {
  const windowMs = windowSec * MS_PER_SEC;
  const windowStart = publishedAt - windowMs;
  const baselineStart = windowStart - windowMs;
  const used = series.trades.filter((trade) => !trade.anomalous);
  const inWindow = used.filter((trade) => trade.at >= windowStart && trade.at < publishedAt);
  const inBaseline = used.filter((trade) => trade.at >= baselineStart && trade.at < windowStart);
  const inPeriods = [...inBaseline, ...inWindow];
  const first = inPeriods.reduce<number | null>(
    (min, t) => (min === null ? t.at : Math.min(min, t.at)),
    null,
  );
  const last = inPeriods.reduce<number | null>(
    (max, t) => (max === null ? t.at : Math.max(max, t.at)),
    null,
  );
  const reaches = series.to >= publishedAt;
  return {
    publishedAt,
    windowStart,
    baselineStart,
    window: figures(inWindow, topBuyers, minBuyUsd),
    baseline: figures(inBaseline, topBuyers, minBuyUsd),
    coverage: {
      firstTradeAt: first,
      lastTradeAt: last,
      from: series.from,
      to: series.to,
      endGapSec: reaches ? 0 : Math.ceil((publishedAt - series.to) / MS_PER_SEC),
      windowCovered: reaches && series.from <= windowStart,
      baselineCovered: reaches && series.from <= baselineStart,
    },
  };
}
