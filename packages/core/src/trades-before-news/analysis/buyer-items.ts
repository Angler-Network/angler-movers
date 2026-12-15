import type { Source } from '../../data-model.ts';
import { entry } from '../../evidence/collect/draft.ts';
import { explorerSource } from '../../evidence/items/source.ts';
import { explorerPageUrl } from '../../sources/solana/index.ts';
import type { FlowFigures } from './analyze.ts';
import { type FlowEvidenceContext, type KeyedDraft, keyed } from './flow-types.ts';

/** The start of the labels of one listed buyer. */
export const buyerRank = (index: number, windowScope: string) =>
  `Largest buyer before publication ${index + 1} (${windowScope})`;

/** The start of the labels of one wallet that bought and sold in the window. */
export const bothWaysRank = (index: number, windowScope: string) =>
  `Wallet that bought and sold before publication ${index + 1} (${windowScope})`;

export function buyerItems(
  figures: FlowFigures,
  qualified: string,
  source: Source,
  { explorer, fetchedAt }: FlowEvidenceContext,
): KeyedDraft[] {
  return figures.largestBuyers.flatMap((buyer, index) => {
    const rank = buyerRank(index, qualified);
    const wallet = explorerPageUrl(explorer.url, explorer.accountPath, buyer.wallet);
    const tx = explorerPageUrl(explorer.url, explorer.txPath, buyer.txHash);
    return [
      ...keyed(
        `buyer.${index}.wallet`,
        entry(
          'trades',
          `${rank}: wallet`,
          buyer.wallet,
          'address',
          explorerSource(wallet, 'account', fetchedAt),
        ),
      ),
      ...keyed(
        `buyer.${index}.usd`,
        entry('trades', `${rank}: amount bought`, buyer.usd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.txUsd`,
        entry('trades', `${rank}: amount of its largest buy`, buyer.txUsd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.soldUsd`,
        entry('trades', `${rank}: amount sold in the same window`, buyer.soldUsd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.soldCount`,
        entry(
          'trades',
          `${rank}: number of sells in the same window`,
          buyer.soldCount,
          'count',
          source,
        ),
      ),
      ...keyed(
        `buyer.${index}.tx`,
        entry(
          'trades',
          `${rank}: largest buy transaction`,
          buyer.txHash,
          'address',
          explorerSource(tx, 'tx', fetchedAt),
        ),
      ),
      ...(buyer.trades === undefined
        ? []
        : keyed(
            `buyer.${index}.trades`,
            entry(
              'trades',
              `${rank}: trades of its signer in the window`,
              buyer.trades,
              'count',
              source,
            ),
          )),
      ...(buyer.signs && buyer.signs.length > 0
        ? keyed(
            `buyer.${index}.signs`,
            entry(
              'trades',
              `${rank}: what the trades of its signer show`,
              buyer.signs.join('; '),
              'text',
              source,
            ),
          )
        : []),
      ...((buyer.signers ?? 1) > 1
        ? keyed(
            `buyer.${index}.signers`,
            entry(
              'trades',
              `${rank}: signers that credited it`,
              buyer.signers ?? 1,
              'count',
              source,
            ),
          )
        : []),
    ];
  });
}

export function bothWaysItems(
  figures: FlowFigures,
  qualified: string,
  source: Source,
  { explorer, fetchedAt }: FlowEvidenceContext,
): KeyedDraft[] {
  return figures.boughtAndSold.flatMap((buyer, index) => {
    const rank = bothWaysRank(index, qualified);
    const wallet = explorerPageUrl(explorer.url, explorer.accountPath, buyer.wallet);
    const item = (name: string, what: string, value: number, unit: 'usd' | 'count') =>
      keyed(`both.${index}.${name}`, entry('trades', `${rank}: ${what}`, value, unit, source));
    return [
      ...keyed(
        `both.${index}.wallet`,
        entry(
          'trades',
          `${rank}: wallet`,
          buyer.wallet,
          'address',
          explorerSource(wallet, 'account', fetchedAt),
        ),
      ),
      ...item('usd', 'amount bought', buyer.usd, 'usd'),
      ...item('soldUsd', 'amount sold in the same window', buyer.soldUsd, 'usd'),
      ...item('soldCount', 'number of sells in the same window', buyer.soldCount, 'count'),
    ];
  });
}
