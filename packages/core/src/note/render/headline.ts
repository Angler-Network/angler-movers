import type { Evidence } from '../../data-model.ts';
import { PRICE_CHANGE_LABEL, PRICE_WINDOW_LABEL } from '../../evidence/items/pool-items.ts';
import { TOKEN_LABEL } from '../../evidence/items/token-items.ts';
import { youngPoolHeadline } from '../checks/young-pool.ts';
import { headlineText } from '../headline-text.ts';

/**
 * The headline of a move note: the token, its signed change and the window, for every move and every
 * silent move, so a list of notes reads in one style. A symbol with a digit ("401k") is a stored
 * item like any figure, because a numeral may not appear in the text itself. A pool younger than the
 * window gives its change since its first candle instead of the window. Undefined when the evidence
 * lacks one of the three: the model's own headline stands.
 */
export function moveHeadline(evidence: readonly Evidence[]): string | undefined {
  const young = youngPoolHeadline(evidence);
  if (young) return young;
  const find = (kind: Evidence['kind'], label: string) =>
    evidence.find((item) => item.kind === kind && item.label === label);
  const token = find('token', TOKEN_LABEL);
  const change = find('price_change', PRICE_CHANGE_LABEL);
  const window = find('window', PRICE_WINDOW_LABEL);
  return token && change && window
    ? headlineText(token.id, change, `over the last {${window.id}}`)
    : undefined;
}
