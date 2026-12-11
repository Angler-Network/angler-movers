import { errorName } from '../error-name.ts';
import { entry } from '../evidence/draft.ts';
import { explorerSource } from '../evidence/source.ts';
import { type Buyer, buyerRank, type KeyedDraft, type SeriesFlow } from '../prenews/index.ts';
import {
  explorerPageUrl,
  type Receiver,
  RpcUnavailableError,
  receiverOf,
  type TransferSource,
} from '../sources/solana/index.ts';

export interface ReceiverContext {
  transfers: TransferSource;
  mint: string;
  explorer: { url: string; accountPath: string };
  at: string;
  warn: (message: string) => void;
  /** Transactions the note may still read: each is one Solana RPC call. */
  budget: { left: number };
}

/** What the listed buyers got in their largest purchase: one entry per buyer, undefined when the transaction was not read or did not settle it. */
export type Receivers = (Receiver | undefined)[];

/**
 * CoinGecko names the signer of a transaction, not the wallet that received the token: a routed or
 * bot transaction credits another wallet. The largest purchase of each listed buyer is read once on
 * Solana RPC. A transaction that cannot be read, or that credits several other wallets, is left
 * unresolved and the note calls the wallet a signer.
 */
export async function readReceivers(
  buyers: readonly Buyer[],
  ctx: Omit<ReceiverContext, 'explorer' | 'at'>,
): Promise<Receivers> {
  const byBuyer: Receivers = [];
  for (const buyer of buyers) {
    if (ctx.budget.left <= 0) {
      byBuyer.push(undefined);
      continue;
    }
    ctx.budget.left--;
    try {
      byBuyer.push(receiverOf(await ctx.transfers.transfer(buyer.txHash, ctx.mint), buyer.wallet));
    } catch (error) {
      ctx.warn(`whoknew: receiver of a transaction not read (${errorName(error)})`);
      // The node limits the calls: the rest of the note would only wait for the same refusal.
      if (error instanceof RpcUnavailableError) ctx.budget.left = 0;
      byBuyer.push(undefined);
    }
  }
  return byBuyer;
}

/** The wallet that holds the purchase: the one that received the token, else the signer. */
const holderOf = (buyer: Buyer, receiver: Receiver | undefined) =>
  receiver?.status === 'other' ? receiver.wallet : buyer.wallet;

/** What a buyer is credited with: all it bought when it received the token, else the one transaction known to credit another wallet. */
const creditedOf = (buyer: Buyer, receiver: Receiver | undefined) =>
  receiver?.status === 'other' ? buyer.txUsd : buyer.usd;

/**
 * One entry for each wallet that received the token. Two signers that credited one receiver are one
 * buyer, so it is counted once and its amount is the sum of what each signer credited to it. The
 * entry keeps the signer of its largest transaction. Entries whose trades read as automated come
 * last, then the largest first.
 */
export function groupByReceiver(
  buyers: readonly Buyer[],
  receivers: Receivers,
): { buyers: Buyer[]; receivers: Receivers } {
  const groups = new Map<string, { buyer: Buyer; receiver: Receiver | undefined }>();
  for (const [index, buyer] of buyers.entries()) {
    const receiver = receivers[index];
    const key = holderOf(buyer, receiver);
    const held = groups.get(key);
    if (!held) {
      groups.set(key, {
        buyer: { ...buyer, signers: 1, usd: creditedOf(buyer, receiver) },
        receiver,
      });
      continue;
    }
    const merged = held.buyer;
    const largest = buyer.txUsd > merged.txUsd;
    groups.set(key, {
      receiver: largest ? receiver : held.receiver,
      buyer: {
        ...merged,
        wallet: largest ? buyer.wallet : merged.wallet,
        txHash: largest ? buyer.txHash : merged.txHash,
        txUsd: largest ? buyer.txUsd : merged.txUsd,
        usd: merged.usd + creditedOf(buyer, receiver),
        soldUsd: merged.soldUsd + buyer.soldUsd,
        soldCount: merged.soldCount + buyer.soldCount,
        signers: (merged.signers ?? 1) + 1,
        trades: (merged.trades ?? 0) + (buyer.trades ?? 0),
        perMinute: Math.max(merged.perMinute ?? 0, buyer.perMinute ?? 0),
        signs: [...new Set([...(merged.signs ?? []), ...(buyer.signs ?? [])])],
      },
    });
  }
  const sorted = [...groups.values()].sort(
    (a, b) =>
      Number((a.buyer.signs?.length ?? 0) > 0) - Number((b.buyer.signs?.length ?? 0) > 0) ||
      b.buyer.usd - a.buyer.usd ||
      a.buyer.wallet.localeCompare(b.buyer.wallet),
  );
  return { buyers: sorted.map((g) => g.buyer), receivers: sorted.map((g) => g.receiver) };
}

/** The items that name the wallet that received the token, for the buyers of an already built flow. */
export function receiverItems(
  flow: SeriesFlow,
  receivers: Receivers,
  ctx: Pick<ReceiverContext, 'explorer' | 'at'>,
): KeyedDraft[] {
  const items: KeyedDraft[] = [];
  for (const [index, buyer] of flow.analysis.window.largestBuyers.entries()) {
    const receiver = receivers[index];
    if (!receiver) continue;
    const wallet = receiver.status === 'same' ? buyer.wallet : receiver.wallet;
    const url = explorerPageUrl(ctx.explorer.url, ctx.explorer.accountPath, wallet);
    const label = `${buyerRank(index, flow.windowScope)}: wallet that received the token in that transaction`;
    for (const draft of entry(
      'trades',
      label,
      wallet,
      'address',
      explorerSource(url, 'account', ctx.at),
    )) {
      items.push({ key: `buyer.${index}.receiver`, draft });
    }
  }
  return items;
}
