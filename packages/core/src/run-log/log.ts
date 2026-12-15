import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config/config.ts';
import type { Evidence } from '../data-model.ts';
import { moveSchema, type Note } from '../data-model.ts';
import { type NewsState, newsState } from '../moving-now/card.ts';
import { signedPct } from '../note/format.ts';
import { writeFileAtomic } from '../util/files/atomic-file.ts';
import { isMissingFile } from '../util/files/fs-error.ts';
import { MS_PER_SEC } from '../util/time.ts';

/**
 * What the move watcher is doing, step by step, so the web view can show it while it works: found
 * the move, checked the news, collected the evidence, wrote the note, then the grade an hour later.
 * Each step keeps when it started and ended and its result in plain words; nothing here is a figure
 * of a note.
 */
export const STEP_KEYS = ['found', 'news', 'evidence', 'note', 'grade'] as const;
export type StepKey = (typeof STEP_KEYS)[number];

const stepSchema = z.object({
  key: z.enum(STEP_KEYS),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
  /** What the step found or why it stopped, in plain words. */
  result: z.string().optional(),
  failed: z.boolean().optional(),
  /** Where the output of the step is: a note page, the track record. */
  href: z.string().optional(),
});
export type RunStep = z.infer<typeof stepSchema>;

const runSchema = z.object({
  id: z.string(),
  move: moveSchema,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
  steps: z.array(stepSchema),
  outcome: z
    .object({
      kind: z.enum(['note', 'skipped', 'no-note', 'failed']),
      text: z.string(),
      noteId: z.string().optional(),
    })
    .optional(),
});
export type AgentRun = z.infer<typeof runSchema>;

export const runLogSchema = z.object({
  current: runSchema.optional(),
  /** Newest first. */
  finished: z.array(runSchema),
  /** When the next scan for moves starts. */
  nextCheckAt: z.iso.datetime().optional(),
  /** When the scan that is running now started; absent between two scans. */
  scanningSince: z.iso.datetime().optional(),
});
export type RunLog = z.infer<typeof runLogSchema>;

type Settings = Pick<Config, 'dataDir' | 'run'>;

const pathOf = (settings: Settings) => join(settings.dataDir, settings.run.file);

/** The run log, or an empty one when the watcher has not written it. */
export async function readRunLog(settings: Settings): Promise<RunLog> {
  try {
    return runLogSchema.parse(JSON.parse(await readFile(pathOf(settings), 'utf8')));
  } catch (error) {
    if (isMissingFile(error) || error instanceof SyntaxError || error instanceof z.ZodError) {
      return { finished: [] };
    }
    throw error;
  }
}

const NEWS_WORDS: Record<NewsState, string> = {
  yes: 'news in the Angler feed',
  name: 'news that names the token, with no coin tag',
  no: 'no news in the Angler feed',
  'not-checked': 'the Angler feed could not be read',
};

/** What the evidence of a move says of the news, as a step of a run says it. */
export const newsWords = (evidence: readonly Evidence[]): string => NEWS_WORDS[newsState(evidence)];

/** The result of the evidence step: how many figures the note holds. */
export const figuresWords = (items: number): string =>
  `${items} stored figures, each with its source`;

/** The steps of one run, as the pipeline reports them. */
export interface RunProgress {
  /** The evidence is collected: the news state and how many items there are. */
  collected(news: string, items: number): Promise<void>;
  /** The model is asked for the draft. */
  writing(): Promise<void>;
  /**
   * The note is stored with all its figures. The calls add theirs after the evidence step, so the
   * step states the count of the stored note, as the note page does.
   */
  stored(items: number): Promise<void>;
}

export interface RunRecorder {
  scanning(): Promise<void>;
  /** Starts a run for a move the scan found and returns its progress. */
  start(move: z.infer<typeof moveSchema>): Promise<RunProgress>;
  /** Ends the current run. */
  end(outcome: NonNullable<AgentRun['outcome']>, gradeAt?: string): Promise<void>;
  /** The scan is over; the next one starts at `nextCheckAt`. */
  idle(nextCheckAt: string): Promise<void>;
}

/**
 * Writes the run log of the move watcher. Every change writes the file, so a reader sees a step
 * as soon as it starts. Writes are queued: two changes never interleave. A failed write is dropped.
 */
export function recordRuns(settings: Settings, now: () => number = Date.now): RunRecorder {
  const iso = () => new Date(now()).toISOString();
  let log: RunLog | undefined;
  let queue: Promise<void> = Promise.resolve();
  const change = (apply: (log: RunLog) => void): Promise<void> => {
    // The log is for the web view only: a write that fails must never stop the watcher.
    queue = queue
      .then(async () => {
        log ??= await readRunLog(settings);
        apply(log);
        await writeFileAtomic(pathOf(settings), `${JSON.stringify(log)}\n`);
      })
      .catch(() => undefined);
    return queue;
  };
  const step = (run: AgentRun, key: StepKey) => run.steps.find((s) => s.key === key);
  const finish = (run: AgentRun, key: StepKey, result: string, extra: Partial<RunStep> = {}) => {
    const at = iso();
    const found = step(run, key);
    if (found) Object.assign(found, { endedAt: at, result, ...extra });
    else run.steps.push({ key, startedAt: at, endedAt: at, result, ...extra });
  };
  const begin = (run: AgentRun, key: StepKey) => {
    if (!step(run, key)) run.steps.push({ key, startedAt: iso() });
  };

  return {
    scanning: () =>
      change((log) => {
        log.scanningSince = iso();
        delete log.nextCheckAt;
      }),
    async start(move) {
      await change((log) => {
        const at = iso();
        log.current = {
          id: `${move.token.mint}-${at}`,
          move,
          startedAt: at,
          steps: [
            {
              key: 'found',
              startedAt: move.detectedAt,
              endedAt: at,
              result: `${signedPct(move.changePct)} over ${move.window}`,
            },
            { key: 'news', startedAt: at },
            { key: 'evidence', startedAt: at },
          ],
        };
      });
      return {
        collected: (news, items) =>
          change((log) => {
            if (!log.current) return;
            finish(log.current, 'news', news);
            finish(log.current, 'evidence', figuresWords(items));
          }),
        writing: () =>
          change((log) => {
            if (log.current) begin(log.current, 'note');
          }),
        stored: (items) =>
          change((log) => {
            const found = log.current && step(log.current, 'evidence');
            if (found) found.result = figuresWords(items);
          }),
      };
    },
    end(outcome, gradeAt) {
      return change((log) => {
        const run = log.current;
        if (!run) return;
        const failedStep = STEP_KEYS.find((key) => {
          const s = step(run, key);
          return s !== undefined && s.endedAt === undefined;
        });
        if (outcome.kind === 'note') {
          finish(run, 'note', outcome.text, { href: `/notes/${outcome.noteId}#main` });
          if (gradeAt) {
            run.steps.push({
              key: 'grade',
              startedAt: gradeAt,
              result: 'graded an hour after the note',
              href: '/grades',
            });
          }
        } else if (failedStep) {
          finish(run, failedStep, outcome.text, {
            failed: outcome.kind === 'failed' || outcome.kind === 'no-note',
          });
        }
        run.endedAt = iso();
        run.outcome = outcome;
        log.finished = [run, ...log.finished].slice(0, settings.run.keep);
        delete log.current;
      });
    },
    idle: (nextCheckAt) =>
      change((log) => {
        delete log.scanningSince;
        log.nextCheckAt = nextCheckAt;
      }),
  };
}

/**
 * Runs read back from stored notes, for a data folder the watcher has not written a log in (demo
 * mode, a new deploy): each step at the time the note records for it. The news and the evidence
 * end when the first item was read; the note when it was written; the grade is due an hour later.
 */
export function runsFromNotes(
  notes: readonly Pick<Note, 'id' | 'move' | 'evidence' | 'createdAt'>[],
  { keep, gradeDelaySec }: { keep: number; gradeDelaySec: number },
): AgentRun[] {
  return notes.slice(0, keep).map((note) => {
    const read = note.evidence.map((item) => item.source.fetchedAt).sort()[0] ?? note.createdAt;
    const gradeAt = new Date(Date.parse(note.createdAt) + gradeDelaySec * MS_PER_SEC).toISOString();
    return {
      id: note.id,
      move: note.move,
      startedAt: note.move.detectedAt,
      endedAt: note.createdAt,
      steps: [
        {
          key: 'found',
          startedAt: note.move.detectedAt,
          endedAt: note.move.detectedAt,
          result: `${signedPct(note.move.changePct)} over ${note.move.window}`,
        },
        { key: 'news', startedAt: read, endedAt: read, result: newsWords(note.evidence) },
        {
          key: 'evidence',
          startedAt: read,
          endedAt: read,
          result: figuresWords(note.evidence.length),
        },
        {
          key: 'note',
          startedAt: note.createdAt,
          endedAt: note.createdAt,
          result: 'note written',
          href: `/notes/${note.id}#main`,
        },
        {
          key: 'grade',
          startedAt: gradeAt,
          result: 'graded an hour after the note',
          href: '/grades',
        },
      ],
      outcome: { kind: 'note', text: 'note written', noteId: note.id },
    };
  });
}
