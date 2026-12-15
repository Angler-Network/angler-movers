import { access, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomic } from '../util/files/atomic-file.ts';
import { isCurrent, type NoteKind } from './format.ts';

const EXTENSION = '.json';

/** An id becomes a file name, so it may hold only characters that cannot leave the folder. */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export interface JsonDir<T> {
  save(item: T): Promise<void>;
  /**
   * Newest first, current format only. A file that is not a valid item is skipped and reported by
   * name; an item of an earlier format stays on disk and is counted by `olderCount`.
   */
  list(): Promise<T[]>;
  /** Newest first, of every format. For a reader whose figures a later format does not change. */
  listAllFormats(): Promise<T[]>;
  /** How many stored items an earlier build wrote and `list` and `get` leave out. */
  olderCount(): Promise<number>;
  get(id: string): Promise<T | undefined>;
  /** Whether a file for the id is stored, of any format. */
  exists(id: string): Promise<boolean>;
}

type Stored = { id: string; createdAt: string; format: number };

/** How an item names itself, says when it was made and whether its format is the current one, for the file name, the order and the view. */
export type ItemKeys<T> = {
  id: (item: T) => string;
  at: (item: T) => string;
  current: (item: T) => boolean;
};

/** The keys of an item that carries its own `id`, `createdAt` and `format`, of the given kind of note. */
export function storedKeys(kind: NoteKind): ItemKeys<Stored> {
  return {
    id: (item) => item.id,
    at: (item) => item.createdAt,
    current: (item) => isCurrent(kind, item.format),
  };
}

/** Newest first; items of the same moment keep the order of their ids. */
export function newestBy<T>(items: readonly T[], keys: ItemKeys<T>): T[] {
  return [...items].sort(
    (a, b) => keys.at(b).localeCompare(keys.at(a)) || keys.id(a).localeCompare(keys.id(b)),
  );
}

export function newestFirst<T extends Stored>(items: readonly T[]): T[] {
  return newestBy(items, storedKeys('move'));
}

/** Files read at once by a list. */
const READ_CONCURRENCY = 4;

/** One JSON file per item in `dir`, validated with `schema` on every read and write. */
export function createJsonDir<T>(
  dir: string,
  schema: z.ZodType<T>,
  warn: (message: string) => void,
  keys: ItemKeys<T>,
  /** Names the store in the warning for a skipped file. */
  label: string,
  /** What a list keeps of each item: a list drops the heavy parts only one item page shows. `get` keeps all. */
  listed: (item: T) => T = (item) => item,
): JsonDir<T> {
  const fileOf = (id: string) => join(dir, `${id}${EXTENSION}`);

  async function read(path: string): Promise<T | undefined> {
    try {
      const parsed = schema.safeParse(JSON.parse(await readFile(path, 'utf8')));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  async function readAll(report: boolean): Promise<T[]> {
    let names: string[];
    try {
      names = (await readdir(dir)).filter((name) => name.endsWith(EXTENSION)).sort();
    } catch {
      return [];
    }
    // A few files at a time: all at once, every raw text and its parse would live together.
    const items: (T | undefined)[] = [];
    for (let start = 0; start < names.length; start += READ_CONCURRENCY) {
      const batch = names.slice(start, start + READ_CONCURRENCY);
      const parsed = await Promise.all(batch.map((name) => read(join(dir, name))));
      items.push(...parsed.map((item) => (item === undefined ? undefined : listed(item))));
    }
    if (report) {
      names.forEach((name, i) => {
        if (!items[i]) warn(`${label}: skipped ${name}: not valid`);
      });
    }
    return items.filter((item) => item !== undefined);
  }

  return {
    async save(item) {
      const parsed = schema.parse(item);
      const id = idSchema.parse(keys.id(parsed));
      await mkdir(dir, { recursive: true });
      await writeFileAtomic(fileOf(id), `${JSON.stringify(parsed, null, 2)}\n`);
    },

    async list() {
      return newestBy((await readAll(true)).filter(keys.current), keys);
    },

    async listAllFormats() {
      return newestBy(await readAll(false), keys);
    },

    async olderCount() {
      return (await readAll(false)).filter((item) => !keys.current(item)).length;
    },

    async exists(id) {
      return (
        idSchema.safeParse(id).success &&
        (await access(fileOf(id)).then(
          () => true,
          () => false,
        ))
      );
    },

    async get(id) {
      if (!idSchema.safeParse(id).success) return undefined;
      const item = await read(fileOf(id));
      return item && keys.current(item) ? item : undefined;
    },
  };
}
