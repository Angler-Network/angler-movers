import { describe, expect, it } from 'vitest';
import { shortened } from './format.ts';

describe('the summary a card keeps', () => {
  it.each([
    [
      'a text that fits stays whole',
      'Pump.fun updates Callout Rewards.',
      120,
      'Pump.fun updates Callout Rewards.',
    ],
    [
      'a long text is cut at a word with an ellipsis',
      'Pump.fun updated the Callout Rewards program and raised the weekly pool for creators',
      40,
      'Pump.fun updated the Callout Rewards…',
    ],
    [
      'a cut never ends on a mark before the ellipsis',
      'One, two, three, four, five, six',
      14,
      'One, two…',
    ],
    ['a text with no space is cut where it is', 'x'.repeat(30), 10, `${'x'.repeat(10)}…`],
  ])('%s', (_name, text, max, expected) => {
    expect(shortened(text, max)).toBe(expected);
  });
});
