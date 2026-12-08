import type { Config } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { createNoteStore, type NoteStore } from '../store/index.ts';
import { demoGradables } from './demo.ts';
import type { Grade } from './grade-schema.ts';
import { type GradableNote, type GradeRun, gradeDue } from './run.ts';
import { createGradeStore, createMemoryGradeStore, type GradeStore } from './store.ts';

export interface Grader {
  /** Grades the notes that are due and stores the grades. */
  run(warn?: (message: string) => void): Promise<GradeRun>;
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

/** One instance per process: the Coingecko source keeps a response cache. */
export function createGrader(config: Config, deps: GraderDeps = defaultDeps(config)): Grader {
  async function notes(): Promise<GradableNote[]> {
    const stored = await deps.notes.list();
    return stored.length === 0 && config.demoMode
      ? demoGradables(config)
      : stored.map(({ id, move, expectation }) => ({ id, move, expectation }));
  }

  /** In demo mode the candles were read when the grades were recorded; live, they are read now. */
  async function readTimes(now: Date): Promise<(mint: string) => Date> {
    if (!config.demoMode) return () => now;
    const { tokens } = await readManifest(fixturesRoot(config));
    const recorded = new Map(tokens.map((t) => [t.mint, t.gradesRecordedAt]));
    return (mint) => new Date(recorded.get(mint) ?? now);
  }

  async function grade(store: GradeStore, warn: (message: string) => void): Promise<GradeRun> {
    const now = deps.now();
    return gradeDue(await notes(), {
      config,
      coingecko: deps.coingecko,
      store,
      now,
      readAt: await readTimes(now),
      warn,
    });
  }

  return {
    run: (warn = console.warn) => grade(deps.grades, warn),
    async list() {
      const stored = await deps.grades.list();
      if (stored.length > 0 || !config.demoMode) return stored;
      const memory = createMemoryGradeStore();
      await grade(memory, () => undefined);
      return memory.list();
    },
  };
}
