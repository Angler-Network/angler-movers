import { signedPct } from '@angler-movers/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

class AmbiguousTokenError extends Error {
  constructor(
    message: string,
    public matches: unknown[],
  ) {
    super(message);
  }
}
class UnknownTokenError extends Error {}

const pipeline = { fresh: vi.fn(), explain: vi.fn() };
vi.mock('server-only', () => ({}));
vi.mock('../core.ts', () => ({
  AmbiguousTokenError,
  UnknownTokenError,
  createPipeline: () => pipeline,
  failureLine: () => undefined,
  signedPct,
}));
vi.mock('../notes/notes.ts', () => ({ getNote: vi.fn() }));

const { ask } = await import('./ask.ts');

const move = (mint: string) => ({
  token: { symbol: mint.toUpperCase(), name: mint, mint },
  trigger: 'gainers_losers',
  changePct: 12,
  window: '1h',
  detectedAt: '2026-12-12T12:00:00.000Z',
});
const config = (cooldownSec = 60, maxRunning = 2) =>
  ({
    demoMode: false,
    webAsk: { cooldownSec, maxRunning, pollSec: 2 },
    detector: { intervalSec: 300 },
  }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  // A run that never ends in the test: it stays "running".
  pipeline.explain.mockReturnValue(new Promise(() => undefined));
});

describe('asking why a token moved', () => {
  it('opens a fresh note at once and starts no run', async () => {
    pipeline.fresh.mockResolvedValue({ move: move('aaa'), note: { id: 'n1' } });
    expect(await ask(config(), 'AAA', 'v1')).toEqual({ kind: 'note', noteId: 'n1' });
    expect(pipeline.explain).not.toHaveBeenCalled();
  });

  it('starts one run per visitor in the cooldown, lets another visitor join a running run, and caps the runs', async () => {
    pipeline.fresh.mockImplementation(async (query: string) => ({
      move: move(query.toLowerCase()),
    }));
    const first = await ask(config(), 'BBB', 'v2');
    expect(first.kind).toBe('job');
    expect(pipeline.explain).toHaveBeenCalledTimes(1);

    expect(await ask(config(), 'CCC', 'v2')).toMatchObject({ kind: 'wait' });
    const joined = await ask(config(), 'BBB', 'v3');
    expect(joined.kind === 'job' && first.kind === 'job' && joined.job.id === first.job.id).toBe(
      true,
    );

    expect((await ask(config(), 'DDD', 'v4')).kind).toBe('job');
    expect(await ask(config(), 'EEE', 'v5')).toEqual({ kind: 'busy' });
    expect(pipeline.explain).toHaveBeenCalledTimes(2);
  });

  it('lists the tokens a symbol may name, and refuses a query that is not a symbol or a mint', async () => {
    pipeline.fresh.mockRejectedValue(
      new AmbiguousTokenError('several', [{ mint: 'm1' }, { mint: 'm2' }]),
    );
    expect(await ask(config(), 'XYZ', 'v6')).toMatchObject({
      kind: 'choose',
      matches: [{ mint: 'm1' }, { mint: 'm2' }],
    });
    expect((await ask(config(), 'two words', 'v6')).kind).toBe('unknown');
  });
});
