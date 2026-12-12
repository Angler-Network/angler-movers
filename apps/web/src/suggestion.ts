// Shared by the token field (in the browser) and the route that answers it, so it imports nothing from the server.

/** The shortest text that asks for suggestions: one letter would match half of the notes and cost a search. */
export const SUGGEST_MIN_CHARS = 2;

export interface Suggestion {
  symbol: string;
  name?: string | undefined;
  rank?: number | null | undefined;
  image?: string | undefined;
  /** Where picking it goes: the token page for a token the agent has a note about, else the search page that resolves the symbol. */
  href: string;
}
