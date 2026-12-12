import type { Evidence, PoolSummary } from '@angler-movers/core';

export type Buyer = PoolSummary['buyers'][number];

/** One buyer of a table: the receiver's row, and every row of the signers that credited it, the first being the row itself. */
export interface BuyerRow {
  buyer: Buyer;
  signers: Buyer[];
}

/**
 * One row for each wallet that received the token. A note stored with two rows for one receiver
 * (two signers) shows them as one row and lists the signers under it. No figure is added: the row
 * keeps the figures of its first signer, and each signer shows its own.
 */
export function rowsByReceiver(buyers: readonly Buyer[], byId: ReadonlyMap<string, Evidence>) {
  const rows = new Map<string, BuyerRow>();
  for (const buyer of buyers) {
    const holder = buyer.receiver ?? buyer.wallet;
    const key = String(byId.get(holder)?.value ?? holder);
    const row = rows.get(key);
    if (row) row.signers.push(buyer);
    else rows.set(key, { buyer, signers: [buyer] });
  }
  return [...rows.values()];
}
