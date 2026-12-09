import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BudgetExhaustedError, openBudget } from './budget.ts';

describe('the call budget', () => {
  it('counts across runs and refuses the call after the limit', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'budget-')), 'state.json');
    const first = openBudget(path, 3, new Date('2026-12-09T00:00:00Z'));
    first.spend();
    first.spend();
    const second = openBudget(path, 3, new Date('2026-12-10T00:00:00Z'));
    expect(second.calls()).toBe(2);
    expect(second.recordedAt.toISOString()).toBe('2026-12-09T00:00:00.000Z');
    second.spend();
    expect(() => second.spend()).toThrow(BudgetExhaustedError);
    expect(JSON.parse(readFileSync(path, 'utf8')).calls).toBe(3);
  });
});
