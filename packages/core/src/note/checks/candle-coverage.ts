import type { Evidence, NoteDraft } from '../../data-model.ts';
import { CANDLES_RANGE_LABEL } from '../../evidence/items/candle-items.ts';
import { PRICE_CHANGE_LABEL, PRICE_WINDOW_LABEL } from '../../evidence/items/pool-items.ts';
import { WINDOWS } from '../../evidence/items/window.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import { isFlatChange } from '../format.ts';
import { poolCreated } from './young-pool.ts';

const PERIOD_SEPARATOR = ' to ';

const labelled = (evidence: readonly Evidence[], label: string) =>
  evidence.find((item) => item.label === label);

/**
 * A flat change over a window that the candles cover in part only: the pool had no trade in the
 * rest, and a reader of "flat" should know that. The agent writes the sentence, so the model's draft
 * is not trusted to state it. Undefined for a change that moved, a pool younger than the window (its
 * own sentence says so) or candles that cover the window.
 */
export function candleCoverageSentence(
  evidence: readonly Evidence[],
): NoteDraft['sentences'][number] | undefined {
  const change = labelled(evidence, PRICE_CHANGE_LABEL);
  const window = labelled(evidence, PRICE_WINDOW_LABEL);
  const range = labelled(evidence, CANDLES_RANGE_LABEL);
  if (!change || !window || !range || poolCreated(evidence)) return undefined;
  if (typeof change.value !== 'number' || !isFlatChange(change.value)) return undefined;
  const hours = Object.values(WINDOWS).find(({ text }) => text === window.value)?.hours;
  if (typeof range.value !== 'string' || hours === undefined) return undefined;
  const [from, to] = range.value.split(PERIOD_SEPARATOR).map((part) => Date.parse(part));
  if (from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)) {
    return undefined;
  }
  if (to - from >= hours * MS_PER_HOUR) return undefined;
  return {
    text: `The top pool has candles for {${range.id}} only, less than the last {${window.id}}: it has no candle, and so no trade, in the rest of the window.`,
    evidence: [range.id, window.id],
  };
}
