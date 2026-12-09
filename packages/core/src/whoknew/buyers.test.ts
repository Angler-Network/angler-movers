import { describe, expect, it } from 'vitest';
import type { Evidence } from '../model.ts';
import { buyersLine, leadNote, listedBuyers } from './buyers.ts';
import type { PoolSummary } from './model.ts';

const item = (id: string, label: string, value: string | number, unit: Evidence['unit']) =>
  ({ id, kind: 'trades', label, value, unit, source: {} }) as Evidence;

const MIN = item('e1', 'Smallest total bought for a wallet to be listed (all trades)', 100, 'usd');
const wallet = (id: string, address: string) => item(id, 'Wallet', address, 'address');
const buyer = (id: string) => ({ wallet: id, usd: 'e1', tx: 'e1' });
const pool = (empty: boolean, ...buyers: string[]) =>
  ({ empty, series: 'all', buyers: buyers.map(buyer) }) as unknown as PoolSummary;
const note = (summary: PoolSummary[] | undefined, ...evidence: Evidence[]) => ({
  summary,
  evidence: [MIN, ...evidence],
});

describe('the buyers of a Who knew note, for a list card', () => {
  const four = note(
    [pool(false, 'e2', 'e3'), pool(false, 'e4', 'e3', 'e5')],
    wallet('e2', 'AAA'),
    wallet('e3', 'BBB'),
    wallet('e4', 'CCC'),
    wallet('e5', 'BBB'),
  );

  it('counts a wallet once, also when two pools list it', () => {
    expect(listedBuyers(four)).toBe(3);
  });

  it.each([
    ['one buyer', note([pool(false, 'e2')], wallet('e2', 'AAA')), '1 buyer before publication'],
    ['several buyers', four, '3 buyers before publication'],
    ['trades and no buyer', note([pool(false)]), 'No buyer above $100.00'],
    ['no trade at all: the card says why', note([pool(true)]), undefined],
    ['a note stored before the summary', note(undefined), undefined],
  ])('words %s', (_, input, line) => {
    expect(buyersLine(input)).toBe(line);
  });

  it('leads with the newest note that lists a buyer, else with the newest', () => {
    const none = note([pool(false)]);
    const some = note([pool(false, 'e2')], wallet('e2', 'AAA'));
    expect(leadNote([none, some, four])).toBe(some);
    expect(leadNote([none, note([pool(true)])])).toBe(none);
    expect(leadNote([])).toBeUndefined();
  });
});
