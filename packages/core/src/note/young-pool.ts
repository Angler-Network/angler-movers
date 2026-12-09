import {
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
  TOKEN_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence, NoteDraft } from '../model.ts';
import { type GroundingIssue, placeholderIds } from './grounding.ts';
import { headlineText } from './headline-text.ts';

type Sentence = NoteDraft['sentences'][number];

const labelled = (evidence: readonly Evidence[], kind: Evidence['kind'], label: string) =>
  evidence.find((item) => item.kind === kind && item.label === label);

/** The creation time of the top pool, present only when the pool is younger than the window. */
export const poolCreated = (evidence: readonly Evidence[]) =>
  labelled(evidence, 'pool', POOL_CREATED_LABEL);

/**
 * The headline of a pool younger than the window: its change runs from its first trade, so it is
 * given since the pool opened, not over the window. Undefined when the pool is not young or the
 * evidence lacks the token or the change.
 */
export function youngPoolHeadline(evidence: readonly Evidence[]): string | undefined {
  const created = poolCreated(evidence);
  const token = labelled(evidence, 'token', TOKEN_LABEL);
  const change = labelled(evidence, 'price_change', PRICE_CHANGE_LABEL);
  return created && token && change
    ? headlineText(token.id, change, `since its pool opened at {${created.id}}`)
    : undefined;
}

/** The pool age, in a sentence the agent writes: the model's draft is not trusted to state it. */
export function youngPoolSentence(evidence: readonly Evidence[]): Sentence | undefined {
  const created = poolCreated(evidence);
  if (!created) return undefined;
  const window = labelled(evidence, 'window', PRICE_WINDOW_LABEL);
  const age = window
    ? `less than {${window.id}} before the data was read`
    : 'less than the window before the data was read';
  return {
    text: `The top pool was created at {${created.id}}, ${age}, so the change and the price range start at its first trade.`,
    evidence: [created.id, ...(window ? [window.id] : [])],
  };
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
            problem: `gives the change over the last {${window.id}}, but the pool is younger than the window and its change starts at its first trade. Drop {${window.id}} from the sentence; the agent adds a sentence that states the pool age.`,
          },
        ]
      : [];
  });
}
