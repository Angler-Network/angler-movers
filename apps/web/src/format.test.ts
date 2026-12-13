import { signedPct } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { signedPctText } from './format.ts';

describe('the signed percent of the browser', () => {
  it.each([6.574, -6.574, 0, -0.004, 0.004, -0.005, 120.5, -99.999])(
    'is the same text as the core one for %d',
    (pct) => {
      expect(signedPctText(pct)).toBe(signedPct(pct));
    },
  );
});
