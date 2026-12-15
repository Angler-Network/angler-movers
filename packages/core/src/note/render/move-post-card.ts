import type { Evidence } from '../../data-model.ts';
import type { CitedSource } from './cited.ts';
import { toPlainText } from './placeholders.ts';

/**
 * What a chat post of a note holds: the finding first, three figures, and the pages behind them. A
 * channel lays it out its own way (an embed, a message); the content is the same, and every figure
 * is a stored item shown as the page shows it.
 */
export interface PostCard {
  /** The token and what it did: "RAY: Unusual buying before". */
  title: string;
  /** Buys and sells are teal and red; a flow with nothing to say is neutral. */
  tone: 'up' | 'down' | 'neutral';
  /** One or two sentences, plain text. */
  verdict: string;
  /** Three figures at most. */
  fields: { name: string; value: string }[];
  /** The pages the figures come from, one per URL. */
  sources: CitedSource[];
}

/** The first `count` sentences of a plain text; a figure's decimal point never ends one. */
export function firstSentences(text: string, count: number): string {
  const parts = text.split(/(?<=[a-z0-9%)])\. (?=[A-Z])/);
  return parts.slice(0, count).join('. ').replace(/\.?$/, '.');
}

/** One stored figure as a card shows it; a zero amount is "none", never "$0.00". */
export function shownFigure(
  byId: ReadonlyMap<string, Evidence>,
  id: string | undefined,
): string | undefined {
  const item = id === undefined ? undefined : byId.get(id);
  if (!item) return undefined;
  return item.value === 0 && item.unit === 'usd' ? 'none' : toPlainText(`{${item.id}}`, byId);
}
