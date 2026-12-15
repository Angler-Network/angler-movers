import { z } from 'zod';
import { storyKeys } from '../../arrival/subject/kind.ts';
import type { Evidence } from '../../data-model.ts';
import { isCurrent } from '../../store/format.ts';
import { leadPool, numberOf } from '../analysis/verdict.ts';
import type { PoolSummary, WhoKnewNote } from '../note-schema.ts';
import { boughtOnce, sharedTransactionSchema, sharedTransactions } from './shared-tx.ts';

/** What one wallet bought before the publication of one news item, in the pools of one token. */
const repeatEventSchema = z.object({
  /** The Who knew note that holds the evidence. */
  noteId: z.string(),
  newsId: z.number().int(),
  newsTitle: z.string(),
  /** The language of a title that stays in the post's own language. */
  newsLanguage: z.string().optional(),
  /** Angler's English summary of that post. */
  newsSummary: z.string().optional(),
  /** The post's own title when `newsTitle` is Angler's English translation of it. */
  newsOriginalTitle: z.string().optional(),
  /** The language code of the stored title (`zh`), as the note keeps it. */
  newsLang: z.string().optional(),
  newsUrl: z.httpUrl(),
  symbol: z.string(),
  mint: z.string(),
  publishedAt: z.iso.datetime(),
  /**
   * What the wallet bought in the window, summed over the pools of the token where it is listed as a
   * largest buyer: a pool that does not list it adds nothing. Each pool figure is a stored item of the note.
   */
  usd: z.number(),
  /** The pages of the pool figures `usd` adds up (the source of each), so the sum can be checked. */
  usdSources: z.array(z.httpUrl()),
  /** Its largest single transaction over those pools, with its USD and the explorer page. */
  tx: z.string(),
  txUsd: z.number(),
  txUrl: z.httpUrl(),
  /** A pool is described by its large trades only: `usd` and `txUsd` are then a lower bound. */
  largeTradesOnly: z.boolean(),
  /**
   * The wallet is the signer of its transaction: the note did not read who received the token. Where
   * it did, the wallet is the receiver, and `usd` counts only the transaction that credited it when
   * the signer was another wallet.
   */
  signerOnly: z.boolean(),
  /**
   * What the same wallet sold in the window, in the pools where it is listed: USD and number of
   * sells. Absent in a note stored before they were kept, and where the wallet is a receiver that
   * signed none of the sells.
   */
  soldUsd: z.number().optional(),
  soldCount: z.number().int().optional(),
  /**
   * The change of the lead pool price in the hour after the publication, a stored figure of the note.
   * Absent when the note holds no price after, or one that is not complete.
   */
  priceAfterPct: z.number().optional(),
  /** The window before publication: `<from> to <to>`, ISO. */
  window: z.string(),
  /** The trade data holds the whole window, in every pool the wallet is listed in. */
  covered: z.boolean(),
  /** The note is built from a recording. */
  demo: z.boolean(),
  /** The note was written by an earlier version: its text is hidden, its stored figures are read. */
  earlier: z.boolean(),
});
export type RepeatEvent = z.infer<typeof repeatEventSchema>;

/** The title fields of an event, in the shape `newsTitles` reads. */
export const eventTitles = (event: RepeatEvent) => ({
  title: event.newsTitle,
  originalTitle: event.newsOriginalTitle,
  lang: event.newsLang,
});

export const repeatBuyerSchema = z.object({
  wallet: z.string(),
  walletUrl: z.httpUrl(),
  /**
   * The sum of the event figures, each a sum of stored figures: a lower bound when an event is.
   * Events of one token whose windows overlap hold the same trades and add only their largest figure.
   */
  totalUsd: z.number(),
  /** The events whose figure the total leaves out because their window overlaps another of the same token. */
  folded: z.number().int().min(0),
  /** The transactions that are the evidence under more than one headline of this wallet. */
  shared: z.array(sharedTransactionSchema),
  /** The distinct news items of the events: two or more. */
  newsCount: z.number().int().min(2),
  /** The distinct tokens of the events: a wallet that is a top buyer before many unrelated tokens may be a router or a bot. */
  tokenCount: z.number().int().min(1),
  /** Newest publication first. */
  events: z.array(repeatEventSchema).min(2),
});
export type RepeatBuyer = z.infer<typeof repeatBuyerSchema>;

/** The window one note read, for the view to state what the list is based on. */
const windowReadSchema = z.object({
  noteId: z.string(),
  newsId: z.number().int(),
  symbol: z.string(),
  publishedAt: z.iso.datetime(),
  window: z.string(),
  covered: z.boolean(),
  earlier: z.boolean(),
});
export type WindowRead = z.infer<typeof windowReadSchema>;

export const repeatReportSchema = z.object({
  buyers: z.array(repeatBuyerSchema),
  /** The notes the list is built from, newest first, with the window their data covers. Capped. */
  windows: z.array(windowReadSchema),
  /** Notes read but not in `windows`. */
  windowsOmitted: z.number().int().min(0),
  /** Notes read. */
  notesRead: z.number().int().min(0),
  /** Of the notes read, those written by an earlier version. */
  earlierRead: z.number().int().min(0),
  /** Some note is built from a recording. */
  demo: z.boolean(),
});
export type RepeatReport = z.infer<typeof repeatReportSchema>;

type ById = ReadonlyMap<string, Evidence>;

const textOf = (byId: ById, id: string | undefined) => {
  const value = id === undefined ? undefined : byId.get(id)?.value;
  return typeof value === 'string' ? value : undefined;
};

const isCovered = (byId: ById, pool: PoolSummary) => textOf(byId, pool.covered) === 'yes';

/**
 * The change of the lead pool price over the horizon after the publication. Undefined where the note
 * has none, or was written before the horizon ended and not yet read again: a figure that is not
 * final is not counted.
 */
function priceAfterOf(note: WhoKnewNote, byId: ById, pools: readonly PoolSummary[]) {
  if (note.priceAfter?.complete === false) return undefined;
  const after = leadPool(pools, byId)?.after;
  if (textOf(byId, after?.complete) === 'no') return undefined;
  return numberOf(byId, after?.change);
}

/** The window every pool of a note shares: the publication fixes it. */
function windowOf(byId: ById, pools: readonly PoolSummary[]): string | undefined {
  for (const pool of pools) {
    const window = textOf(byId, pool.window);
    if (window) return window;
  }
  return undefined;
}

interface Purchase {
  wallet: string;
  walletUrl: string;
  usd: number;
  usdSource: string;
  tx: string;
  txUsd: number;
  txUrl: string;
  covered: boolean;
  large: boolean;
  signerOnly: boolean;
  /** What the signer sold in the window, when the wallet is the signer and the note kept it. */
  sold?: { usd: number; count: number };
}

/**
 * What each listed buyer of one pool bought, with the evidence the note stores for it. The wallet is
 * the one that received the token when the note read it, else the signer. When another wallet
 * received it, the signer's total is not that wallet's: only the transaction that credited it is. A
 * buyer of a note stored before the amount of its largest transaction was kept has no such figure
 * and is left out, as is one under the minimum.
 */
function purchasesOf(byId: ById, pool: PoolSummary, minBuyUsd: number): Purchase[] {
  return pool.buyers.flatMap((buyer) => {
    if (buyer.signs) return [];
    const signer = byId.get(buyer.wallet);
    const received = buyer.receiver === undefined ? undefined : byId.get(buyer.receiver);
    const wallet = received ?? signer;
    const tx = byId.get(buyer.tx);
    const total = byId.get(buyer.usd);
    const txUsd = byId.get(buyer.txUsd ?? '');
    if (
      typeof wallet?.value !== 'string' ||
      typeof tx?.value !== 'string' ||
      typeof total?.value !== 'number' ||
      typeof txUsd?.value !== 'number'
    ) {
      return [];
    }
    const otherReceiver = received !== undefined && received.value !== signer?.value;
    const credited = otherReceiver ? txUsd : total;
    if (typeof credited.value !== 'number' || credited.value < minBuyUsd) return [];
    const soldUsd = byId.get(buyer.soldUsd ?? '')?.value;
    const soldCount = byId.get(buyer.soldCount ?? '')?.value;
    const sold =
      !otherReceiver && typeof soldUsd === 'number' && typeof soldCount === 'number'
        ? { sold: { usd: soldUsd, count: soldCount } }
        : {};
    return [
      {
        wallet: wallet.value,
        walletUrl: wallet.source.url,
        usd: credited.value,
        usdSource: credited.source.url,
        tx: tx.value,
        txUsd: txUsd.value,
        txUrl: tx.source.url,
        covered: isCovered(byId, pool),
        large: pool.series === 'large',
        signerOnly: received === undefined,
        ...sold,
      },
    ];
  });
}

/** A wallet's purchases in one note, as one event: the sum over the pools, and its largest transaction. */
function eventOf(
  note: WhoKnewNote,
  window: string,
  purchases: readonly Purchase[],
  priceAfterPct: number | undefined,
): RepeatEvent {
  const solds = purchases.flatMap((p) => (p.sold ? [p.sold] : []));
  const sold =
    solds.length === purchases.length
      ? {
          soldUsd: solds.reduce((sum, p) => sum + p.usd, 0),
          soldCount: solds.reduce((sum, p) => sum + p.count, 0),
        }
      : {};
  const largest = purchases.reduce((best, p) => (p.txUsd > best.txUsd ? p : best));
  return {
    noteId: note.id,
    newsId: note.news.id,
    newsTitle: note.news.title,
    ...(note.news.language && { newsLanguage: note.news.language }),
    ...(note.news.summary && { newsSummary: note.news.summary }),
    ...(note.news.originalTitle && { newsOriginalTitle: note.news.originalTitle }),
    ...(note.news.lang && { newsLang: note.news.lang }),
    newsUrl: note.news.url,
    symbol: note.token.symbol,
    mint: note.token.mint,
    publishedAt: note.news.publishedAt,
    usd: purchases.reduce((sum, p) => sum + p.usd, 0),
    usdSources: [...new Set(purchases.map((p) => p.usdSource))],
    tx: largest.tx,
    txUsd: largest.txUsd,
    txUrl: largest.txUrl,
    largeTradesOnly: purchases.some((p) => p.large),
    signerOnly: purchases.some((p) => p.signerOnly),
    ...sold,
    ...(priceAfterPct !== undefined && { priceAfterPct }),
    window,
    covered: purchases.every((p) => p.covered),
    demo: note.demo,
    earlier: !isCurrent('whoknew', note.format),
  };
}

/** What each wallet bought before each news item, from the stored notes: the events and the windows read. */
export interface CollectedEvents {
  byWallet: Map<string, { walletUrl: string; events: RepeatEvent[] }>;
  windows: WindowRead[];
}

/** A wallet is listed once per news item it is a largest buyer before, with at least `minBuyUsd` bought and more bought than sold. */
export function collectEvents(notes: readonly WhoKnewNote[], minBuyUsd: number): CollectedEvents {
  const windows: WindowRead[] = [];
  const byWallet = new Map<string, { walletUrl: string; events: RepeatEvent[] }>();

  // Two items of one story about one token are one event: its wallets count once.
  const stories = new Set<string>();
  for (const note of notes) {
    const pools = note.summary ?? [];
    if (pools.length === 0) continue;
    const { title, url } = storyKeys(note.token.mint, note.news);
    if (stories.has(title) || stories.has(url)) continue;
    stories.add(title);
    stories.add(url);
    const byId = new Map(note.evidence.map((item) => [item.id, item]));
    const window = windowOf(byId, pools);
    if (!window) continue;
    windows.push({
      noteId: note.id,
      newsId: note.news.id,
      symbol: note.token.symbol,
      publishedAt: note.news.publishedAt,
      window,
      covered: pools.every((pool) => isCovered(byId, pool)),
      earlier: !isCurrent('whoknew', note.format),
    });

    const priceAfterPct = priceAfterOf(note, byId, pools);
    const perWallet = new Map<string, Purchase[]>();
    for (const pool of pools) {
      for (const purchase of purchasesOf(byId, pool, minBuyUsd)) {
        perWallet.set(purchase.wallet, [...(perWallet.get(purchase.wallet) ?? []), purchase]);
      }
    }
    for (const [wallet, purchases] of perWallet) {
      const known = byWallet.get(wallet) ?? {
        walletUrl: purchases[0]?.walletUrl ?? '',
        events: [],
      };
      known.events.push(eventOf(note, window, purchases, priceAfterPct));
      byWallet.set(wallet, known);
    }
  }
  return { byWallet, windows };
}

/**
 * The wallets that were among the largest buyers before the publication of more than one news
 * item, from the stored Who knew notes. A wallet is listed once per news item it is a largest buyer
 * before, with at least `minBuyUsd` bought and more bought than sold (a wallet that sold as much or
 * more is in the note's `boughtAndSold`, not here); the count of news items, not of events, ranks the list. A note built before notes carried a summary has no
 * buyers to read and is left out. Nothing here says why a wallet bought or who owns it: it is
 * a list of what the trade data holds, window by window.
 */
export function repeatEarlyBuyers(
  notes: readonly WhoKnewNote[],
  { maxWindows, minBuyUsd }: { maxWindows: number; minBuyUsd: number },
): RepeatReport {
  const { byWallet, windows } = collectEvents(notes, minBuyUsd);

  const buyers = [...byWallet]
    .map(([wallet, { walletUrl, events }]) => ({ wallet, walletUrl, events }))
    .filter(({ events }) => new Set(events.map((event) => event.newsId)).size > 1)
    .map(({ wallet, walletUrl, events }) => ({
      wallet,
      walletUrl,
      events,
      once: boughtOnce(events),
    }))
    .map(({ wallet, walletUrl, events, once }) => ({
      wallet,
      walletUrl,
      totalUsd: once.usd,
      folded: once.folded,
      shared: sharedTransactions(events),
      newsCount: new Set(events.map((event) => event.newsId)).size,
      tokenCount: new Set(events.map((event) => event.mint)).size,
      events: [...events].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
    }))
    .sort(
      (a, b) =>
        b.newsCount - a.newsCount || b.totalUsd - a.totalUsd || a.wallet.localeCompare(b.wallet),
    );

  const newestFirst = windows.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return {
    buyers,
    windows: newestFirst.slice(0, maxWindows),
    windowsOmitted: Math.max(0, newestFirst.length - maxWindows),
    notesRead: newestFirst.length,
    earlierRead: newestFirst.filter((read) => read.earlier).length,
    demo: notes.some((note) => note.demo && (note.summary?.length ?? 0) > 0),
  };
}
