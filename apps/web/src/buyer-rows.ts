import type { Evidence, PoolSummary } from '@angler-movers/core';

type Buyer = PoolSummary['buyers'][number];
type ById = ReadonlyMap<string, Evidence>;

/** One receiver of the token, with every signer that bought for it. */
export interface BuyerRow {
  /** The evidence item of the receiving wallet; the signer's when the receiver was not read. */
  receiver: string;
  /** The wallet that signed, when it is not the receiver and the receiver has one signer. */
  signer?: string;
  members: Buyer[];
  boughtUsd: number;
  /** Undefined when a signer's sells were not stored. */
  soldUsd?: number;
  /** The buyer of the largest transaction. */
  largest: Buyer;
}

const usd = (byId: ById, id: string | undefined): number | undefined => {
  const value = id ? byId.get(id)?.value : undefined;
  return typeof value === 'number' ? value : undefined;
};
const address = (byId: ById, id: string) => String(byId.get(id)?.value);

/**
 * The buyers of a pool, one row for each receiver: two signers that bought for the same wallet are
 * one buyer, largest first. A sum is the sum of stored figures and is shown as one.
 */
export function buyerRows(buyers: readonly Buyer[], byId: ById): BuyerRow[] {
  const groups = new Map<string, Buyer[]>();
  for (const buyer of buyers) {
    const key = address(byId, buyer.receiver ?? buyer.wallet);
    groups.set(key, [...(groups.get(key) ?? []), buyer]);
  }
  return [...groups.values()]
    .map((members): BuyerRow => {
      const [first] = members as [Buyer, ...Buyer[]];
      const sold = members.map((buyer) => usd(byId, buyer.soldUsd));
      const largest = members.reduce((top, next) =>
        (usd(byId, next.txUsd) ?? 0) > (usd(byId, top.txUsd) ?? 0) ? next : top,
      );
      const receiver = first.receiver ?? first.wallet;
      const differs =
        members.length === 1 && address(byId, first.wallet) !== address(byId, receiver);
      return {
        receiver,
        ...(differs && { signer: first.wallet }),
        members,
        boughtUsd: members.reduce((sum, buyer) => sum + (usd(byId, buyer.usd) ?? 0), 0),
        ...(sold.every((value) => value !== undefined) && {
          soldUsd: sold.reduce<number>((sum, value) => sum + (value ?? 0), 0),
        }),
        largest,
      };
    })
    .sort((a, b) => b.boughtUsd - a.boughtUsd);
}
