import type { WhoKnewNote } from '@angler-movers/core';
import { formatValue, isFlatChange, leadPool, plural } from './core.ts';

export interface CardFigure {
  text: string;
  /** The sign of a price change: the only figure of a card that takes a colour. */
  direction?: 'up' | 'down';
}

type Listed = Pick<WhoKnewNote, 'summary'> & {
  evidence: readonly Pick<WhoKnewNote['evidence'][number], 'id' | 'kind' | 'value' | 'unit'>[];
};

/**
 * The one line of figures of a card: what the lead pool bought and sold before the news, its
 * wallets and the price after. Each is a stored item of the note; a figure the note lacks is left out.
 * `window` is the time range that the trade data covers, from the stored item.
 */
export function cardLine(note: Listed): { figures: CardFigure[]; window?: string } | undefined {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const pool = leadPool(note.summary ?? [], byId);
  if (!pool) return undefined;
  const shown = (id: string | undefined) => {
    const item = id === undefined ? undefined : byId.get(id);
    return item && { text: formatValue(item), value: item.value };
  };
  const figures: CardFigure[] = [];
  const buy = shown(pool.buyUsd);
  const sell = shown(pool.sellUsd);
  const wallets = shown(pool.wallets);
  const after = shown(pool.after?.change);
  if (buy) figures.push({ text: buy.value === 0 ? 'Bought nothing' : `Bought ${buy.text}` });
  if (sell) figures.push({ text: sell.value === 0 ? 'Sold nothing' : `Sold ${sell.text}` });
  if (wallets) {
    const count = Number(wallets.value);
    figures.push({ text: `${wallets.text} ${plural(count, 'wallet')}` });
  }
  if (after) {
    const change = Number(after.value);
    const direction = isFlatChange(change) ? undefined : change > 0 ? 'up' : 'down';
    figures.push({
      text: `Price after ${after.text}`,
      ...(direction && { direction }),
    });
  }
  const whole = byId.get(pool.covered ?? '')?.value === 'yes';
  const window = shown(whole ? pool.window : (pool.covers ?? pool.window));
  return { figures, ...(window && { window: window.text }) };
}
