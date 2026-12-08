import { errorName } from '../error-name.ts';
import { entry } from '../evidence/draft.ts';
import { explorerSource } from '../evidence/source.ts';
import { buyerRank, type KeyedDraft, type SeriesFlow } from '../prenews/index.ts';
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

/** What the listed buyers of a flow got in their largest purchase: one entry per buyer, undefined when the transaction was not read or did not settle it. */
export interface Receivers {
  byBuyer: (Receiver | undefined)[];
  items: KeyedDraft[];
}

/**
 * CoinGecko names the signer of a transaction, not the wallet that received the token: a routed or
 * bot transaction credits another wallet. The largest purchase of each listed buyer is read once on
 * Solana RPC. A transaction that cannot be read, or that credits several other wallets, is left
 * unresolved and the note calls the wallet a signer.
 */
export async function resolveReceivers(flow: SeriesFlow, ctx: ReceiverContext): Promise<Receivers> {
  const { largestBuyers } = flow.analysis.window;
  const byBuyer: Receivers['byBuyer'] = [];
  const items: KeyedDraft[] = [];
  for (const [index, buyer] of largestBuyers.entries()) {
    if (ctx.budget.left <= 0) {
      byBuyer.push(undefined);
      continue;
    }
    ctx.budget.left--;
    let receiver: Receiver | undefined;
    try {
      receiver = receiverOf(await ctx.transfers.transfer(buyer.txHash, ctx.mint), buyer.wallet);
    } catch (error) {
      ctx.warn(`whoknew: receiver of a transaction not read (${errorName(error)})`);
      // The node limits the calls: the rest of the note would only wait for the same refusal.
      if (error instanceof RpcUnavailableError) ctx.budget.left = 0;
    }
    byBuyer.push(receiver);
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
  return { byBuyer, items };
}
