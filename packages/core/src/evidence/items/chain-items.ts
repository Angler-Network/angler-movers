import type { Fact, TokenFacts } from '../../sources/solana/index.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';

/** A revoked authority is stored as the word, not as a missing value: "revoked" is a fact. */
function authority(label: string, fact: Fact<string | null>): EvidenceDraft[] {
  return entry('authority', label, fact.value ?? 'revoked', 'text', fact.source);
}

export function chainItems(facts: TokenFacts): EvidenceDraft[] {
  return [
    ...entry('supply', 'Total supply', Number(facts.supply.value), 'tokens', facts.supply.source),
    ...authority('Mint authority', facts.mintAuthority),
    ...authority('Freeze authority', facts.freezeAuthority),
  ];
}
