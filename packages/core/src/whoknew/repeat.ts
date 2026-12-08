import { z } from 'zod';
import type { Evidence } from '../model.ts';
import type { PoolSummary, WhoKnewNote } from './model.ts';

/** What one wallet bought before the publication of one news item, in the pools of one token. */
export const repeatEventSchema = z.object({
  /** The Who knew note that holds the evidence. */
  noteId: z.string(),
  newsId: z.number().int(),
  newsTitle: z.string(),
  newsUrl: z.httpUrl(),
  symbol: z.string(),
  mint: z.string(),
  publishedAt: z.iso.datetime(),
  /** What the wallet bought in the window, over the pools of the token where it is a largest buyer. */
  usd: z.number(),
  /** Its largest single purchase, with the explorer page of the transaction. */
  tx: z.string(),
  txUrl: z.httpUrl(),
  /** The window before publication: `<from> to <to>`, ISO. */
  window: z.string(),
  /** The trade data holds the whole window, in every pool the wallet is listed in. */
  covered: z.boolean(),
  /** The note is built from a recording. */
  demo: z.boolean(),
});
export type RepeatEvent = z.infer<typeof repeatEventSchema>;

export const repeatBuyerSchema = z.object({
  wallet: z.string(),
  walletUrl: z.httpUrl(),
  totalUsd: z.number(),
  /** Newest publication first. Two or more news items. */
  events: z.array(repeatEventSchema).min(2),
});
export type RepeatBuyer = z.infer<typeof repeatBuyerSchema>;

/** The window one note read, for the view to state what the list is based on. */
export const windowReadSchema = z.object({
  noteId: z.string(),
  newsId: z.number().int(),
  symbol: z.string(),
  publishedAt: z.iso.datetime(),
  window: z.string(),
  covered: z.boolean(),
});
export type WindowRead = z.infer<typeof windowReadSchema>;

export const repeatReportSchema = z.object({
  buyers: z.array(repeatBuyerSchema),
  /** Every note the list is built from, with the window its data covers. */
  windows: z.array(windowReadSchema),
});
export type RepeatReport = z.infer<typeof repeatReportSchema>;

type ById = ReadonlyMap<string, Evidence>;

const textOf = (byId: ById, id: string | undefined) => {
  const value = id === undefined ? undefined : byId.get(id)?.value;
  return typeof value === 'string' ? value : undefined;
};

const numberOf = (byId: ById, id: string | undefined) => {
  const value = id === undefined ? undefined : byId.get(id)?.value;
  return typeof value === 'number' ? value : undefined;
};

const isCovered = (byId: ById, pool: PoolSummary) => textOf(byId, pool.covered) === 'yes';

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
  tx: string;
  txUrl: string;
  covered: boolean;
}

/** What each listed buyer of one pool bought, with the evidence the note stores for it. */
function purchasesOf(byId: ById, pool: PoolSummary): Purchase[] {
  return pool.buyers.flatMap((buyer) => {
    const wallet = byId.get(buyer.wallet);
    const tx = byId.get(buyer.tx);
    const usd = numberOf(byId, buyer.usd);
    if (typeof wallet?.value !== 'string' || typeof tx?.value !== 'string' || usd === undefined) {
      return [];
    }
    return [
      {
        wallet: wallet.value,
        walletUrl: wallet.source.url,
        usd,
        tx: tx.value,
        txUrl: tx.source.url,
        covered: isCovered(byId, pool),
      },
    ];
  });
}

/** A wallet's purchases in one note, as one event: the sum over the pools, and its largest purchase. */
function eventOf(note: WhoKnewNote, window: string, purchases: readonly Purchase[]): RepeatEvent {
  const largest = purchases.reduce((best, p) => (p.usd > best.usd ? p : best));
  return {
    noteId: note.id,
    newsId: note.news.id,
    newsTitle: note.news.title,
    newsUrl: note.news.url,
    symbol: note.token.symbol,
    mint: note.token.mint,
    publishedAt: note.news.publishedAt,
    usd: purchases.reduce((sum, p) => sum + p.usd, 0),
    tx: largest.tx,
    txUrl: largest.txUrl,
    window,
    covered: purchases.every((p) => p.covered),
    demo: note.demo,
  };
}

/**
 * The wallets that were among the largest buyers before the publication of more than one news
 * item, from the stored Who knew notes. A news item counts once for a wallet, however many of its
 * tokens or pools the wallet is listed in. A note built before notes carried a summary has no
 * buyers to read and is left out. Nothing here says why a wallet bought or who owns it: it is
 * a list of what the trade data holds, window by window.
 */
export function repeatEarlyBuyers(notes: readonly WhoKnewNote[]): RepeatReport {
  const windows: WindowRead[] = [];
  const byWallet = new Map<string, { walletUrl: string; events: RepeatEvent[] }>();

  for (const note of notes) {
    const pools = note.summary ?? [];
    if (pools.length === 0) continue;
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
    });

    const perWallet = new Map<string, Purchase[]>();
    for (const pool of pools) {
      for (const purchase of purchasesOf(byId, pool)) {
        perWallet.set(purchase.wallet, [...(perWallet.get(purchase.wallet) ?? []), purchase]);
      }
    }
    for (const [wallet, purchases] of perWallet) {
      const known = byWallet.get(wallet) ?? {
        walletUrl: purchases[0]?.walletUrl ?? '',
        events: [],
      };
      known.events.push(eventOf(note, window, purchases));
      byWallet.set(wallet, known);
    }
  }

  const buyers = [...byWallet]
    .map(([wallet, { walletUrl, events }]) => ({ wallet, walletUrl, events }))
    .filter(({ events }) => new Set(events.map((event) => event.newsId)).size > 1)
    .map(({ wallet, walletUrl, events }) => ({
      wallet,
      walletUrl,
      totalUsd: events.reduce((sum, event) => sum + event.usd, 0),
      events: [...events].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
    }))
    .sort(
      (a, b) =>
        b.events.length - a.events.length ||
        b.totalUsd - a.totalUsd ||
        a.wallet.localeCompare(b.wallet),
    );

  return {
    buyers,
    windows: windows.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
  };
}
