import {
  CANDLES_RANGE_LABEL,
  HIGH_LABEL,
  LOW_LABEL,
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence } from '../model.ts';
import { type GroundingIssue, placeholderIds } from './grounding.ts';

type Text = { where: GroundingIssue['where']; text: string };

/**
 * Percentage points a change may exceed the width of the range by. The change comes from the pool
 * route and the range from the candles: two reads a few seconds apart, so the last trades can
 * sit in one and not in the other. A real mismatch is far larger.
 */
const RANGE_SLACK_PCT = 1;
const PCT = 100;

const labelled = (evidence: readonly Evidence[], label: string) =>
  evidence.find((item) => item.label === label);

/**
 * The note states a range of prices next to its change. Three rules keep the pair honest: a range is
 * given with the time range of its candles, the range of a pool younger than the window is given with
 * the time the pool was created (the candles start there, not at the window start), and a change that
 * cannot fit inside the range is not stated beside it (a fall of 20% needs a high at least 25% above
 * the low).
 */
export function rangeIssues(
  texts: readonly Text[],
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const high = labelled(evidence, HIGH_LABEL);
  const low = labelled(evidence, LOW_LABEL);
  const range = labelled(evidence, CANDLES_RANGE_LABEL);
  const change = labelled(evidence, PRICE_CHANGE_LABEL);
  const created = labelled(evidence, POOL_CREATED_LABEL);
  if (!high || !low) return [];
  const issues: GroundingIssue[] = texts.flatMap(({ where, text }) => {
    const ids = placeholderIds(text);
    if (!ids.includes(high.id) && !ids.includes(low.id)) return [];
    const found: GroundingIssue[] = [];
    if (range && !ids.includes(range.id)) {
      found.push({
        where,
        problem: `gives the highest or the lowest price without the time range of its candles. Add "over {${range.id}}" ("${range.label}") to the same sentence and cite ${range.id}.`,
      });
    }
    if (created && !ids.includes(created.id)) {
      found.push({
        where,
        problem: `gives the highest or the lowest price of a pool younger than the window without saying when the pool was created. Add "the pool was created at {${created.id}}" ("${created.label}") to the same sentence, say that the range starts after that time, and cite ${created.id}.`,
      });
    }
    return found;
  });
  if (
    change === undefined ||
    typeof change.value !== 'number' ||
    typeof high.value !== 'number' ||
    typeof low.value !== 'number' ||
    low.value <= 0
  ) {
    return issues;
  }
  const states = (item: Evidence) =>
    texts.some(({ text }) => placeholderIds(text).includes(item.id));
  const widthPct = ((high.value - low.value) / low.value) * PCT;
  if (
    states(change) &&
    states(high) &&
    states(low) &&
    Math.abs(change.value) > widthPct + RANGE_SLACK_PCT
  ) {
    issues.push({
      where: 'output',
      problem: `states a change of ${change.value}% beside a lowest and highest price that are only ${widthPct.toFixed(1)}% apart: the change cannot fit inside that range. Drop the lowest and the highest price from the note, or the sentence that gives them.`,
    });
  }
  return issues;
}
