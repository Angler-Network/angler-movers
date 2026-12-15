import type { Config, TokenAnswer } from '@angler-movers/core';
import { base58Address, boundedAnswer, coingeckoSource, createWhoKnew } from '../core.ts';
import { listNotes } from '../notes/notes.ts';
import { listWhoKnew } from '../who-knew/who-knew.ts';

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

/** The symbol and the name CoinGecko gives for a mint; undefined when it lists none or cannot be read (no key, demo mode without a recording). */
async function tokenIdentity(config: Config, mint: string): Promise<TokenAnswer['identity']> {
  try {
    const { symbol, name } = (await coingeckoSource(config).token(mint)).data.data.attributes;
    return { symbol: symbol.toUpperCase(), name };
  } catch {
    return undefined;
  }
}

const NONE_PREFIX = /^No stored Who knew note for \S+\.\s*/;

/**
 * What the agent knows about a token with no note: its symbol and name from CoinGecko, and why it has
 * no note, as the CLI says it. Live mode reads CoinGecko and the Angler feed, a bounded number of times
 * (`boundedAnswer`). Demo mode reads no feed and says so. A read that fails says that, so "no news" is
 * never written for a feed that was not read.
 */
export async function noNoteAnswer(config: Config, mint: string): Promise<TokenAnswer> {
  if (config.demoMode) {
    return {
      text: 'Demo mode has not read the Angler feed: it replays one recorded news event.',
      ...optional('identity', await tokenIdentity(config, mint)),
    };
  }
  return boundedAnswer(config, mint, async () => {
    const text = (await createWhoKnew(config).whyNone(mint, 'web')).replace(NONE_PREFIX, '');
    return { text, ...optional('identity', await tokenIdentity(config, mint)) };
  });
}

const optional = <K extends string, V>(key: K, value: V | undefined) =>
  value === undefined ? {} : ({ [key]: value } as Record<K, V>);
