import type { RepeatBuyer, WalletLine } from '@angler-movers/core';
import {
  formatCount,
  formatTime,
  formatUsd,
  hasNoPnlRecord,
  plural,
  pnlText,
  signedUsd,
  tokensText,
} from '../core.ts';

export type PnlRules = Parameters<typeof pnlText>[2];

export const percent = (share: number) => `${Math.round(share * 100)}%`;
export const signed = signedUsd;

/** The reason the wallet reads as a router or a bot, in the words of the figures that make it so. */
export function botReason(line: WalletLine, bought: number, rules: PnlRules): string | undefined {
  const pnl = pnlText(line, bought, rules);
  const reasons = [
    pnl?.stableShare !== undefined &&
      `${percent(pnl.stableShare)} of its realized profit is stablecoin`,
    pnl?.outsized && 'its profit is far above what it bought in these events',
  ].filter((reason) => typeof reason === 'string');
  return reasons.length > 0 ? reasons.join(', and ') : undefined;
}

/** Why a wallet profile shows nothing: CoinGecko holds no record for it. */
export const NO_PNL_RECORD = 'CoinGecko has no profit and loss record for this wallet.';

/** Why the wallet column shows the em dash and no figure, for its title and a screen reader. */
export function noProfileReason(line: WalletLine | undefined): string {
  if (!line) return 'CoinGecko line not read';
  return hasNoPnlRecord(line)
    ? NO_PNL_RECORD
    : 'CoinGecko gave no unrealized profit and loss for this wallet';
}

/** What the figures of a line are and when CoinGecko gave them: "Whole wallet, read 12 Dec 2026, 18:34 UTC". */
export const wholeWallet = (line: WalletLine) =>
  `Whole wallet, read ${formatTime(line.source.fetchedAt)}`;

/** The one sentence the line of CoinGecko becomes: "Whole wallet, read 12 Dec 2026, 18:34 UTC: 145 tokens, realized PnL +$3.06B (103% stablecoin), unrealized PnL +$0.00." */
export function walletSentence(line: WalletLine, bought: number, rules: PnlRules): string {
  const pnl = pnlText(line, bought, rules);
  if (!pnl) return NO_PNL_RECORD;
  const stable = pnl.stableShare === undefined ? '' : ` (${percent(pnl.stableShare)} stablecoin)`;
  return `${wholeWallet(line)}: ${formatCount(pnl.tokens)} ${plural(pnl.tokens, 'token')}, realized PnL ${signed(pnl.realizedUsd)}${stable}, unrealized PnL ${signed(pnl.unrealizedUsd)}.`;
}

/** The total of a repeat buyer, short: "≥ $323.78K" when it is a lower bound (see LOWER_BOUND_TOTAL), else the exact sum. */
export const boughtShort = (buyer: Pick<RepeatBuyer, 'totalUsd' | 'folded'>) =>
  `${buyer.folded > 0 ? '≥ ' : ''}${formatUsd(buyer.totalUsd)}`;

/** The phone line of a repeat buyer: "52 news · 1 token · Bought $292.57K · Net +$480.75K"; the net only where sales are stored. */
export const walletCounts = (
  buyer: Pick<RepeatBuyer, 'newsCount' | 'tokenCount' | 'totalUsd' | 'folded'>,
  net: string | undefined,
) =>
  [
    `${formatCount(buyer.newsCount)} news`,
    tokensText(buyer.tokenCount),
    `Bought ${boughtShort(buyer)}`,
    ...(net ? [`Net ${net}`] : []),
  ].join(' · ');

/** The id of the box that lists the shared transactions of a wallet, in its row of the list. */
export const sharedBoxId = (wallet: string) => `shared-${wallet}`;

/** Where the shared transactions flag of a wallet leads: its own box, which lists every shared transaction. */
export const sharedHref = (wallet: string): `#${string}` => `#${sharedBoxId(wallet)}`;
