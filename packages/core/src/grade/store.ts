import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../atomic-file.ts';
import type { Config } from '../config.ts';
import { noteIdSchema } from '../store/index.ts';
import { type Grade, gradeSchema } from './grade-schema.ts';

const EXTENSION = '.json';

export interface GradeStore {
  has(noteId: string): Promise<boolean>;
  save(grade: Grade): Promise<void>;
  /** Newest note first. A file that is not a valid grade is skipped and reported by name. */
  list(): Promise<Grade[]>;
}

const newestFirst = (grades: readonly Grade[]): Grade[] =>
  [...grades].sort(
    (a, b) => b.notedAt.localeCompare(a.notedAt) || a.noteId.localeCompare(b.noteId),
  );

/** One JSON file per graded note in `<dataDir>/grades`, validated with `gradeSchema` on every read. */
export function createGradeStore(
  config: Pick<Config, 'dataDir' | 'grade'>,
  warn: (message: string) => void = console.warn,
): GradeStore {
  const dir = join(config.dataDir, config.grade.gradesDir);
  const fileOf = (id: string) => join(dir, `${id}${EXTENSION}`);

  async function read(path: string): Promise<Grade | undefined> {
    try {
      const parsed = gradeSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  return {
    async has(noteId) {
      return noteIdSchema.safeParse(noteId).success && (await read(fileOf(noteId))) !== undefined;
    },
    async save(grade) {
      const parsed = gradeSchema.parse(grade);
      noteIdSchema.parse(parsed.noteId);
      await mkdir(dir, { recursive: true });
      await writeFileAtomic(fileOf(parsed.noteId), `${JSON.stringify(parsed, null, 2)}\n`);
    },
    async list() {
      let names: string[];
      try {
        names = (await readdir(dir)).filter((name) => name.endsWith(EXTENSION)).sort();
      } catch {
        return [];
      }
      const read_ = await Promise.all(names.map((name) => read(join(dir, name))));
      names.forEach((name, i) => {
        if (!read_[i]) warn(`grades: skipped ${name}: not a valid grade`);
      });
      return newestFirst(read_.filter((grade) => grade !== undefined));
    },
  };
}

/** For a grading run that must not write: demo mode shows grades computed from the fixtures. */
export function createMemoryGradeStore(): GradeStore {
  const grades = new Map<string, Grade>();
  return {
    has: async (noteId) => grades.has(noteId),
    save: async (grade) => void grades.set(grade.noteId, grade),
    list: async () => newestFirst([...grades.values()]),
  };
}
