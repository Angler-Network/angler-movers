import type { Config } from '@angler-movers/core';
import { base58Address } from './core.ts';
import { listNotes } from './notes.ts';
import { listWhoKnew } from './who-knew.ts';

export interface KnownToken {
  mint: string;
  symbol: string;
  name?: string;
}

/** The tokens the agent holds a note about, one entry for each mint. */
export async function knownTokens(config: Config): Promise<KnownToken[]> {
  const [moves, whoKnew] = await Promise.all([listNotes(config), listWhoKnew(config)]);
  const byMint = new Map<string, KnownToken>();
  for (const { token } of whoKnew)
    byMint.set(token.mint, { mint: token.mint, symbol: token.symbol });
  for (const { move } of moves) {
    byMint.set(move.token.mint, {
      mint: move.token.mint,
      symbol: move.token.symbol,
      name: move.token.name,
    });
  }
  return [...byMint.values()];
}

export type Match = { kind: 'mint'; mint: string } | { kind: 'tokens'; tokens: KnownToken[] };

/**
 * What a query names. A mint opens its page, known or not. A symbol is looked up among the tokens
 * the agent holds a note about, ignoring case: one token opens its page, several are listed, and
 * the page never picks one for the visitor.
 */
export function matchQuery(tokens: readonly KnownToken[], query: string): Match {
  const text = query.trim();
  if (base58Address.safeParse(text).success) return { kind: 'mint', mint: text };
  const symbol = text.toLowerCase();
  return {
    kind: 'tokens',
    tokens: tokens.filter((token) => token.symbol.toLowerCase() === symbol),
  };
}
