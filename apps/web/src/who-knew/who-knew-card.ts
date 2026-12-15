import type { WhoKnewNote } from '@angler-movers/core';
import { formatValue, isFlatChange, leadPool, plural } from '../core.ts';

/** The price change after the news, the figure at the end of a row: the only one that takes a colour. */
export interface CardAfter {
  text: string;
  /** Undefined for a change too small to call a direction. */
  direction?: 'up' | 'down';
}

type Listed = Pick<WhoKnewNote, 'summary'> & {
  evidence: readonly Pick<WhoKnewNote['evidence'][number], 'id' | 'kind' | 'value' | 'unit'>[];
};

/**
 * The figures of a row: what the lead pool bought and sold before the news and its wallets, then
 * the price change after it. Each is a stored item of the note; a figure the note lacks is left out.
 * `window` is the time range that the trade data covers, from the stored item.
 */
export function cardLine(
  note: Listed,
): { figures: string[]; after?: CardAfter; window?: string } | undefined {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const pool = leadPool(note.summary ?? [], byId);
  if (!pool) return undefined;
  const shown = (id: string | undefined) => {
    const item = id === undefined ? undefined : byId.get(id);
    return item && { text: formatValue(item), value: item.value };
  };
  const figures: string[] = [];
  const buy = shown(pool.buyUsd);
  const sell = shown(pool.sellUsd);
  const wallets = shown(pool.wallets);
  const change = shown(pool.after?.change);
  if (buy) figures.push(buy.value === 0 ? 'Bought nothing' : `Bought ${buy.text}`);
  if (sell) figures.push(sell.value === 0 ? 'Sold nothing' : `Sold ${sell.text}`);
  if (wallets) figures.push(`${wallets.text} ${plural(Number(wallets.value), 'wallet')}`);
  let after: CardAfter | undefined;
  if (change) {
    const pct = Number(change.value);
    const direction = isFlatChange(pct) ? undefined : pct > 0 ? 'up' : 'down';
    after = { text: change.text, ...(direction && { direction }) };
  }
  const whole = byId.get(pool.covered ?? '')?.value === 'yes';
  const window = shown(whole ? pool.window : (pool.covers ?? pool.window));
  return { figures, ...(after && { after }), ...(window && { window: window.text }) };
}
