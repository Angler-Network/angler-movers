import { base58Address } from '../util/address.ts';

/** What a chat asked for: tokens by symbol or mint, wallets, and the smallest move to send. */
export type Watchlist = {
  tokens: readonly string[];
  wallets: readonly string[];
  /** A move note is sent when the token's change is at least this many percent, up or down. */
  minPct: number;
};

/** The facts of a note that a list is matched against. */
export type AlertSubject =
  | { kind: 'move'; mint: string; symbol: string; changePct: number }
  | { kind: 'whoknew'; mint: string; symbol: string; buyers: readonly string[] };

/** Why a note matched, one entry per reason; a message says them back to the reader. */
export type AlertReason =
  | { kind: 'token'; symbol: string }
  | { kind: 'move'; changePct: number; minPct: number }
  | { kind: 'wallet'; wallet: string };

const SYMBOL = /^[A-Za-z0-9._-]{1,20}$/;

/** A watched token as stored: a mint as written, a symbol without a leading `$`. Undefined when it is neither. */
export function parseTokenInput(input: string): string | undefined {
  const text = input.trim().replace(/^\$/, '');
  if (base58Address.safeParse(text).success) return text;
  return SYMBOL.test(text) ? text : undefined;
}

const sameToken = (watched: string, subject: { mint: string; symbol: string }) =>
  watched === subject.mint || watched.toLowerCase() === subject.symbol.toLowerCase();

/**
 * The reasons a note matches a list, or undefined when it does not. A move note matches when its
 * token is watched and the change is at least `minPct`. A Who knew note matches when its token is
 * watched, or when a followed wallet is among its buyers before the news.
 */
export function matchAlert(list: Watchlist, subject: AlertSubject): AlertReason[] | undefined {
  const watched = list.tokens.some((token) => sameToken(token, subject));
  if (subject.kind === 'move') {
    if (!watched || Math.abs(subject.changePct) < list.minPct) return undefined;
    return [
      { kind: 'token', symbol: subject.symbol },
      { kind: 'move', changePct: subject.changePct, minPct: list.minPct },
    ];
  }
  const buyers = new Set(subject.buyers);
  const reasons: AlertReason[] = [
    ...(watched ? [{ kind: 'token' as const, symbol: subject.symbol }] : []),
    ...list.wallets
      .filter((wallet) => buyers.has(wallet))
      .map((wallet) => ({ kind: 'wallet' as const, wallet })),
  ];
  return reasons.length > 0 ? reasons : undefined;
}
