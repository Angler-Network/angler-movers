import type { Evidence } from '../../data-model.ts';
import { type GroundingIssue, placeholderIds } from '../grounding.ts';

type Text = { where: GroundingIssue['where']; text: string };

/** A count of zero is the absence of something, not a finding: the sentence says "no sells", never "0 sells". */
export function zeroCountIssues(
  texts: readonly Text[],
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) =>
    [...new Set(placeholderIds(text))].flatMap((id) => {
      const item = byId.get(id);
      return item?.unit === 'count' && item.value === 0
        ? [
            {
              where,
              problem: `shows {${id}} ("${item.label}"), whose value is zero. Do not write a zero as a figure: say "no ..." in words, for example "no sells", or leave the item out.`,
            },
          ]
        : [];
    }),
  );
}
