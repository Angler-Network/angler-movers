import { MS_PER_SEC, SEC_PER_MIN } from '../../util/time.ts';
import type { Series } from './series.ts';
import type { Trade } from './trade.ts';

/** Why a signer reads as an automated wallet: what its own trades in the window show. */
export type BotSign = 'many trades a minute' | 'buys and sells in the window' | 'equal amounts';

export interface Buyer {
  wallet: string;
  /** How many signers' purchases this entry holds: one, unless several signers credited one receiver. */
  signers?: number;
  /** Trades of the signer in the window, both sides, and per minute of the window. */
  trades?: number;
  perMinute?: number;
  /** What its trades show of automation. Empty for a wallet whose trades show nothing of the kind. */
  signs?: BotSign[];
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
  /** The smallest total bought for a wallet to be listed in this period: the floor in USD or the share of the buys, whichever is larger. */
  minBuyUsd: number;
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
  /** The floor also grows with the pool: a wallet must hold at least this share of the buys of the period. */
  minBuyShare: number;
  /** What reads as an automated wallet: trades a minute, trades on each side, and trades of one equal amount. */
  bot: { perMinute: number; sideTrades: number; equalAmounts: number };
}

interface WalletTrades {
  buys: number[];
  sells: number;
}

/** What one signer's trades in the period show of automation, by the rules in `bot`. */
function signsOf(
  { buys, sells }: WalletTrades,
  minutes: number,
  bot: AnalysisOptions['bot'],
): { trades: number; perMinute: number; signs: BotSign[] } {
  const trades = buys.length + sells;
  const perMinute = trades / minutes;
  const equal = new Map<number, number>();
  for (const usd of buys) equal.set(Math.round(usd), (equal.get(Math.round(usd)) ?? 0) + 1);
  const signs: BotSign[] = [];
  if (perMinute >= bot.perMinute) signs.push('many trades a minute');
  if (buys.length >= bot.sideTrades && sells >= bot.sideTrades) {
    signs.push('buys and sells in the window');
  }
  if (Math.max(0, ...equal.values()) >= bot.equalAmounts) signs.push('equal amounts');
  return { trades, perMinute, signs };
}

function figures(
  trades: readonly Trade[],
  options: Pick<AnalysisOptions, 'topBuyers' | 'minBuyUsd' | 'minBuyShare' | 'bot'>,
  minutes: number,
): FlowFigures {
  const { topBuyers, bot } = options;
  let buyUsd = 0;
  let sellUsd = 0;
  let buyCount = 0;
  let sellCount = 0;
  const wallets = new Set<string>();
  const buyers = new Map<string, Omit<Buyer, 'soldUsd' | 'soldCount'> & { largest: number }>();
  const sold = new Map<string, { usd: number; count: number }>();
  const own = new Map<string, WalletTrades>();
  for (const trade of trades) {
    if (trade.wallet) wallets.add(trade.wallet);
    const mine = trade.wallet ? (own.get(trade.wallet) ?? { buys: [], sells: 0 }) : undefined;
    if (trade.wallet && mine) own.set(trade.wallet, mine);
    if (trade.kind === 'sell') {
      sellUsd += trade.usd;
      sellCount++;
      if (trade.wallet) {
        const total = sold.get(trade.wallet) ?? { usd: 0, count: 0 };
        sold.set(trade.wallet, { usd: total.usd + trade.usd, count: total.count + 1 });
        if (mine) mine.sells++;
      }
      continue;
    }
    buyUsd += trade.usd;
    buyCount++;
    if (!trade.wallet) continue;
    mine?.buys.push(trade.usd);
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
  const minBuyUsd = Math.max(options.minBuyUsd, options.minBuyShare * buyUsd);
  const listed = [...buyers.values()]
    .filter((buyer) => buyer.usd >= minBuyUsd)
    .map(({ wallet, usd, txHash, txUsd }) => ({
      wallet,
      usd,
      txHash,
      txUsd,
      soldUsd: sold.get(wallet)?.usd ?? 0,
      soldCount: sold.get(wallet)?.count ?? 0,
      ...signsOf(own.get(wallet) ?? { buys: [], sells: 0 }, minutes, bot),
    }))
    // A wallet whose trades read as automated comes last, whatever it bought.
    .sort(
      (a, b) =>
        Number(a.signs.length > 0) - Number(b.signs.length > 0) ||
        b.usd - a.usd ||
        a.wallet.localeCompare(b.wallet),
    );
  const largestBuyers = listed.filter((buyer) => buyer.usd > buyer.soldUsd).slice(0, topBuyers);
  const boughtAndSold = listed.filter((buyer) => buyer.usd <= buyer.soldUsd).slice(0, topBuyers);
  return {
    minBuyUsd,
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
  options: AnalysisOptions,
): FlowAnalysis {
  const { windowSec } = options;
  const minutes = windowSec / SEC_PER_MIN;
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
    window: figures(inWindow, options, minutes),
    baseline: figures(inBaseline, options, minutes),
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
