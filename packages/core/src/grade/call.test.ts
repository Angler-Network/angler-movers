import { describe, expect, it } from 'vitest';
import { callSection } from '../note/call-section.ts';
import { checkGrounding } from '../note/grounding.ts';
import { expectCalls } from './call.ts';
import { config, MOVE, moveEvidence, POOL, walkingSource } from './testing.ts';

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
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(Number(item.id.slice(1))).toBeGreaterThan(evidence.length);
      expect(item.source.url).toContain(POOL);
    }
    const section = callSection(calls?.expectation);
    expect(section?.sentences).toHaveLength(3);
    // The section holds no figure that is not a placeholder of an item the note stores.
    expect(
      checkGrounding({ headline: section?.title ?? '', sentences: section?.sentences ?? [] }, [
        ...evidence,
        ...items,
      ]),
    ).toEqual({ ok: true });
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
