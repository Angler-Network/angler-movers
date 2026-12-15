import { createHash } from 'node:crypto';
import type { Config } from '../../config/config.ts';
import {
  createMemoSender,
  createRpc,
  type MemoSender,
  MemoUnconfirmedError,
  parseSecretKey,
} from '../../sources/solana/index.ts';
import { errorName } from '../../util/error-name.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import type { WhoKnewNote } from '../note-schema.ts';

/** What the memo says before the hash: the program of the text and the version of the canonical form. */
export const MEMO_PREFIX = 'angler-movers/whoknew/1:';

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };

/** Keys in order, so the same note always gives the same text. */
function canonical(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key] as Json)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * What a note says before the price after is known: the news item, the token, and for each pool its
 * window, whether the data covers it, what was bought and sold, and the buyers with their wallets,
 * amounts and transactions. Each value is a stored evidence item. The price after and the text of
 * the note are left out: a later read of the price changes them, and the figures here never change.
 */
export function committedPayload(note: WhoKnewNote): Json {
  const byId = new Map(note.evidence.map((item) => [item.id, item.value]));
  const value = (id: string | undefined): Json =>
    id === undefined ? null : (byId.get(id) ?? null);
  return {
    version: 1,
    news: { id: note.news.id, url: note.news.url, publishedAt: note.news.publishedAt },
    mint: note.token.mint,
    pools: (note.summary ?? []).map((pool) => ({
      pool: value(pool.pool),
      window: value(pool.window),
      covered: value(pool.covered),
      buyUsd: value(pool.buyUsd),
      sellUsd: value(pool.sellUsd),
      buyers: pool.buyers.map((buyer) => ({
        wallet: value(buyer.wallet),
        receiver: value(buyer.receiver),
        usd: value(buyer.usd),
        soldUsd: value(buyer.soldUsd),
        tx: value(buyer.tx),
      })),
    })),
  };
}

/** The SHA-256 of the canonical payload, as 64 hex characters. */
export const noteHash = (note: WhoKnewNote): string =>
  createHash('sha256')
    .update(canonical(committedPayload(note)))
    .digest('hex');

export const memoText = (hash: string): string => `${MEMO_PREFIX}${hash}`;

export type Committer = (note: WhoKnewNote) => Promise<NonNullable<WhoKnewNote['commit']>>;

/** The cluster a node's host names, when it does: the explorer link needs the same one. */
export function clusterOfNode(rpcUrl: string): 'devnet' | 'testnet' | undefined {
  const host = new URL(rpcUrl).hostname;
  if (host.includes('devnet')) return 'devnet';
  if (host.includes('testnet')) return 'testnet';
  return undefined;
}

/**
 * The step that records a note on chain: one memo with its hash, at most `maxPerHour` an hour in
 * this process (a restart starts the count again). The key is read at the first send, so a bad key
 * fails the commit of a note and never the page or the command that created the analyzer. A failed
 * or refused send leaves the note stored with a record that says so; a memo the cluster took but
 * did not confirm keeps its signature. Undefined where there is no key or the data is recorded.
 */
export function createCommitter(
  config: Config,
  warn: (message: string) => void,
  options: { sender?: MemoSender; now?: () => number } = {},
): Committer | undefined {
  const { secretKey, rpcUrl, cluster: setting, maxPerHour, confirmWaitSec } = config.noteCommit;
  if (config.demoMode || !secretKey) return undefined;
  const now = options.now ?? Date.now;
  const named = clusterOfNode(rpcUrl);
  const cluster = setting || named;
  let sender = options.sender;
  const senderOf = (): MemoSender => {
    if (setting && named && setting !== named) {
      throw new Error('NOTE_COMMIT_CLUSTER and the node of NOTE_COMMIT_RPC_URL name two clusters');
    }
    sender ??= createMemoSender(
      createRpc(rpcUrl, config.httpTimeoutMs),
      parseSecretKey(secretKey),
      {
        confirmWaitSec,
      },
    );
    return sender;
  };
  const sent: number[] = [];
  return async (note) => {
    const hash = noteHash(note);
    const record = {
      hash,
      at: new Date(now()).toISOString(),
      beforeOutcome: note.priceAfter?.complete !== true,
      ...(cluster && { cluster }),
    };
    while (sent.length > 0 && now() - (sent[0] ?? 0) >= MS_PER_HOUR) sent.shift();
    if (sent.length >= maxPerHour) return { ...record, status: 'skipped' };
    sent.push(now());
    try {
      const { signature, blockTime } = await senderOf().send(memoText(hash));
      return { ...record, ...(blockTime && { at: blockTime }), status: 'sent', signature };
    } catch (error) {
      warn(`whoknew: the note ${note.id} has no confirmed record on chain (${errorName(error)})`);
      return error instanceof MemoUnconfirmedError
        ? { ...record, status: 'unconfirmed', signature: error.signature }
        : { ...record, status: 'failed' };
    }
  };
}
