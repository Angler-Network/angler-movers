import type { Note } from '@angler-movers/core';

/** One example under the field: what it is, and the query it sends. */
export type AskExample = { label: string; query: string; title: string };

const EXAMPLES = 3;

/** The liquidity of the top pool a note stored, in USD; zero when it stored none. */
const liquidityOf = (note: Note): number => {
  const item = note.evidence.find((entry) => entry.kind === 'liquidity');
  return typeof item?.value === 'number' ? item.value : 0;
};

/**
 * The examples under the question field: the most liquid tokens that have a note, newest notes first
 * among equals, one per token. A deep pool is a token a reader knows; the query is the mint, so a
 * symbol shared by two tokens never sends the reader to the wrong one.
 */
export function askExamples(notes: readonly Note[]): AskExample[] {
  const seen = new Set<string>();
  return [...notes]
    .sort((a, b) => liquidityOf(b) - liquidityOf(a) || b.createdAt.localeCompare(a.createdAt))
    .filter((note) => {
      const { mint } = note.move.token;
      if (seen.has(mint) || liquidityOf(note) === 0) return false;
      seen.add(mint);
      return true;
    })
    .slice(0, EXAMPLES)
    .map(({ move: { token } }) => ({
      label: token.symbol,
      query: token.mint,
      title: `${token.name ?? token.symbol}: ${token.mint}`,
    }));
}
