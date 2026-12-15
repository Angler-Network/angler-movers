import { describe, expect, it } from 'vitest';
import { ageOf } from './age.ts';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');
const before = (ms: number) => new Date(NOW - ms).toISOString();

describe('how long ago', () => {
  it.each([
    ['under a minute', 30_000, 'just now'],
    ['minutes', 4 * 60_000, '4m ago'],
    ['hours', 17 * 3_600_000, '17h ago'],
    ['days', 21 * 86_400_000, '21d ago'],
  ])('is one short form for %s', (_name, ms, shown) => {
    expect(ageOf(before(ms), NOW)).toBe(shown);
  });
});
