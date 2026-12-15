export type SubjectField = 'title' | 'summary';

/** What the rule found: which of the coin's two names stood where, and the words around it. */
export interface SubjectMatch {
  field: SubjectField;
  kind: 'symbol' | 'name';
  quote: string;
  /** The quoted text is Angler's English title or summary of a post in another language. */
  translated: boolean;
  /** The English name of the post's language, when Angler gives it and the quote is a translation. */
  language?: string | undefined;
}
