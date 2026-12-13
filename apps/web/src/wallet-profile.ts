import type { WalletLine } from '@angler-movers/core';
import { formatCount, hasNoPnlRecord, plural, pnlText, signedUsd } from './core.ts';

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

/** The one sentence the line of CoinGecko becomes: "Whole wallet: 145 tokens, realized PnL +$3.06B (103% stablecoin), unrealized PnL +$0.00." */
export function walletSentence(line: WalletLine, bought: number, rules: PnlRules): string {
  const pnl = pnlText(line, bought, rules);
  if (!pnl) return NO_PNL_RECORD;
  const stable = pnl.stableShare === undefined ? '' : ` (${percent(pnl.stableShare)} stablecoin)`;
  return `Whole wallet: ${formatCount(pnl.tokens)} ${plural(pnl.tokens, 'token')}, realized PnL ${signed(pnl.realizedUsd)}${stable}, unrealized PnL ${signed(pnl.unrealizedUsd)}.`;
}
