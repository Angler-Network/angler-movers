import type { Fact, TokenFacts } from '../sources/solana/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';

/** A revoked authority is stored as the word, not as a missing value: "revoked" is a fact. */
function authority(label: string, fact: Fact<string | null>): EvidenceDraft[] {
  return entry('authority', label, fact.value ?? 'revoked', 'text', fact.source);
}

/** Share of the supply in the listed holder accounts. Unavailable holders give no item and no error. */
function holderItems(holders: TokenFacts['holders']): EvidenceDraft[] {
  if (holders.status === 'unavailable') return [];
  const { value, source } = holders.topHoldersSharePct;
  return entry(
    'holders',
    'Share of the supply in the largest holder accounts',
    value,
    'pct',
    source,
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
