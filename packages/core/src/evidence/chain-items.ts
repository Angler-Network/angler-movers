import type { Fact, TokenFacts } from '../sources/solana/index.ts';
import { TOP_HOLDERS } from '../sources/solana/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';

const SHARE_DECIMALS = 4;

/** A revoked authority is stored as the word, not as a missing value: "revoked" is a fact. */
function authority(label: string, fact: Fact<string | null>): EvidenceDraft[] {
  return entry('authority', label, fact.value ?? 'revoked', 'text', fact.source);
}

/** Share of the supply in the largest accounts. Unavailable holders give no item and no error. */
function holderItems(holders: TokenFacts['holders']): EvidenceDraft[] {
  if (holders.status === 'unavailable') return [];
  const shares = holders.topHolders.value.slice(0, TOP_HOLDERS).map((holder) => holder.sharePct);
  const total = shares.reduce<number | null>(
    (sum, share) => (sum === null || share === null ? null : sum + share),
    0,
  );
  if (total === null || shares.length === 0) return [];
  return entry(
    'holders',
    'Share of the supply in the largest holder accounts',
    Number(total.toFixed(SHARE_DECIMALS)),
    'pct',
    holders.topHolders.source,
  );
}

export function chainItems(facts: TokenFacts): EvidenceDraft[] {
  return [
    ...entry('supply', 'Total supply', Number(facts.supply.value), 'tokens', facts.supply.source),
    ...holderItems(facts.holders),
    ...authority('Mint authority', facts.mintAuthority),
    ...authority('Freeze authority', facts.freezeAuthority),
  ];
}
