import type { Evidence, Move, NoteDraft } from '../data-model.ts';
import { noteChangeItem } from '../evidence/items/move-change.ts';
import { POOL_CHOICE_LABEL, PRICE_WINDOW_LABEL } from '../evidence/items/pool-items.ts';
import { TRADES_RANGE_LABEL } from '../evidence/items/trade-items.ts';
import { poolCreated } from '../note/checks/young-pool.ts';
import type { NoteModel } from '../note/llm/provider.ts';
import { moveHeadline } from '../note/render/headline.ts';

const labelled = (evidence: readonly Evidence[], label: string) =>
  evidence.find((item) => item.label === label);

/**
 * A draft that passes every check of the evidence it is given: it names the window of the change,
 * and the range of the trades if the evidence has one. For tests whose subject is not the wording.
 */
export function groundedDraft(move: Move, evidence: readonly Evidence[]): NoteDraft {
  const change = noteChangeItem(evidence) ?? evidence[0];
  const window = poolCreated(evidence) ? undefined : labelled(evidence, PRICE_WINDOW_LABEL);
  const range = labelled(evidence, TRADES_RANGE_LABEL);
  const pool = labelled(evidence, POOL_CHOICE_LABEL);
  const id = change?.id ?? 'e1';
  const over = window ? ` over the last {${window.id}}` : '';
  const inPool = pool ? ` in {${pool.id}}` : '';
  return {
    headline: moveHeadline(evidence) ?? `${move.token.symbol} moved${over}`,
    sentences: [
      {
        text: `The change${over}${inPool} was {${id}}.`,
        evidence: [id, ...(window ? [window.id] : []), ...(pool ? [pool.id] : [])],
      },
      ...(range ? [{ text: `The trades cover {${range.id}}.`, evidence: [range.id] }] : []),
    ],
  };
}

/** A model that writes `groundedDraft`. */
export const groundedModel: NoteModel = {
  draft: async (move, evidence) => groundedDraft(move, evidence),
};
