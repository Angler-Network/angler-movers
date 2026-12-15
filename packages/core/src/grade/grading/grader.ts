import type { Config } from '../../config/config.ts';
import { type CoingeckoSource, coingeckoSource } from '../../sources/coingecko/index.ts';
import { createNoteStore, type NoteStore } from '../../store/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { readManifest } from '../../util/files/manifest.ts';
import { demoGradables } from '../report/demo.ts';
import type { Grade } from '../schema/grade-schema.ts';
import { type GradableNote, type GradeRun, gradeDue } from './run.ts';
import { createGradeStore, createMemoryGradeStore, type GradeStore } from './store.ts';

export interface Grader {
  /** Grades the notes that are due and stores the grades. */
  run(options?: { warn?: (message: string) => void; signal?: AbortSignal }): Promise<GradeRun>;
  /** The stored grades. Demo mode with none stored shows the grades the recorded fixtures give. */
  list(): Promise<Grade[]>;
}

export type GraderDeps = {
  notes: NoteStore;
  grades: GradeStore;
  coingecko: CoingeckoSource;
  now: () => Date;
};

function defaultDeps(config: Config): GraderDeps {
  return {
    notes: createNoteStore(config),
    grades: createGradeStore(config),
    coingecko: coingeckoSource(config),
    now: () => new Date(),
  };
}

/** One instance per process: the CoinGecko source keeps a response cache. */
export function createGrader(config: Config, deps: GraderDeps = defaultDeps(config)): Grader {
  const attempts = new Map<string, number>();

  async function notes(): Promise<GradableNote[]> {
    const stored = await deps.notes.list();
    return stored.length === 0 && config.demoMode
      ? demoGradables(config, deps.coingecko)
      : stored.map(({ id, move, expectation, format }) => ({ id, move, expectation, format }));
  }

  /** In demo mode the candles were read when the grades were recorded; live, they are read now. */
  async function manifestTimes(now: Date) {
    if (!config.demoMode) return { readAt: () => now, recorded: undefined };
    const { tokens } = await readManifest(fixturesRoot(config));
    const times = new Map(tokens.map((t) => [t.mint, t.gradesRecordedAt]));
    return {
      readAt: (mint: string) => new Date(times.get(mint) ?? now),
      recorded: (mint: string) => times.get(mint) !== undefined,
    };
  }

  async function grade(
    store: GradeStore,
    warn: (message: string) => void,
    signal?: AbortSignal,
  ): Promise<GradeRun> {
    const now = deps.now();
    return gradeDue(await notes(), {
      config,
      coingecko: deps.coingecko,
      store,
      now,
      attempts,
      signal,
      warn,
      ...(await manifestTimes(now)),
    });
  }

  return {
    run: ({ warn = console.warn, signal } = {}) => grade(deps.grades, warn, signal),
    async list() {
      const stored = await deps.grades.list();
      if (stored.length > 0 || !config.demoMode) return stored;
      const memory = createMemoryGradeStore();
      await grade(memory, () => undefined);
      return memory.list();
    },
  };
}
