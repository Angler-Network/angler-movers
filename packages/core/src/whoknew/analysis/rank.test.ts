import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import type { PoolSummary, WhoKnewNote } from '../note-schema.ts';
import { eventScore, rankNotes, strongest } from './rank.ts';

const RULES = { ratio: 3, minUsd: 1_000, priceMovePct: 3, priceWeight: 0.5 };
const WINDOW = '2026-12-11T12:55:00.000Z to 2026-12-11T13:10:00.000Z';

const item = (id: string, value: string | number, unit: Evidence['unit']) =>
  ({ id, kind: 'trades', label: id, value, unit, source: {} }) as Evidence;

interface Flow {
  buy: number;
  sell: number;
  baseBuy?: number;
  baseSell?: number;
  change?: number;
  at?: string;
}

/** A note with the figures of one pool as the note stores them, ids pointing to evidence. */
function note({ buy, sell, baseBuy, baseSell, change, at = '2026-12-11T13:10:00.000Z' }: Flow) {
  const against =
    baseBuy === undefined ? undefined : (buy + sell) / ((baseBuy ?? 0) + (baseSell ?? 0));
  const evidence = [
    item('e1', buy, 'usd'),
    item('e2', sell, 'usd'),
    item('e3', 10, 'count'),
    item('e4', WINDOW, 'period'),
    item('e5', 'yes', 'text'),
    item('e6', buy - sell, 'usd'),
    item('e7', against ?? 0, 'times'),
    item('e8', baseBuy === undefined ? 'no' : 'yes', 'text'),
    item('e9', baseBuy ?? 0, 'usd'),
    item('e10', baseSell ?? 0, 'usd'),
    item('e11', change ?? 0, 'pct'),
  ];
  const pool = {
    pool: 'e12',
    series: 'all',
    empty: false,
    window: 'e4',
    covered: 'e5',
    buyUsd: 'e1',
    sellUsd: 'e2',
    wallets: 'e3',
    net: 'e6',
    ...(against !== undefined && { against: 'e7' }),
    baseline: { range: 'e4', covered: 'e8', buyUsd: 'e9', sellUsd: 'e10' },
    buyers: [],
    ...(change !== undefined && { after: { change: 'e11' } }),
  } as unknown as PoolSummary;
  return {
    summary: [pool],
    evidence,
    token: { symbol: 'JUP', mint: 'm' },
    news: { publishedAt: at },
    createdAt: at,
  };
}

describe('the score of a Who knew event', () => {
  it('reads selling as strongly as buying, and weighs the volume by how one-sided it was', () => {
    const buying = eventScore(
      note({ buy: 40_000, sell: 4_000, baseBuy: 5_000, baseSell: 4_000 }),
      RULES,
    );
    const selling = eventScore(
      note({ buy: 4_000, sell: 40_000, baseBuy: 4_000, baseSell: 5_000 }),
      RULES,
    );
    expect(buying.flow).toBeCloseTo(4, 5);
    expect(selling.flow).toBeCloseTo(4, 5);
    expect(buying).toMatchObject({ unusual: true, label: 'unusual-buying' });
    expect(selling).toMatchObject({ unusual: true, label: 'unusual-selling' });
    const balanced = eventScore(
      note({ buy: 22_000, sell: 22_000, baseBuy: 5_000, baseSell: 4_000 }),
      RULES,
    );
    expect(balanced.flow).toBe(0);
  });

  it('does not let a dead period before the news inflate the flow', () => {
    const dead = eventScore(note({ buy: 30_000, sell: 0, baseBuy: 0, baseSell: 0.0005 }), RULES);
    expect(dead.flow).toBe(30);
  });

  it('adds the price change after the news, up or down, and flags a price move', () => {
    const quiet = eventScore(
      note({ buy: 500, sell: 400, baseBuy: 500, baseSell: 400, change: 1 }),
      RULES,
    );
    const fell = eventScore(
      note({ buy: 500, sell: 400, baseBuy: 500, baseSell: 400, change: -6 }),
      RULES,
    );
    expect([quiet.score, quiet.priceMove]).toEqual([0.5, false]);
    expect([fell.score, fell.priceMove, fell.changePct]).toEqual([3, true, -6]);
  });

  it('scores nothing for a flow under the minimum or a note with no baseline', () => {
    expect(eventScore(note({ buy: 500, sell: 100, baseBuy: 10, baseSell: 10 }), RULES).flow).toBe(
      0,
    );
    expect(eventScore(note({ buy: 40_000, sell: 100 }), RULES)).toMatchObject({
      flow: 0,
      score: 0,
      unusual: false,
    });
  });

  it('ranks by score, newer first on a tie, and leads with the strongest unusual flow of the last hours', () => {
    const big = note({
      buy: 40_000,
      sell: 4_000,
      baseBuy: 5_000,
      baseSell: 4_000,
      at: '2026-12-08T10:00:00.000Z',
    });
    const small = note({
      buy: 500,
      sell: 400,
      baseBuy: 500,
      baseSell: 400,
      change: -6,
      at: '2026-12-11T10:00:00.000Z',
    });
    const dull = note({
      buy: 500,
      sell: 400,
      baseBuy: 500,
      baseSell: 400,
      at: '2026-12-11T12:00:00.000Z',
    });
    const ranked = rankNotes([dull, small, big] as unknown as WhoKnewNote[], RULES);
    expect(ranked.map((r) => r.note)).toEqual([big, small, dull]);
    const now = Date.parse('2026-12-11T14:00:00.000Z');
    // `small` scores through its price move alone: it is not unusual flow, so it never leads.
    expect(ranked.find((r) => r.note === small)).toMatchObject({ unusual: false, priceMove: true });
    expect(strongest(ranked, 72, now)).toBeUndefined();
    expect(strongest(ranked, 24 * 5, now)?.note).toBe(big);
    expect(
      strongest(rankNotes([dull] as unknown as WhoKnewNote[], RULES), 72, now),
    ).toBeUndefined();
  });
});
