import { join } from 'node:path';
import type { Config } from '../config.ts';
import { createJsonDir, isCurrent, newestBy } from '../store/index.ts';
import { type Grade, gradeSchema } from './grade-schema.ts';

export interface GradeStore {
  has(noteId: string): Promise<boolean>;
  save(grade: Grade): Promise<void>;
  /** Newest note first, current format only. A file that is not a valid grade is skipped and reported by name. */
  list(): Promise<Grade[]>;
  /** How many stored grades an earlier build wrote and `list` leaves out. */
  olderCount(): Promise<number>;
}

const gradeKeys = {
  id: (grade: Grade) => grade.noteId,
  at: (grade: Grade) => grade.notedAt,
  current: (grade: Grade) => isCurrent('move', grade.format),
};

/** One JSON file per graded note in `<dataDir>/grades`, validated with `gradeSchema` on every read. */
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
    list: dir.list,
    olderCount: dir.olderCount,
  };
}

/** For a grading run that must not write: demo mode shows grades computed from the fixtures. */
export function createMemoryGradeStore(): GradeStore {
  const grades = new Map<string, Grade>();
  return {
    has: async (noteId) => grades.has(noteId),
    save: async (grade) => void grades.set(grade.noteId, grade),
    list: async () => newestBy([...grades.values()], gradeKeys),
    olderCount: async () => 0,
  };
}
