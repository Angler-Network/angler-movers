import type { Config } from '../config.ts';
import { createHourCap } from '../hour-cap.ts';
import { checkGrounding } from '../note/index.ts';
import type { BufferState } from '../prenews/index.ts';
import { MS_PER_SEC } from '../prenews/time.ts';
import { isSilent, itemsInWindow } from '../silent/decide.ts';
import { type NewsSource, newsQueryUrl } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import type { WhoKnewNote } from '../whoknew/model.ts';
import { repeatEarlyBuyers } from '../whoknew/repeat.ts';
import { buildEarlyActive } from './build.ts';
import { type EarlierBuy, earlierBuys } from './earlier.ts';
import type { EarlyActiveNote } from './model.ts';
import { watchedBuys } from './signal.ts';
import type { EarlyActiveStore } from './store.ts';

export interface DetectorDeps {
  config: Config;
  coingecko: Pick<CoingeckoSource, 'token' | 'poolPageUrl'>;
  news: Pick<NewsSource, 'newsFeed'>;
  /** The stored Who knew notes, newest first. */
  notes: () => Promise<WhoKnewNote[]>;
  store: EarlyActiveStore;
  warn: (message: string) => void;
  now?: () => number;
}

export interface Detector {
  /** One pass over the buffer: the notes it wrote, stored and returned. */
  pass(buffer: BufferState): Promise<EarlyActiveNote[]>;
}

/**
 * The watched wallets: the repeat early buyers of the stored Who knew notes that pass the grounding
 * check, each with its earlier events. A note that fails the check is read by nobody.
 */
export async function watchedWallets(
  notes: readonly WhoKnewNote[],
): Promise<Map<string, EarlierBuy[]>> {
  const grounded = notes.filter((note) => checkGrounding(note.draft, note.evidence).ok);
  const byId = new Map(grounded.map((note) => [note.id, note]));
  const { buyers } = repeatEarlyBuyers(grounded, { maxWindows: 0 });
  return new Map(
    buyers.map((buyer) => [
      buyer.wallet,
      buyer.events.flatMap((event) => {
        const note = byId.get(event.noteId);
        return note ? earlierBuys(note, buyer.wallet) : [];
      }),
    ]),
  );
}

/**
 * Looks for purchases of the watched wallets in the buffered pools, and writes a note for a token
 * whose Angler feed held no item in the window. The feed is read once per token and pass, within
 * `maxPerHour` reads; a read that failed is tried again on the next pass. A purchase is decided
 * once: a stored note lists its transactions, and a token with news is not read again for the same
 * purchases while the process runs.
 */
export function createDetector(deps: DetectorDeps): Detector {
  const { config, coingecko, news, store, warn } = deps;
  const now = deps.now ?? Date.now;
  const cap = createHourCap(config.early.maxPerHour, now);
  const decided = new Set<string>();

  return {
    async pass(buffer) {
      const earlier = await watchedWallets(await deps.notes());
      if (earlier.size === 0) return [];
      const reported = new Set((await store.list()).flatMap((note) => note.txs));
      const at = now();
      const candidates = watchedBuys(buffer, new Set(earlier.keys()), at, {
        lookbackMs: config.early.lookbackSec * MS_PER_SEC,
        minBuyUsd: config.early.minBuyUsd,
      }).flatMap((candidate) => {
        const buys = candidate.buys.filter(
          (buy) => !reported.has(buy.txHash) && !decided.has(buy.txHash),
        );
        return buys.length === 0 ? [] : [{ ...candidate, buys }];
      });

      const notes: EarlyActiveNote[] = [];
      for (const candidate of candidates) {
        if (!cap.take()) {
          warn(`early: over ${config.early.maxPerHour} Angler checks an hour, a token waits`);
          break;
        }
        try {
          const token = await coingecko.token(candidate.mint);
          const { symbol } = token.data.data.attributes;
          const to = new Date(at);
          const from = new Date(at - config.early.newsWindowSec * MS_PER_SEC);
          const feed = await news.newsFeed(symbol, from, to);
          const count = itemsInWindow(feed.published, from, to);
          for (const buy of candidate.buys) decided.add(buy.txHash);
          if (!isSilent({ read: true, items: count })) continue;
          const note = buildEarlyActive({
            token: {
              symbol,
              mint: candidate.mint,
              source: {
                provider: 'coingecko',
                url: token.pageUrl,
                endpoint: token.endpoint,
                fetchedAt: to.toISOString(),
              },
            },
            candidate,
            check: {
              from,
              to,
              count,
              queryUrl: newsQueryUrl(config.angler, symbol, from, to),
            },
            earlier,
            poolPageUrl: coingecko.poolPageUrl,
            explorer: {
              url: config.solana.explorerUrl,
              accountPath: config.solana.explorerAccountPath,
              txPath: config.solana.explorerTxPath,
            },
            at: to.toISOString(),
            demo: config.demoMode,
            warn,
          });
          await store.save(note);
          notes.push(note);
        } catch (error) {
          warn(
            `early: ${candidate.mint}: ${error instanceof Error ? error.name : 'error'}, tried again next pass`,
          );
        }
      }
      return notes;
    },
  };
}
