import { describe, expect, it } from 'vitest';
import { isSilent, itemsInWindow } from './decide.ts';

const from = new Date('2026-12-07T12:00:00.000Z');
const to = new Date('2026-12-08T12:00:00.000Z');
const msFrom = (base: Date, ms: number) => new Date(base.getTime() + ms).toISOString();

describe('itemsInWindow', () => {
  it.each([
    ['counts an item at either end of the window', [from.toISOString(), to.toISOString()], 2],
    ['leaves out an item one millisecond outside', [msFrom(from, -1), msFrom(to, 1)], 0],
  ])('%s', (_name, published, count) => {
    expect(itemsInWindow(published, from, to)).toBe(count);
  });
});

describe('isSilent', () => {
  it.each([
    ['is silent when the feed was read and holds no item', { read: true, items: 0 }, true],
    ['is not silent with one item', { read: true, items: 1 }, false],
    ['is not silent when the feed was not read: a failure says nothing', { read: false }, false],
  ] as const)('%s', (_name, feed, silent) => {
    expect(isSilent(feed)).toBe(silent);
  });
});
