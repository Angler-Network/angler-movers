import type { Direction } from '@angler-movers/core';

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
/**
 * A text with its first letter in upper case, for a sentence that starts with a shared phrase. A
 * first-letter style needs a block box, and a block box breaks the line before the full stop after it.
 */
export const sentenceCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function shortened(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

const PCT_DECIMALS = 2;
const twoDecimals = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: PCT_DECIMALS,
  maximumFractionDigits: PCT_DECIMALS,
});

/**
 * A change in percent with the true minus sign, rounded before it is signed: the rule of core
 * `signedPct`, for a component that runs in the browser, where the core package is not loaded.
 */
export function signedPctText(pct: number): string {
  let decimals = PCT_DECIMALS;
  while (pct > -100 && Number(pct.toFixed(decimals)) <= -100 && decimals < 8) decimals += 1;
  if (decimals > PCT_DECIMALS) {
    const size = Math.abs(Number(pct.toFixed(decimals))).toFixed(decimals);
    return `\u2212${size}%`;
  }
  const rounded = Number(pct.toFixed(PCT_DECIMALS));
  const size = twoDecimals.format(Math.abs(rounded));
  if (rounded === 0) return `${size}%`;
  return `${rounded > 0 ? '+' : '\u2212'}${size}%`;
}

/** The rule of core `changeDirection`, for the browser: a change shown as 0.00% is flat. */
export const pctDirection = (pct: number): Direction =>
  Math.abs(pct) < 0.5 * 10 ** -PCT_DECIMALS ? 'flat' : pct > 0 ? 'up' : 'down';

/** The colour of a signed figure: green up, red down, and muted when it is flat. */
export const TONE: Record<Direction, string> = {
  up: 'text-app-up',
  down: 'text-app-down',
  flat: 'text-app-muted',
};
