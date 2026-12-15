import { join } from 'node:path';
import type { Config } from '../../config/config.ts';
import { createJsonDir, newestBy } from '../../store/index.ts';
import { type Grade, gradeSchema } from '../schema/grade-schema.ts';
import { withoutPriceJump } from './grade.ts';

export interface GradeStore {
  has(noteId: string): Promise<boolean>;
  save(grade: Grade): Promise<void>;
  /** Newest note first, of every note format. A file that is not a valid grade is skipped and reported by name. */
  list(): Promise<Grade[]>;
}

const gradeKeys = {
  id: (grade: Grade) => grade.noteId,
  at: (grade: Grade) => grade.notedAt,
  // A grade is a measured fact about the rule, whatever the text of its note: a format bump never hides one.
  current: () => true,
};

/**
 * One JSON file per graded note in `<dataDir>/grades`, validated with `gradeSchema` on every read.
 * A file stored before the price jump check is read with it, so the file stays as it was written.
 */
export function createGradeStore(
  config: Pick<Config, 'dataDir' | 'grade'>,
  warn: (message: string) => void = console.warn,
): GradeStore {
  const dir = createJsonDir(
    join(config.dataDir, config.grade.gradesDir),
    gradeSchema,
    warn,
    gradeKeys,
    'grades',
  );
  return {
    has: async (noteId) => (await dir.get(noteId)) !== undefined,
    save: dir.save,
    list: async () =>
      (await dir.list()).map((grade) => ({
        ...grade,
        outcome: withoutPriceJump(grade.outcome, config.grade.maxRiseTimes),
      })),
  };
}

/** For a grading run that must not write: demo mode shows grades computed from the fixtures. */
export function createMemoryGradeStore(): GradeStore {
  const grades = new Map<string, Grade>();
  return {
    has: async (noteId) => grades.has(noteId),
    save: async (grade) => void grades.set(grade.noteId, grade),
    list: async () => newestBy([...grades.values()], gradeKeys),
  };
}
