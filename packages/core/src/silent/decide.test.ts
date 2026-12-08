import { describe, expect, it } from 'vitest';
import { isSilent, itemsInWindow } from './decide.ts';

const from = new Date('2026-12-07T12:00:00.000Z');
const to = new Date('2026-12-08T12:00:00.000Z');

describe('itemsInWindow', () => {
  it('counts an item at either end of the window', () => {
    expect(itemsInWindow([from.toISOString(), to.toISOString()], from, to)).toBe(2);
  });

  it('leaves out an item one millisecond outside the window', () => {
    const before = new Date(from.getTime() - 1).toISOString();
    const after = new Date(to.getTime() + 1).toISOString();
    expect(itemsInWindow([before, after], from, to)).toBe(0);
  });

  it('counts every item inside, one by one', () => {
    const inside = [
      '2026-12-07T13:00:00.000Z',
      '2026-12-08T01:00:00.000Z',
      '2026-12-08T11:59:59.000Z',
    ];
    expect(itemsInWindow(inside, from, to)).toBe(3);
  });
});

describe('isSilent', () => {
  it('is silent when the feed was read and holds no item', () => {
    expect(isSilent({ read: true, items: 0 })).toBe(true);
  });

  it('is not silent with one item', () => {
    expect(isSilent({ read: true, items: 1 })).toBe(false);
  });

  it('is not silent when the feed was not read: a failure says nothing about the news', () => {
    expect(isSilent({ read: false })).toBe(false);
  });
});
