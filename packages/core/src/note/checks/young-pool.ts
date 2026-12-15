import type { Evidence, NoteDraft } from '../../data-model.ts';
import {
  CANDLES_RANGE_LABEL,
  CHANGE_SINCE_OPEN_LABEL,
  CLOSE_LATEST_LABEL,
  FIRST_CANDLE_GAP_LABEL,
  FIRST_CANDLE_OPEN_LABEL,
  FIRST_CANDLE_START_LABEL,
  LOW_LABEL,
} from '../../evidence/items/candle-items.ts';
import {
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
} from '../../evidence/items/pool-items.ts';
import { TOKEN_LABEL } from '../../evidence/items/token-items.ts';
import { type GroundingIssue, placeholderIds } from '../grounding.ts';
import { headlineText } from '../headline-text.ts';

type Sentence = NoteDraft['sentences'][number];

const labelled = (evidence: readonly Evidence[], kind: Evidence['kind'], label: string) =>
  evidence.find((item) => item.kind === kind && item.label === label);

/** The creation time of the top pool, present only when the pool is younger than the window. */
export const poolCreated = (evidence: readonly Evidence[]) =>
  labelled(evidence, 'pool', POOL_CREATED_LABEL);

/** The change computed from the candles of the pool, stored only for a pool younger than the window. */
const sinceOpenChange = (evidence: readonly Evidence[]) =>
  labelled(evidence, 'price_change', CHANGE_SINCE_OPEN_LABEL);

/**
 * The headline of a pool younger than the window. With the change computed from its candles it is
 * given since the pool opened; when the pool had no trade in the minute of its creation, it names the
 * start of the first candle and how long after the creation that is. Without the candles only
 * CoinGecko's figure exists, and the headline says so instead of naming a start it cannot show.
 * Undefined when the pool is not young or the evidence lacks the token or a change.
 */
export function youngPoolHeadline(evidence: readonly Evidence[]): string | undefined {
  const created = poolCreated(evidence);
  const token = labelled(evidence, 'token', TOKEN_LABEL);
  const computed = sinceOpenChange(evidence);
  const reported = labelled(evidence, 'price_change', PRICE_CHANGE_LABEL);
  if (!created || !token) return undefined;
  const start = labelled(evidence, 'window', FIRST_CANDLE_START_LABEL);
  const gap = labelled(evidence, 'window', FIRST_CANDLE_GAP_LABEL);
  if (computed) {
    return headlineText(
      token.id,
      computed,
      start && gap
        ? `since {${start.id}}, {${gap.id}} after its pool opened`
        : `since its pool opened at {${created.id}}`,
    );
  }
  return reported
    ? headlineText(
        token.id,
        reported,
        `by CoinGecko's figure for a pool created at {${created.id}}`,
      )
    : undefined;
}

/**
 * The pool age and where the change starts, in a sentence the agent writes: the model's draft is not
 * trusted to state them, and the creation is stated here only. With the candles it names the open and
 * the close the change runs between, and whether the first candle holds the creation; without them it
 * says the change is CoinGecko's own and covers less than the window.
 */
export function youngPoolSentence(evidence: readonly Evidence[]): Sentence | undefined {
  const created = poolCreated(evidence);
  if (!created) return undefined;
  const window = labelled(evidence, 'window', PRICE_WINDOW_LABEL);
  const age = window
    ? `less than {${window.id}} before the data was read`
    : 'less than the window before the data was read';
  const windowIds = window ? [window.id] : [];
  const open = labelled(evidence, 'ohlcv', FIRST_CANDLE_OPEN_LABEL);
  const close = labelled(evidence, 'ohlcv', CLOSE_LATEST_LABEL);
  const range = labelled(evidence, 'window', CANDLES_RANGE_LABEL);
  const change = sinceOpenChange(evidence);
  if (change && open && close && range) {
    const start = labelled(evidence, 'window', FIRST_CANDLE_START_LABEL);
    const first = start
      ? `The pool had no trade in the minute of its creation, so its first candle starts at {${start.id}}. The price went from the open of that candle, {${open.id}},`
      : `The price went from the open of its first candle, {${open.id}},`;
    return {
      text: `The top pool opened at {${created.id}}, ${age}. ${first} to {${close.id}} ({${change.id}}) over {${range.id}}.`,
      evidence: [
        created.id,
        ...windowIds,
        ...(start ? [start.id] : []),
        open.id,
        close.id,
        change.id,
        range.id,
      ],
    };
  }
  return {
    text: `The top pool was created at {${created.id}}, ${age}, so the change CoinGecko reports for it covers less than the window. No candle after its creation is stored, so the change is not computed from the first trade.`,
    evidence: [created.id, ...windowIds],
  };
}

/**
 * The sentence of `youngPoolSentence` states the creation, the open and the close once. A draft
 * sentence that states them again, or the lowest price when it is the open, repeats the note.
 */
export function youngPoolRepeatIssues(
  texts: readonly { where: GroundingIssue['where']; text: string }[],
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const created = poolCreated(evidence);
  if (!created) return [];
  const open = labelled(evidence, 'ohlcv', FIRST_CANDLE_OPEN_LABEL);
  const close = labelled(evidence, 'ohlcv', CLOSE_LATEST_LABEL);
  const low = labelled(evidence, 'ohlcv', LOW_LABEL);
  const stated: [string, string | undefined][] = [
    ['the creation time of the pool', created.id],
    ['the open price of the pool', open?.id],
    ['the latest close', close?.id],
    [
      'the lowest price, which is the open price',
      low && low.value === open?.value ? low.id : undefined,
    ],
  ];
  return texts.flatMap(({ where, text }) => {
    if (where === 'headline') return [];
    const ids = placeholderIds(text);
    return stated.flatMap(([what, id]) =>
      id !== undefined && ids.includes(id)
        ? [
            {
              where,
              problem: `states ${what} ({${id}}) again. The agent adds a sentence that states it once. Drop {${id}} from the sentence.`,
              droppable: true as const,
            },
          ]
        : [],
    );
  });
}

/**
 * A change of a young pool is not a change "over the last <window>": the pool did not exist for the
 * whole window. A draft that gives the change next to the window says more than the data shows.
 */
export function youngPoolIssues(
  texts: readonly { where: GroundingIssue['where']; text: string }[],
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const window = labelled(evidence, 'window', PRICE_WINDOW_LABEL);
  if (!poolCreated(evidence) || !window) return [];
  const changes = new Set(
    evidence.filter((item) => item.kind === 'price_change').map((item) => item.id),
  );
  return texts.flatMap(({ where, text }) => {
    const ids = placeholderIds(text);
    return ids.includes(window.id) && ids.some((id) => changes.has(id))
      ? [
          {
            where,
            problem: `gives the change over the last {${window.id}}, but the pool is younger than the window and its change does not cover the window. Drop {${window.id}} from the sentence; the agent adds a sentence that states the pool age.`,
          },
        ]
      : [];
  });
}
