import type { Evidence } from '../../data-model.ts';
import { PRICE_CHANGE_LABEL } from '../../evidence/items/coingecko-items.ts';
import { base58Address } from '../../util/address.ts';

const POOL_PATH = /\/pools\/([^/?#]+)$/;

/** The pool page is the source of the pool's price change, so its address is the pool the evidence describes. */
export function poolOf(evidence: readonly Evidence[]): string | undefined {
  const change = evidence.find((e) => e.kind === 'price_change' && e.label === PRICE_CHANGE_LABEL);
  if (!change) return undefined;
  const address = POOL_PATH.exec(new URL(change.source.url).pathname)?.[1];
  return address && base58Address.safeParse(address).success ? address : undefined;
}
