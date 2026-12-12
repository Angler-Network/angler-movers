export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

/**
 * The series (and, for a partial window, the range of the data) that a figure of a Who knew note
 * repeats in its label. A group of the evidence table states it once, in its heading.
 */
const SERIES_QUALIFIER = / \((?:all|large)-trades series[^)]*\)/;

export const withoutSeries = (label: string): string => label.replace(SERIES_QUALIFIER, '');

/** What a token filter matches a row against: the symbol, the name and the mint, in lower case. */
export const searchText = (token: { symbol: string; name?: string; mint: string }): string =>
  [token.symbol, token.name, token.mint].filter(Boolean).join(' ').toLowerCase();

/** The text cut at the last word that fits in `max` characters, with an ellipsis; a text that fits is returned as it is. */
export function shortened(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}
