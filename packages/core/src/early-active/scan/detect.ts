import type { Config } from '../../config/config.ts';
import { sourceOf } from '../../evidence/items/source.ts';
import { feedBySubject } from '../../evidence/news/news-subject.ts';
import { isSilent, itemsInWindow } from '../../evidence/silent/decide.ts';
import { groundedOnly } from '../../note/index.ts';
import { type NewsSource, newsRequest } from '../../sources/angler/index.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import {
  RpcUnavailableError,
  receiverFailure,
  receiverOf,
  type TransferSource,
} from '../../sources/solana/index.ts';
import type { BufferState } from '../../trades-before-news/index.ts';
import { errorName } from '../../util/error-name.ts';
import { createHourCap } from '../../util/hour-cap.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { WhoKnewNote } from '../../whoknew/note-schema.ts';
import { repeatEarlyBuyers } from '../../whoknew/repeat/repeat.ts';
import { buildEarlyActive } from '../note/build.ts';
import { type EarlierBuy, earlierBuys } from '../note/earlier.ts';
import type { EarlyActiveNote } from '../note/note-schema.ts';
import type { EarlyActiveStore } from '../store.ts';
import type { BuildInput } from './evidence.ts';
import { type Buy, type Candidate, watchedBuys } from './signal.ts';

export interface DetectorDeps {
  config: Config;
  coingecko: Pick<CoingeckoSource, 'token' | 'poolPageUrl'>;
  transfers: TransferSource;
  news: Pick<NewsSource, 'newsFeed'>;
  /** The Who knew notes the repeat list reads, newest first. */
  notes: () => Promise<WhoKnewNote[]>;
  store: EarlyActiveStore;
  warn: (message: string) => void;
  now?: () => number;
}

/** What one Angler read of a token gave: its CoinGecko page, the window and the items about the token in it. */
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
  minBuyUsd: number,
): Promise<Map<string, EarlierBuy[]>> {
  const grounded = groundedOnly(notes);
  const byId = new Map(grounded.map((note) => [note.id, note]));
  const { buyers } = repeatEarlyBuyers(grounded, { maxWindows: 0, minBuyUsd });
  return new Map(
    buyers.map((buyer) => [
      buyer.wallet,
      buyer.events.flatMap((event) => {
        const note = byId.get(event.noteId);
        return note ? earlierBuys(note, buyer.wallet, minBuyUsd) : [];
      }),
    ]),
  );
}

async function read(
  { config, coingecko, news }: Pick<DetectorDeps, 'config' | 'coingecko' | 'news'>,
  mint: string,
  at: number,
): Promise<Checked> {
  const token = await coingecko.token(mint);
  const { symbol } = token.data.data.attributes;
  const to = new Date(at);
  const from = new Date(at - config.early.newsWindowSec * MS_PER_SEC);
  const feed = await news.newsFeed(symbol, from, to);
  const { about } = feedBySubject(feed, symbol, config.arrival.subjectFields);
  const published = about.map((item) => item.publishedAt);
  return { token, symbol, from, to, count: itemsInWindow(published, from, to) };
}

/**
 * The buys that a watched wallet signed and that credit the token to it, or whose transaction could
 * not be read: CoinGecko names the signer, and a transaction that credits another wallet is not a
 * purchase of this one. Each read is one Solana RPC call, `receiverMaxCalls` at most in a pass.
 */
async function ownBuys(
  { transfers, warn }: Pick<DetectorDeps, 'transfers' | 'warn'>,
  candidate: Candidate,
  budget: { left: number },
): Promise<Candidate> {
  const buys: Buy[] = [];
  for (const buy of candidate.buys) {
    if (budget.left <= 0) {
      buys.push(buy);
      continue;
    }
    budget.left--;
    const receiver = await transfers
      .transfer(buy.txHash, candidate.mint)
      .then((raw) => receiverOf(raw, buy.wallet))
      .catch((error: unknown) => {
        warn(`early: ${receiverFailure(error)}`);
        // The node limits the calls: the rest of the pass would only wait for the same refusal.
        if (error instanceof RpcUnavailableError) budget.left = 0;
        return undefined;
      });
    if (receiver?.status !== 'other') buys.push(buy);
  }
  return { ...candidate, buys };
}

function buildInput(
  { config, coingecko, warn }: Pick<DetectorDeps, 'config' | 'coingecko' | 'warn'>,
  candidate: Candidate,
  { token, symbol, from, to, count }: Checked,
  earlier: ReadonlyMap<string, readonly EarlierBuy[]>,
): BuildInput {
  return {
    token: { symbol, mint: candidate.mint, source: sourceOf(token, to.toISOString()) },
    candidate,
    check: { from, to, count, request: newsRequest(config.angler, symbol, from, to) },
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
  const { config, store, warn } = deps;
  const now = deps.now ?? Date.now;
  const cap = createHourCap(config.early.maxPerHour, now);
  const decided = new Set<string>();
  let watched: { key: string; wallets: Map<string, EarlierBuy[]> } | undefined;

  /** The watched wallets, worked out again only when the stored Who knew notes changed. */
  async function wallets(): Promise<Map<string, EarlierBuy[]>> {
    const notes = await deps.notes();
    const key = notes.map((note) => note.id).join('|');
    if (watched?.key !== key)
      watched = { key, wallets: await watchedWallets(notes, config.whoKnew.minBuyUsd) };
    return watched.wallets;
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

  return {
    async pass(buffer) {
      const earlier = await wallets();
      if (earlier.size === 0) return [];
      const at = now();
      const notes: EarlyActiveNote[] = [];
      const budget = { left: config.whoKnew.receiverMaxCalls };
      for (const found of await candidatesOf(buffer, earlier, at)) {
        if (!cap.take()) {
          warn(`early: over ${config.early.maxPerHour} Angler checks an hour, a token waits`);
          break;
        }
        let checked: Checked;
        try {
          checked = await read(deps, found.mint, at);
        } catch (error) {
          cap.refund();
          warn(`early: ${found.mint}: read failed (${errorName(error)}), tried again next pass`);
          continue;
        }
        for (const buy of found.buys) decided.add(buy.txHash);
        if (!isSilent({ read: true, items: checked.count })) continue;
        const candidate = await ownBuys(deps, found, budget);
        if (candidate.buys.length === 0) continue;
        try {
          const note = buildEarlyActive(buildInput(deps, candidate, checked, earlier));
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
