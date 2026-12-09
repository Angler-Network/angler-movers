export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

/**
 * The series (and, for a partial window, the range of the data) that a figure of a Who knew note
 * repeats in its label. A group of the evidence table states it once, in its heading.
 */
const SERIES_QUALIFIER = / \((?:all|large)-trades series[^)]*\)/;

export const withoutSeries = (label: string): string => label.replace(SERIES_QUALIFIER, '');

const MINT_EDGE = 4;

/** A mint shortened to its first and last characters: enough to tell two tokens of one name apart. */
export const shortMint = (mint: string): string =>
  mint.length <= MINT_EDGE * 2 + 1 ? mint : `${mint.slice(0, MINT_EDGE)}…${mint.slice(-MINT_EDGE)}`;
