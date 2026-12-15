import { describe, expect, it } from 'vitest';
import { checkGrounding } from '../note/checks/grounding.ts';
import { callSection } from '../note/render/call-section.ts';
import { formatValue } from '../note/render/format.ts';
import { config, MOVE, moveEvidence, POOL, walkingSource } from '../testing/grade.ts';
import { expectCalls } from './call.ts';

describe('expectCalls', () => {
  it('states size and risk from the committed models, leaves the direction unclear, and stores the signs it names', async () => {
    const evidence = moveEvidence();
    const calls = await expectCalls(evidence, MOVE, config, walkingSource(), () => undefined);

    expect(calls?.expectation).toMatchObject({
      rule: 'three_calls',
      pool: POOL,
      moveDirection: 'up',
      edges: { flatPct: 2.87, largePct: 10, crashPct: 28.79 },
      size: { predicted: expect.stringMatching(/^(flat|small|large)$/) },
      risk: { predicted: expect.stringMatching(/^(no_crash|crash)$/) },
      // No threshold made the direction beat its baselines on the held-out moves: it is never stated.
      direction: { call: 'unclear', drivers: [] },
    });

    // Every driver cites a stored item of the pool's candles, numbered after the evidence of the note.
    const items = calls?.evidence ?? [];
    const candles = items.filter((item) => item.source.provider === 'coingecko');
    expect(candles.length).toBeGreaterThan(0);
    for (const item of items) expect(Number(item.id.slice(1))).toBeGreaterThan(evidence.length);
    for (const item of candles) expect(item.source.url).toContain(POOL);

    const section = callSection(calls?.expectation, calls?.record);
    expect(section?.sentences).toHaveLength(5);
    // The section holds no figure that is not a placeholder of an item the note stores.
    expect(
      checkGrounding({ headline: section?.title ?? '', sentences: section?.sentences ?? [] }, [
        ...evidence,
        ...items,
      ]),
    ).toEqual({ ok: true });
  });

  it('closes the calls with the held-out rate of each call beside its better baseline, as stored items', async () => {
    const calls = await expectCalls(moveEvidence(), MOVE, config, walkingSource(), () => undefined);
    const shown = (label: string) => {
      const found = calls?.evidence.find((item) => item.label === label);
      return found && formatValue(found);
    };
    // The same two decimals the track record tiles show for the same results file: 570 of 989 is 57.63%.
    expect(shown('Hit rate of the size call in the held-out backtest')).toBe('57.63%');
    expect(shown('Best blind guess for the size call in the held-out backtest')).toBe('46.31%');
    expect(shown('Hit rate of the risk call in the held-out backtest')).toBe('88.57%');
    expect(shown('Best blind guess for the risk call in the held-out backtest')).toBe('85.04%');
    const { size, risk } = config.grade.results.asOf;
    const tile = (share: number) => `${(share * 100).toFixed(2)}%`;
    expect(shown('Hit rate of the size call in the held-out backtest')).toBe(
      tile(size.rate?.rate ?? Number.NaN),
    );
    expect(shown('Hit rate of the risk call in the held-out backtest')).toBe(
      tile(risk.rate?.rate ?? Number.NaN),
    );
    // The direction was never stated on the held-out moves: the note says so, and has no rate for it.
    expect(shown('Moves with a stated direction in the held-out backtest')).toBe('0');
    expect(shown('Hit rate of the direction call in the held-out backtest')).toBeUndefined();
    const record = calls?.evidence.filter((item) => item.kind === 'track_record') ?? [];
    expect(new Set(record.map((item) => item.source.provider))).toEqual(new Set(['backtest']));
    expect(record[0]?.source.url).toBe(config.grade.resultsUrl);
  });

  it('names a sign once however many features read the same figure, and no more than the limit', async () => {
    const calls = await expectCalls(moveEvidence(), MOVE, config, walkingSource(), () => undefined);
    for (const call of [calls?.expectation.size, calls?.expectation.risk]) {
      const labels = call?.drivers.map(({ evidence }) => evidence[0]) ?? [];
      expect(new Set(labels).size).toBe(labels.length);
      expect(labels.length).toBeLessThanOrEqual(config.grade.callDrivers);
    }
  });

  it('states no call when the candles cannot be read, and says why without the error text', async () => {
    const warnings: string[] = [];
    const broken = {
      ...walkingSource(),
      ohlcv: async () => {
        throw new Error('secret-looking detail');
      },
    };
    expect(
      await expectCalls(moveEvidence(), MOVE, config, broken, (m) => warnings.push(m)),
    ).toBeUndefined();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).not.toContain('secret-looking detail');
  });

  it('states no call without the price change of a pool', async () => {
    expect(await expectCalls([], MOVE, config, walkingSource(), () => undefined)).toBeUndefined();
  });
});
