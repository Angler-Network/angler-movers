import 'server-only';
import type {
  AgentRun,
  Config,
  Move,
  Pipeline,
  RunProgress,
  TokenMatch,
} from '@angler-movers/core';
import {
  AmbiguousTokenError,
  createPipeline,
  failureLine,
  figuresWords,
  signedPct,
  UnknownTokenError,
} from '../core.ts';
import { MS_PER_SEC } from '../lib/time.ts';
import { getNote } from '../notes/notes.ts';

/**
 * "Why did this token move?" for any token a visitor names: the note of the token when one is
 * younger than its window, else one run of the same pipeline the watcher uses, in this process.
 * A visitor starts at most one run in `webAsk.cooldownSec`, at most `webAsk.maxRunning` run at
 * once, and a second ask for a token whose run is going on joins that run.
 */

export type AskJob = {
  id: string;
  run: AgentRun;
  state: 'running' | 'done' | 'failed';
  noteId?: string;
  error?: string;
};

export type AskAnswer =
  | { kind: 'note'; noteId: string }
  | { kind: 'job'; job: AskJob }
  | { kind: 'choose'; query: string; matches: readonly TokenMatch[] }
  | { kind: 'unknown'; message: string }
  | { kind: 'wait'; seconds: number }
  | { kind: 'busy' };

const QUERY = /^[A-Za-z0-9.$_-]{1,64}$/;

/**
 * The runs of this process. The page that starts a run and the route that reports it are built as
 * separate bundles, each with its own copy of this module, so the state lives on `globalThis`, which
 * the whole process shares.
 */
type AskState = {
  pipeline?: Pipeline;
  jobs: Map<string, AskJob>;
  lastStart: Map<string, number>;
};
const STATE_KEY = Symbol.for('angler-movers.ask');
const shared = globalThis as Record<symbol, AskState | undefined>;
const state: AskState = shared[STATE_KEY] ?? { jobs: new Map(), lastStart: new Map() };
shared[STATE_KEY] = state;
const { jobs, lastStart } = state;

/** One pipeline for the process: its CoinGecko source keeps a cache. */
function pipelineOf(config: Config): Pipeline {
  if (!state.pipeline) state.pipeline = createPipeline(config);
  return state.pipeline;
}

const iso = () => new Date().toISOString();
const running = () => [...jobs.values()].filter((job) => job.state === 'running');

/** The words of a failure a visitor may read: a service in plain words, else the message of our own error. */
const reasonOf = (error: unknown) =>
  failureLine(error, { fix: false }) ??
  (error instanceof Error ? error.message.split('\n')[0] : undefined) ??
  'the note could not be written';

/** The steps of a run, kept in memory as the pipeline reports them. */
function progressOf(job: AskJob): RunProgress {
  const step = (key: AgentRun['steps'][number]['key']) => job.run.steps.find((s) => s.key === key);
  return {
    async collected(news, items) {
      const at = iso();
      Object.assign(step('news') ?? {}, { endedAt: at, result: news });
      Object.assign(step('evidence') ?? {}, { endedAt: at, result: figuresWords(items) });
    },
    async writing() {
      job.run.steps.push({ key: 'note', startedAt: iso() });
    },
    async stored(items) {
      Object.assign(step('evidence') ?? {}, { result: figuresWords(items) });
    },
  };
}

function start(config: Config, move: Move): AskJob {
  const at = iso();
  const job: AskJob = {
    id: crypto.randomUUID(),
    state: 'running',
    run: {
      id: move.token.mint,
      move,
      startedAt: at,
      steps: [
        {
          key: 'found',
          startedAt: at,
          endedAt: at,
          result: `${signedPct(move.changePct)} over ${move.window}`,
        },
        { key: 'news', startedAt: at },
        { key: 'evidence', startedAt: at },
      ],
    },
  };
  jobs.set(job.id, job);
  const finish = (state: AskJob['state'], fields: Partial<AskJob>) => {
    Object.assign(job, { state, ...fields });
    job.run.endedAt = iso();
    const open = job.run.steps.find((s) => !s.endedAt);
    if (open && state === 'failed')
      Object.assign(open, { endedAt: iso(), failed: true, result: fields.error });
    if (state === 'done') {
      const note = job.run.steps.find((s) => s.key === 'note');
      if (note)
        Object.assign(note, {
          endedAt: iso(),
          result: 'note written',
          href: `/notes/${fields.noteId}#main`,
        });
    }
  };
  pipelineOf(config)
    .explain(move.token.mint, move.window, { progress: progressOf(job) })
    .then((note) => finish('done', { noteId: note.id }))
    .catch((error: unknown) => finish('failed', { error: reasonOf(error) }));
  return job;
}

/** Old jobs leave memory once a visitor can no longer be waiting on them. */
function forget(config: Config, now: number) {
  const keepMs = Math.max(config.webAsk.cooldownSec, config.detector.intervalSec) * MS_PER_SEC;
  for (const [id, job] of jobs) {
    const ended = job.run.endedAt ? Date.parse(job.run.endedAt) : undefined;
    if (ended !== undefined && now - ended > keepMs) jobs.delete(id);
  }
  for (const [client, at] of lastStart) {
    if (now - at > config.webAsk.cooldownSec * MS_PER_SEC) lastStart.delete(client);
  }
}

export function askJob(id: string): AskJob | undefined {
  return jobs.get(id);
}

export async function ask(config: Config, rawQuery: string, client: string): Promise<AskAnswer> {
  const query = rawQuery.trim();
  if (!QUERY.test(query)) {
    return {
      kind: 'unknown',
      message: 'Type a token symbol (for example BONK) or paste a Solana mint.',
    };
  }
  const now = Date.now();
  forget(config, now);
  let fresh: Awaited<ReturnType<Pipeline['fresh']>>;
  try {
    fresh = await pipelineOf(config).fresh(query);
  } catch (error) {
    if (error instanceof AmbiguousTokenError && error.matches.length > 0) {
      return { kind: 'choose', query, matches: error.matches };
    }
    if (error instanceof UnknownTokenError) return { kind: 'unknown', message: error.message };
    return { kind: 'unknown', message: reasonOf(error) };
  }
  if (fresh.note) return { kind: 'note', noteId: fresh.note.id };
  // Demo mode opens the recorded note of the token and writes nothing: a stored note would hide the
  // other recorded notes, which the pages show while the store is empty.
  if (config.demoMode) {
    const recorded = await getNote(config, fresh.move.token.mint);
    return recorded
      ? { kind: 'note', noteId: recorded.id }
      : { kind: 'unknown', message: `Demo mode has no recorded note for ${query}.` };
  }
  const joined = running().find((job) => job.run.move.token.mint === fresh.move.token.mint);
  if (joined) return { kind: 'job', job: joined };
  const last = lastStart.get(client);
  const waitMs = last === undefined ? 0 : last + config.webAsk.cooldownSec * MS_PER_SEC - now;
  if (waitMs > 0) return { kind: 'wait', seconds: Math.ceil(waitMs / MS_PER_SEC) };
  if (running().length >= config.webAsk.maxRunning) return { kind: 'busy' };
  lastStart.set(client, now);
  return { kind: 'job', job: start(config, fresh.move) };
}
