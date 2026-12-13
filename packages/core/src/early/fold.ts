/** Every sentence about an earlier buy of a wallet starts with this. */
export const EARLIER_START = 'Earlier, wallet ';

/**
 * The sentences a list shows of an early buyers note: every sentence about the buy now and the
 * limits, and the first `keep` sentences about earlier buys. A wallet that bought before many news
 * items has one such sentence for each, so a list of them grows without end.
 */
export function foldEarlier<T extends { text: string }>(
  sentences: readonly T[],
  keep: number,
): { shown: T[]; folded: number } {
  let seen = 0;
  const shown = sentences.filter((sentence) => {
    if (!sentence.text.startsWith(EARLIER_START)) return true;
    seen += 1;
    return seen <= keep;
  });
  return { shown, folded: sentences.length - shown.length };
}
