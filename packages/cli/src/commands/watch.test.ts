import {
  type Config,
  DemoFixtureError,
  type Grader,
  HttpError,
  loadConfig,
  type Move,
  MoveSkippedError,
  NOTE_FORMATS,
  type Note,
  type Pipeline,
} from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { gradingPass } from './grade.ts';
import { watch } from './watch.ts';

const config: Config = loadConfig({ WATCH_INTERVAL_SEC: '1' });

function move(symbol: string): Move {
  return {
    token: { symbol, name: symbol, mint: symbol.padEnd(32, 'x') },
    trigger: 'followed',
    changePct: 20,
    window: '24h',
    detectedAt: '2026-12-08T10:00:00.000Z',
  };
}

function noteOf(m: Move): Note {
  const source = {
    provider: 'coingecko' as const,
    url: 'https://www.coingecko.com/en/coins/x',
    endpoint: '/coins/markets',
    fetchedAt: m.detectedAt,
  };
  return {
    id: `note-${m.token.symbol}`,
    move: m,
    draft: { headline: '{e1}', sentences: [{ text: '{e1}', evidence: ['e1'] }] },
    evidence: [{ id: 'e1', kind: 'price_change', label: 'c', value: 20, unit: 'pct', source }],
    format: NOTE_FORMATS.move,
    createdAt: m.detectedAt,
    demo: true,
  };
}

/** A pipeline whose passes are scripted: each entry is one `detect` call. */
function scripted(passes: (Move[] | Error)[], explain: (m: Move) => Promise<Note | null>) {
  const committed: string[] = [];
  const pipeline: Pipeline = {
    store: {
      save: async () => undefined,
      list: async () => [],
      listAllFormats: async () => [],
      olderCount: async () => 0,
      get: async () => undefined,
      exists: async () => false,
    },
    fresh: async () => {
      throw new Error('not used');
    },
    explain: async () => {
      throw new Error('not used');
    },
    evidence: async () => {
      throw new Error('not used');
    },
    explainMove: explain,
    async detect() {
      const next = passes.shift() ?? [];
      if (next instanceof Error) throw next;
      return {
        moves: next,
        scannedTokens: next.length,
        commit: async (m) => void committed.push(m.token.symbol),
      };
    },
  };
  return { pipeline, committed };
}

function logs() {
  const out: string[] = [];
  const warn: string[] = [];
  return { out, warn, log: { out: (t: string) => out.push(t), warn: (t: string) => warn.push(t) } };
}

describe('watch', () => {
  it('goes on after a failed pass and a failed move, commits only what has a note, and stops on abort', async () => {
    const [good, bad] = [move('GOOD'), move('BAD')];
    const { pipeline, committed } = scripted([new Error('boom'), [bad, good]], async (m) => {
      if (m === bad) throw new Error('llm down');
      return noteOf(m);
    });
    const { warn, out, log } = logs();
    const stop = new AbortController();
    const logged = {
      ...log,
      out: (t: string) => {
        log.out(t);
        stop.abort();
      },
    };

    await watch(config, pipeline, logged, { once: false, signal: stop.signal });

    expect(warn).toEqual(['watch: pass failed: boom', 'watch: BAD not explained: llm down']);
    expect(out).toHaveLength(1);
    expect(committed).toEqual(['GOOD']);
  });

  it('in once mode throws when a move failed, so the exit code is not 0', async () => {
    const bad = move('BAD');
    const { pipeline, committed } = scripted([[bad]], async () => null);
    await expect(
      watch(config, pipeline, logs().log, { once: true, signal: new AbortController().signal }),
    ).rejects.toThrow('1 move(s) could not be explained.');
    expect(committed).toEqual([]);
  });

  it('names a cause that is the same for every move once, in words and without a class name', async () => {
    const outage = new HttpError(503, 'the model', 'llm', 'OAuth access token has expired');
    const movers = [move('AAA'), move('BBB'), move('CCC')];
    const { pipeline } = scripted([movers], async (m) => {
      if (m === movers[2]) throw new Error('grounding failed');
      throw outage;
    });
    const { warn, log } = logs();
    await expect(
      watch(config, pipeline, log, { once: true, signal: new AbortController().signal }),
    ).rejects.toThrow('3 move(s) could not be explained.');
    expect(warn).toEqual([
      'watch: 2 moves not explained: The language model is not answering (HTTP 503): OAuth access token has expired.',
      'watch: CCC not explained: grounding failed',
    ]);
  });

  it('in once mode does not fail for demo movers with no recorded draft, and names them in one line', async () => {
    const movers = [move('SKIP'), move('NONE')];
    const { pipeline, committed } = scripted([movers], async () => {
      throw new DemoFixtureError('none');
    });
    const { warn, log } = logs();
    await watch(config, pipeline, log, { once: true, signal: new AbortController().signal });
    expect(committed).toEqual(['SKIP', 'NONE']);
    expect(warn).toEqual([
      'watch: skipped 2 movers with nothing recorded in demo mode: SKIP, NONE',
    ]);
  });

  it('reports a move that its evidence does not show and commits it, so it is not tried again', async () => {
    const m = move('IDLE');
    const { pipeline, committed } = scripted([[m]], async () => {
      throw new MoveSkippedError('the top pool moved 0% over 24h, under the threshold of 10%');
    });
    const { warn, out, log } = logs();
    await watch(config, pipeline, log, { once: true, signal: new AbortController().signal });
    expect(committed).toEqual(['IDLE']);
    expect(out).toEqual([]);
    expect(warn).toEqual([
      'watch: skipped IDLE: the top pool moved 0% over 24h, under the threshold of 10%',
    ]);
  });

  it('a failed grading is reported and never throws', async () => {
    const grader: Grader = {
      run: async () => {
        throw new Error('boom');
      },
      list: async () => [],
    };
    const { warn, log } = logs();
    await gradingPass(grader, log, new AbortController().signal);
    expect(warn).toEqual(['grade: pass failed: Error']);
  });
});
