import type { AgentRun, Evidence, Grade, Note, RunStep, StepKey } from '@angler-movers/core';
import { MS_PER_SEC } from '../lib/format/time.ts';

/** A span of time a step took: a step read back from a note has only the instant it records. */
export type Span = { startedAt: string; endedAt?: string | undefined };

/** One input of an API call, read from its route or its query. */
export type CallInput = { name: string; value: string; kind: 'address' | 'time' | 'text' };

/** One read the agent made: the evidence items that share a route and a read time. */
export interface ToolCall {
  provider: Evidence['source']['provider'];
  endpoint: string;
  /** The route without its query. */
  path: string;
  inputs: CallInput[];
  fetchedAt: string;
  figures: Evidence[];
}

/** The five steps of one run of the move agent, read back from its stored note, its run and its grade. */
export interface RecordedRun {
  noteId: string;
  /** `log`: the step times are the ones the watcher wrote while it ran; `note`: the ones the note records. */
  times: 'log' | 'note';
  trigger: Span & { move: Note['move']; thresholdPct: number };
  calls: Span & { list: ToolCall[] };
  evidence: {
    at: string;
    count: number;
    providers: { provider: Evidence['source']['provider']; count: number }[];
  };
  note: Span & { writtenAt: string };
  grade: { dueAt: string; grade?: Grade | undefined };
}

/** The route segments followed by the value they name. */
const PATH_INPUTS: Record<string, string> = {
  networks: 'network',
  tokens: 'mint',
  pools: 'pool',
  ohlcv: 'timeframe',
};
const ADDRESS_INPUTS: ReadonlySet<string> = new Set(['mint', 'pool']);
const UNIX_SECONDS = /^\d{9,11}$/;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function queryInput(name: string, value: string): CallInput {
  if (UNIX_SECONDS.test(value) && (name === 'from' || name === 'to')) {
    return { name, value: new Date(Number(value) * MS_PER_SEC).toISOString(), kind: 'time' };
  }
  if (ISO_INSTANT.test(value) && !Number.isNaN(Date.parse(value))) {
    return { name, value, kind: 'time' };
  }
  return { name, value, kind: 'text' };
}

/**
 * The route and inputs of a stored endpoint. An endpoint is a route of an HTTP API
 * (`/onchain/networks/solana/pools/<pool>/ohlcv/hour?limit=25`) or the method of an RPC
 * (`solana:getAccountInfo`), which states no input.
 */
export function endpointInputs(endpoint: string): { path: string; inputs: CallInput[] } {
  const at = endpoint.indexOf('?');
  const path = at < 0 ? endpoint : endpoint.slice(0, at);
  const query = at < 0 ? '' : endpoint.slice(at + 1);
  const segments = path.startsWith('/') ? path.split('/').filter(Boolean) : [];
  const inputs: CallInput[] = [];
  segments.forEach((segment, index) => {
    const name = PATH_INPUTS[segment];
    const value = segments[index + 1];
    if (name && value && !(value in PATH_INPUTS)) {
      inputs.push({ name, value, kind: ADDRESS_INPUTS.has(name) ? 'address' : 'text' });
    }
  });
  for (const [name, value] of new URLSearchParams(query)) inputs.push(queryInput(name, value));
  return { path, inputs };
}

/** The evidence grouped by read: one call per endpoint and read time, in the order they were read. */
export function toolCalls(evidence: readonly Evidence[]): ToolCall[] {
  const calls = new Map<string, ToolCall>();
  for (const item of evidence) {
    const { provider, endpoint, fetchedAt } = item.source;
    const key = `${endpoint} ${fetchedAt}`;
    const call = calls.get(key);
    if (call) call.figures.push(item);
    else
      calls.set(key, {
        provider,
        endpoint,
        fetchedAt,
        ...endpointInputs(endpoint),
        figures: [item],
      });
  }
  // A stable sort: reads at the same instant keep the order of their first figure.
  return [...calls.values()].sort((a, b) => Date.parse(a.fetchedAt) - Date.parse(b.fetchedAt));
}

function providerCounts(evidence: readonly Evidence[]): RecordedRun['evidence']['providers'] {
  const counts = new Map<Evidence['source']['provider'], number>();
  for (const item of evidence) {
    counts.set(item.source.provider, (counts.get(item.source.provider) ?? 0) + 1);
  }
  return [...counts].map(([provider, count]) => ({ provider, count }));
}

const spanOf = (step: RunStep | undefined): Span | undefined =>
  step && { startedAt: step.startedAt, endedAt: step.endedAt };

/**
 * The run of one note, step by step. The times come from the run the watcher logged for the note
 * when there is one; otherwise from the note itself: the move's detection, the read time of each
 * figure, the time the note was written, and the grade due `gradeDelaySec` after it.
 */
export function recordedRun(
  note: Note,
  {
    grade,
    run,
    thresholdPct,
    gradeDelaySec,
  }: {
    grade?: Grade | undefined;
    run?: AgentRun | undefined;
    thresholdPct: number;
    gradeDelaySec: number;
  },
): RecordedRun {
  const logged = run?.outcome?.noteId === note.id ? run : undefined;
  const step = (key: StepKey) => logged?.steps.find((s) => s.key === key);
  const reads = note.evidence.map((item) => item.source.fetchedAt).sort();
  const firstRead = reads[0] ?? note.createdAt;
  const lastRead = reads.at(-1) ?? note.createdAt;
  const collected = step('evidence');
  const written = step('note');
  const dueAt =
    step('grade')?.startedAt ??
    new Date(Date.parse(note.createdAt) + gradeDelaySec * MS_PER_SEC).toISOString();

  return {
    noteId: note.id,
    times: logged ? 'log' : 'note',
    trigger: {
      ...(spanOf(step('found')) ?? { startedAt: note.move.detectedAt }),
      move: note.move,
      thresholdPct,
    },
    calls: {
      ...(collected
        ? { startedAt: step('news')?.startedAt ?? collected.startedAt, endedAt: collected.endedAt }
        : { startedAt: firstRead, endedAt: lastRead }),
      list: toolCalls(note.evidence),
    },
    evidence: {
      at: collected?.endedAt ?? lastRead,
      count: note.evidence.length,
      providers: providerCounts(note.evidence),
    },
    note: {
      ...(spanOf(written) ?? { startedAt: note.createdAt }),
      writtenAt: note.createdAt,
    },
    grade: { dueAt, ...(grade?.noteId === note.id && { grade }) },
  };
}

/**
 * The market cap a note stored, read from CoinGecko at the note. A fully diluted valuation does not
 * count: a token with no market cap is not ranked by it.
 */
export function storedMarketCap(note: Note): number | null {
  const item = note.evidence.find(
    (evidence) => evidence.kind === 'market_cap' && evidence.label === 'Market cap',
  );
  return typeof item?.value === 'number' ? item.value : null;
}

/**
 * The note whose run is shown: the one an id names; else, among the notes with a measured hour,
 * the one with the largest stored market cap, so the run is of the best-known token; else the
 * newest note with a measured hour; else the newest note.
 */
export function pickNote(
  notes: readonly Note[],
  grades: readonly Grade[],
  id?: string,
): Note | undefined {
  if (id !== undefined) return notes.find((note) => note.id === id);
  const graded = new Set(
    grades.filter((grade) => grade.outcome.status === 'graded').map((grade) => grade.noteId),
  );
  const complete = notes.filter((note) => graded.has(note.id));
  let largest: Note | undefined;
  let largestCap = -1;
  for (const note of complete) {
    const cap = storedMarketCap(note);
    if (cap !== null && cap > largestCap) {
      largest = note;
      largestCap = cap;
    }
  }
  return largest ?? complete[0] ?? notes[0];
}

/**
 * Who started a run. The watcher writes a note only for a change at or over the threshold; a
 * followed token under it was asked for on demand (the ask field or `movers explain`), which writes
 * a note for any change. A list trigger always comes from the watcher.
 */
export function runOrigin(move: Note['move'], thresholdPct: number): 'watcher' | 'asked' {
  return move.trigger === 'followed' && Math.abs(move.changePct) < thresholdPct
    ? 'asked'
    : 'watcher';
}

/**
 * The threshold row of the first step. The watcher writes a note only at or over the threshold of
 * the time, so a note it found under today's setting was written with a lower one; an asked note has
 * no threshold.
 */
export function thresholdText(move: Note['move'], thresholdPct: number): string {
  if (runOrigin(move, thresholdPct) === 'asked') {
    return `none: an asked note is written for any change; the watcher needs ${thresholdPct}% or more`;
  }
  return Math.abs(move.changePct) >= thresholdPct
    ? `${thresholdPct}% or more in a window (current detector setting)`
    : `the current setting is ${thresholdPct}% or more; this move is under it, so the note was written with a lower setting`;
}
