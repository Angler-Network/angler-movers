import { describe, expect, it } from 'vitest';
import { paged, pageOf } from './paging.ts';

describe('pageOf', () => {
  it.each([
    [undefined, 1],
    ['3', 3],
    [['2', '5'], 2],
    ['0', 1],
    ['-4', 1],
    ['1.5', 1],
    ['many', 1],
    ['', 1],
  ])('reads %j as page %i', (param, page) => {
    expect(pageOf(param)).toBe(page);
  });
});

describe('paged', () => {
  const items = Array.from({ length: 62 }, (_, i) => i);

  it('shows the newest rows of the first page and counts what is left', () => {
    const { rows, remaining } = paged(items, 1, 30);
    expect(rows).toHaveLength(30);
    expect(rows[0]).toBe(0);
    expect(remaining).toBe(32);
  });

  it('adds a page of rows each time, and none is left at the end', () => {
    expect(paged(items, 2, 30).remaining).toBe(2);
    expect(paged(items, 3, 30)).toEqual({ rows: items, remaining: 0 });
    expect(paged(items, 99, 30).remaining).toBe(0);
  });
});
