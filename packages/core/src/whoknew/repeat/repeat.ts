import type { WhoKnewNote } from '../note-schema.ts';
import { collectEvents } from './repeat-events.ts';
import type { RepeatReport } from './repeat-schema.ts';
import { boughtOnce, sharedTransactions } from './shared-tx.ts';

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
