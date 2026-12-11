import type { WhoKnewNote } from '@angler-movers/core';

export interface NetFlow {
  side: 'buy' | 'sell';
  /** How much of the traded USD the larger side is, from 0 to 1. Drawn as the width of the bar; never printed. */
  share: number;
  buyUsd: number;
  sellUsd: number;
  /** The pool price change after the news, in percent, from the stored candles. */
  after?: number;
}

type Listed = Pick<WhoKnewNote, 'summary'> & {
  evidence: readonly Pick<WhoKnewNote['evidence'][number], 'id' | 'value'>[];
};

/** What a list row draws: the larger side of the first pool that holds a trade, and the price after of that pool. Undefined when no pool holds one. */
export function netFlow({ summary, evidence }: Listed): NetFlow | undefined {
  const byId = new Map(evidence.map((item) => [item.id, item.value]));
  const number = (id: string | undefined) => {
    const value = id ? byId.get(id) : undefined;
    return typeof value === 'number' ? value : undefined;
  };
  for (const pool of summary ?? []) {
    const buyUsd = number(pool.buyUsd);
    const sellUsd = number(pool.sellUsd);
    if (pool.empty || buyUsd === undefined || sellUsd === undefined || buyUsd + sellUsd <= 0)
      continue;
    const after = number(pool.after?.change);
    return {
      side: buyUsd >= sellUsd ? 'buy' : 'sell',
      share: Math.abs(buyUsd - sellUsd) / (buyUsd + sellUsd),
      buyUsd,
      sellUsd,
      ...(after !== undefined && { after }),
    };
  }
  return undefined;
}
