import type { AgentRun, Evidence, Grade, Note } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import {
  endpointInputs,
  pickNote,
  recordedRun,
  runOrigin,
  thresholdText,
  toolCalls,
} from './recorded-run.ts';

const MINT = '7K52aYQW9rWGjwZmQ7o2d1P6E7bji6hSMsqaLy5EcxLh';
const POOL = '6qUUCwD9fyRafora8XVmdApQBxCkbUiZTMkcYD47rWsS';
const DETECTED = '2026-12-08T11:00:00.000Z';
const READ = '2026-12-08T11:00:20.000Z';
const LATER_READ = '2026-12-08T11:00:40.000Z';
const WRITTEN = '2026-12-08T11:01:30.000Z';
const HOUR_SEC = 3_600;

const item = (
  id: string,
  endpoint: string,
  fetchedAt = READ,
  provider: Evidence['source']['provider'] = 'coingecko',
): Evidence => ({
  id,
  kind: 'price',
  label: `Figure ${id}`,
  value: 1,
  unit: 'usd',
  source: { provider, url: 'https://www.coingecko.com/', endpoint, fetchedAt },
});

const TOKEN_ROUTE = `/onchain/networks/solana/tokens/${MINT}`;
const TRADES_ROUTE = `/onchain/networks/solana/pools/${POOL}/trades/range?from=1796641612&to=1796728012&per_page=300`;

const note = (id = MINT): Note => ({
  id,
  move: {
    token: { symbol: 'PQC', name: 'pqc.market', mint: MINT },
    trigger: 'trending_pool',
    changePct: -52.45,
    window: '24h',
    detectedAt: DETECTED,
  },
  draft: { headline: 'PQC {e1}', sentences: [{ text: 'Price {e1}.', evidence: ['e1'] }] },
  evidence: [
    item('e1', TOKEN_ROUTE),
    item('e2', TRADES_ROUTE, LATER_READ),
    item('e3', TOKEN_ROUTE),
    item('e4', 'solana:getAccountInfo', READ, 'solana'),
  ],
  format: 10,
  createdAt: WRITTEN,
  demo: true,
});

const grade = (status: 'graded' | 'ungraded', noteId = MINT): Grade => ({
  noteId,
  token: { symbol: 'PQC', name: 'pqc.market', mint: MINT },
  pool: POOL,
  notedAt: WRITTEN,
  gradedHour: '2026-12-08T12:01:30.000Z',
  gradedAt: '2026-12-08T12:05:00.000Z',
  candleSec: 60,
  source: {
    provider: 'coingecko',
    url: 'https://www.geckoterminal.com/solana/pools/x',
    endpoint: `/onchain/networks/solana/pools/${POOL}/ohlcv/minute`,
    fetchedAt: '2026-12-08T12:05:00.000Z',
  },
  outcome:
    status === 'graded'
      ? {
          status,
          start: { candleTime: WRITTEN, usd: 1 },
          end: { candleTime: '2026-12-08T12:01:00.000Z', usd: 0.9 },
          returnPct: -10,
          maxDropPct: -12,
          calls: { size: { realized: 'small', hit: true } },
        }
      : { status, reason: 'end_missing' },
  format: 10,
  expected: {
    rule: 'three_calls',
    model: 'model-1',
    moveDirection: 'down',
    edges: { flatPct: 1, largePct: 20, crashPct: 15 },
    size: 'small',
  },
});

describe('the inputs of a stored endpoint', () => {
  it('reads the route values and the query, with unix times as instants', () => {
    expect(endpointInputs(TRADES_ROUTE)).toEqual({
      path: `/onchain/networks/solana/pools/${POOL}/trades/range`,
      inputs: [
        { name: 'network', value: 'solana', kind: 'text' },
        { name: 'pool', value: POOL, kind: 'address' },
        { name: 'from', value: '2026-12-07T11:06:52.000Z', kind: 'time' },
        { name: 'to', value: '2026-12-08T11:06:52.000Z', kind: 'time' },
        { name: 'per_page', value: '300', kind: 'text' },
      ],
    });
  });

  it('names the timeframe of candles and decodes the query', () => {
    expect(
      endpointInputs(
        `/onchain/networks/solana/pools/${POOL}/ohlcv/hour?price_change_percentage=1h%2C24h`,
      ).inputs,
    ).toContainEqual({ name: 'timeframe', value: 'hour', kind: 'text' });
    expect(endpointInputs('/coins/markets?price_change_percentage=1h%2C24h').inputs).toEqual([
      { name: 'price_change_percentage', value: '1h,24h', kind: 'text' },
    ]);
  });

  it('states no input for an RPC method', () => {
    expect(endpointInputs('solana:getAccountInfo')).toEqual({
      path: 'solana:getAccountInfo',
      inputs: [],
    });
  });
});

describe('the tool calls of a note', () => {
  it('groups the figures of one read and orders the reads by time', () => {
    const calls = toolCalls(note().evidence);
    expect(calls.map((call) => [call.endpoint, call.figures.map((f) => f.id)])).toEqual([
      [TOKEN_ROUTE, ['e1', 'e3']],
      ['solana:getAccountInfo', ['e4']],
      [TRADES_ROUTE, ['e2']],
    ]);
  });
});

describe('the recorded run of a note', () => {
  const settings = { thresholdPct: 20, gradeDelaySec: HOUR_SEC };

  it('takes its times from the note when the watcher logged no run, and says the grade is due', () => {
    const run = recordedRun(note(), settings);
    expect(run.times).toBe('note');
    expect(run.trigger).toMatchObject({ startedAt: DETECTED, thresholdPct: 20 });
    expect(run.calls).toMatchObject({ startedAt: READ, endedAt: LATER_READ });
    expect(run.calls.list).toHaveLength(3);
    expect(run.evidence).toEqual({
      at: LATER_READ,
      count: 4,
      providers: [
        { provider: 'coingecko', count: 3 },
        { provider: 'solana', count: 1 },
      ],
    });
    expect(run.note).toEqual({ startedAt: WRITTEN, writtenAt: WRITTEN });
    expect(run.grade).toEqual({ dueAt: '2026-12-08T12:01:30.000Z' });
  });

  it('takes the step times of the run the watcher logged for the note', () => {
    const logged: AgentRun = {
      id: 'run-1',
      move: note().move,
      startedAt: '2026-12-08T11:00:05.000Z',
      steps: [
        { key: 'found', startedAt: DETECTED, endedAt: '2026-12-08T11:00:05.000Z' },
        { key: 'news', startedAt: '2026-12-08T11:00:05.000Z', endedAt: '2026-12-08T11:00:50.000Z' },
        {
          key: 'evidence',
          startedAt: '2026-12-08T11:00:05.000Z',
          endedAt: '2026-12-08T11:00:50.000Z',
        },
        { key: 'note', startedAt: '2026-12-08T11:00:51.000Z', endedAt: '2026-12-08T11:01:29.000Z' },
        { key: 'grade', startedAt: '2026-12-08T12:01:29.000Z' },
      ],
      outcome: { kind: 'note', text: 'note written', noteId: MINT },
    };
    const run = recordedRun(note(), { ...settings, run: logged, grade: grade('graded') });
    expect(run.times).toBe('log');
    expect(run.trigger).toMatchObject({ startedAt: DETECTED, endedAt: '2026-12-08T11:00:05.000Z' });
    expect(run.calls).toMatchObject({
      startedAt: '2026-12-08T11:00:05.000Z',
      endedAt: '2026-12-08T11:00:50.000Z',
    });
    expect(run.evidence.at).toBe('2026-12-08T11:00:50.000Z');
    expect(run.note).toEqual({
      startedAt: '2026-12-08T11:00:51.000Z',
      endedAt: '2026-12-08T11:01:29.000Z',
      writtenAt: WRITTEN,
    });
    expect(run.grade.dueAt).toBe('2026-12-08T12:01:29.000Z');
    expect(run.grade.grade?.outcome.status).toBe('graded');
  });

  it('ignores a logged run and a grade of another note', () => {
    const other: AgentRun = {
      id: 'run-2',
      move: note().move,
      startedAt: DETECTED,
      steps: [{ key: 'found', startedAt: '2026-12-01T00:00:00.000Z' }],
      outcome: { kind: 'note', text: 'note written', noteId: 'other' },
    };
    const run = recordedRun(note(), { ...settings, run: other, grade: grade('graded', 'other') });
    expect(run.times).toBe('note');
    expect(run.trigger.startedAt).toBe(DETECTED);
    expect(run.grade.grade).toBeUndefined();
  });
});

describe('the note whose run is shown', () => {
  const newest = note('newest');
  const graded = note('graded');
  const notes = [newest, graded];

  it('is the newest note with a measured hour', () => {
    expect(pickNote(notes, [grade('ungraded', 'newest'), grade('graded', 'graded')])).toBe(graded);
  });

  it('is the newest note when none has a measured hour yet', () => {
    expect(pickNote(notes, [grade('ungraded', 'graded')])).toBe(newest);
  });

  it('is the note an id names, or none', () => {
    expect(pickNote(notes, [], 'newest')).toBe(newest);
    expect(pickNote(notes, [], 'missing')).toBeUndefined();
  });
});

describe('who started a run', () => {
  const move = (trigger: Note['move']['trigger'], changePct: number): Note['move'] => ({
    ...note().move,
    trigger,
    changePct,
  });

  it('is an ask when a followed token moved less than the watcher needs', () => {
    expect(runOrigin(move('followed', 5.11), 15)).toBe('asked');
    expect(runOrigin(move('followed', -14.99), 15)).toBe('asked');
  });

  it('is the watcher when a followed token reached the threshold, up or down', () => {
    expect(runOrigin(move('followed', 15), 15)).toBe('watcher');
    expect(runOrigin(move('followed', -40), 15)).toBe('watcher');
  });

  it('is the watcher for a list trigger, whatever the change', () => {
    expect(runOrigin(move('trending_pool', 2), 15)).toBe('watcher');
    expect(runOrigin(move('gainers_losers', 2), 15)).toBe('watcher');
  });
});

describe('the threshold a run states', () => {
  const move = (trigger: Note['move']['trigger'], changePct: number): Note['move'] => ({
    ...note().move,
    trigger,
    changePct,
  });

  it('is the current setting when the watcher found a move at or over it', () => {
    expect(thresholdText(move('trending_pool', -52.45), 15)).toBe(
      '15% or more in a window (current detector setting)',
    );
  });

  it('says a watcher note under the current setting was written with a lower one', () => {
    expect(thresholdText(move('gainers_losers', 5.01), 15)).toBe(
      'the current setting is 15% or more; this move is under it, so the note was written with a lower setting',
    );
  });

  it('is none for an asked note', () => {
    expect(thresholdText(move('followed', 5.11), 15)).toBe(
      'none: an asked note is written for any change; the watcher needs 15% or more',
    );
  });
});

describe('the best-known token among the complete runs', () => {
  const capped = (id: string, label: string, value: number): Note => ({
    ...note(id),
    evidence: [
      ...note(id).evidence,
      { ...item('e9', TOKEN_ROUTE), kind: 'market_cap', label, value },
    ],
  });
  const small = capped('small', 'Market cap', 1_390_000);
  const large = capped('large', 'Market cap', 1_820_000_000);
  const fdvOnly = capped('fdv', 'Fully diluted valuation', 9_000_000_000);
  const graded = (...ids: string[]) => ids.map((id) => grade('graded', id));

  it('is the graded note with the largest stored market cap, not the newest', () => {
    expect(pickNote([small, large], graded('small', 'large'))).toBe(large);
  });

  it('skips a larger market cap whose hour is not measured yet', () => {
    expect(pickNote([large, small], [grade('ungraded', 'large'), ...graded('small')])).toBe(small);
  });

  it('does not rank by a fully diluted valuation', () => {
    expect(pickNote([fdvOnly, small], graded('fdv', 'small'))).toBe(small);
  });

  it('is the newest graded note when no graded note stores a market cap', () => {
    expect(pickNote([fdvOnly, note('plain')], graded('fdv', 'plain'))).toBe(fdvOnly);
  });
});
