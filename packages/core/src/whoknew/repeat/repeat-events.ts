import { storyKeys } from '../../arrival/subject/kind.ts';
import type { Evidence } from '../../data-model.ts';
import { isCurrent } from '../../store/format.ts';
import { leadPool, numberOf } from '../analysis/verdict.ts';
import type { PoolSummary, WhoKnewNote } from '../note-schema.ts';
import type { RepeatEvent, WindowRead } from './repeat-schema.ts';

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
