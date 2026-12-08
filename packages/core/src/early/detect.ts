import type { Config } from '../config.ts';
import { errorName } from '../error-name.ts';
import { sourceOf } from '../evidence/source.ts';
import { createHourCap } from '../hour-cap.ts';
import { groundedOnly } from '../note/index.ts';
import type { BufferState } from '../prenews/index.ts';
import { isSilent, itemsInWindow } from '../silent/decide.ts';
import { type NewsSource, newsQueryUrl } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { MS_PER_SEC } from '../time.ts';
import type { WhoKnewNote } from '../whoknew/model.ts';
import { repeatEarlyBuyers } from '../whoknew/repeat.ts';
import { buildEarlyActive } from './build.ts';
import { type EarlierBuy, earlierBuys } from './earlier.ts';
import type { BuildInput } from './evidence.ts';
import type { EarlyActiveNote } from './model.ts';
import { type Candidate, watchedBuys } from './signal.ts';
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

/** What one Angler read of a token gave: its Coingecko page, the window and the items in it. */
interface Checked {
  token: Awaited<ReturnType<CoingeckoSource['token']>>;
  symbol: string;
  from: Date;
  to: Date;
  count: number;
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
  const grounded = groundedOnly(notes);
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
 * `maxPerHour` reads; a read that failed gives its slot back and is tried again on the next pass. A
 * purchase is decided once: a stored note lists its transactions, and a token with news is not read
 * again for the same purchases while the process runs. A token that got a note waits
 * `tokenCooldownSec` for the next one: purchases made meanwhile that are still inside the look-back
 * window are listed by it.
 */
export function createDetector(deps: DetectorDeps): Detector {
  const { config, coingecko, news, store, warn } = deps;
  const now = deps.now ?? Date.now;
  const cap = createHourCap(config.early.maxPerHour, now);
  const decided = new Set<string>();
  let watched: { key: string; wallets: Map<string, EarlierBuy[]> } | undefined;

  /** The watched wallets, worked out again only when the stored Who knew notes changed. */
  async function wallets(): Promise<Map<string, EarlierBuy[]>> {
    const notes = await deps.notes();
    const key = notes.map((note) => note.id).join('|');
    if (watched?.key !== key) watched = { key, wallets: await watchedWallets(notes) };
    return watched.wallets;
  }

  async function read(mint: string, at: number): Promise<Checked> {
    const token = await coingecko.token(mint);
    const { symbol } = token.data.data.attributes;
    const to = new Date(at);
    const from = new Date(at - config.early.newsWindowSec * MS_PER_SEC);
    const feed = await news.newsFeed(symbol, from, to);
    return { token, symbol, from, to, count: itemsInWindow(feed.published, from, to) };
  }

  /** The tokens with purchases of watched wallets that no stored note lists, are not decided and are not cooling. */
  async function candidatesOf(
    buffer: BufferState,
    earlier: ReadonlyMap<string, readonly EarlierBuy[]>,
    at: number,
  ) {
    const stored = await store.list();
    const reported = new Set(stored.flatMap((note) => note.txs));
    const cooldownMs = config.early.tokenCooldownSec * MS_PER_SEC;
    const cooling = new Set(
      stored
        .filter((note) => Date.parse(note.createdAt) + cooldownMs > at)
        .map((note) => note.token.mint),
    );
    return watchedBuys(buffer, new Set(earlier.keys()), at, {
      lookbackMs: config.early.lookbackSec * MS_PER_SEC,
      minBuyUsd: config.early.minBuyUsd,
    }).flatMap((candidate) => {
      const buys = candidate.buys.filter(
        (buy) => !reported.has(buy.txHash) && !decided.has(buy.txHash),
      );
      return buys.length === 0 || cooling.has(candidate.mint) ? [] : [{ ...candidate, buys }];
    });
  }

  function buildInput(
    candidate: Candidate,
    { token, symbol, from, to, count }: Checked,
    earlier: ReadonlyMap<string, readonly EarlierBuy[]>,
  ): BuildInput {
    return {
      token: { symbol, mint: candidate.mint, source: sourceOf(token, to.toISOString()) },
      candidate,
      check: { from, to, count, queryUrl: newsQueryUrl(config.angler, symbol, from, to) },
      earlier,
      minBuyUsd: config.early.minBuyUsd,
      poolPageUrl: coingecko.poolPageUrl,
      explorer: {
        url: config.solana.explorerUrl,
        accountPath: config.solana.explorerAccountPath,
        txPath: config.solana.explorerTxPath,
      },
      at: to.toISOString(),
      demo: config.demoMode,
      warn,
    };
  }

  return {
    async pass(buffer) {
      const earlier = await wallets();
      if (earlier.size === 0) return [];
      const at = now();
      const notes: EarlyActiveNote[] = [];
      for (const candidate of await candidatesOf(buffer, earlier, at)) {
        if (!cap.take()) {
          warn(`early: over ${config.early.maxPerHour} Angler checks an hour, a token waits`);
          break;
        }
        let checked: Checked;
        try {
          checked = await read(candidate.mint, at);
        } catch (error) {
          cap.refund();
          warn(
            `early: ${candidate.mint}: read failed (${errorName(error)}), tried again next pass`,
          );
          continue;
        }
        for (const buy of candidate.buys) decided.add(buy.txHash);
        if (!isSilent({ read: true, items: checked.count })) continue;
        try {
          const note = buildEarlyActive(buildInput(candidate, checked, earlier));
          await store.save(note);
          notes.push(note);
        } catch (error) {
          warn(`early: ${candidate.mint}: no note (${errorName(error)})`);
        }
      }
      return notes;
    },
  };
}
