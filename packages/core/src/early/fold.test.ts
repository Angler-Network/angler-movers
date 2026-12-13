import { describe, expect, it } from 'vitest';
import { EARLIER_START, foldEarlier } from './fold.ts';

const now = { text: 'Wallet {e1} bought {e2}.' };
const limits = { text: 'This note covers only the pools that the agent buffers.' };
const earlier = (n: number) => ({ text: `${EARLIER_START}{e${n}} was among the largest buyers.` });

describe('foldEarlier', () => {
  it('keeps the buy now and the limits, and only the first earlier buys', () => {
    const sentences = [now, earlier(1), earlier(2), earlier(3), earlier(4), limits];
    const { shown, folded } = foldEarlier(sentences, 2);
    expect(shown).toEqual([now, earlier(1), earlier(2), limits]);
    expect(folded).toBe(2);
  });
});
