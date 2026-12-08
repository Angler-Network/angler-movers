import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';

const EXTENSION = '.json';

/** An id becomes a file name, so it may hold only characters that cannot leave the folder. */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export interface JsonDir<T> {
  save(item: T): Promise<void>;
  /** Newest first. A file that is not a valid item is skipped and reported by name. */
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
}

type Stored = { id: string; createdAt: string };

/** How an item names itself and says when it was made, for the file name and the order. */
export type ItemKeys<T> = { id: (item: T) => string; at: (item: T) => string };

/** The keys of an item that carries its own `id` and `createdAt`. */
export const storedKeys: ItemKeys<Stored> = {
  id: (item) => item.id,
  at: (item) => item.createdAt,
};

/** Newest first; items of the same moment keep the order of their ids. */
export function newestBy<T>(items: readonly T[], keys: ItemKeys<T>): T[] {
  return [...items].sort(
    (a, b) => keys.at(b).localeCompare(keys.at(a)) || keys.id(a).localeCompare(keys.id(b)),
  );
}

export function newestFirst<T extends Stored>(items: readonly T[]): T[] {
  return newestBy(items, storedKeys);
}

/** One JSON file per item in `dir`, validated with `schema` on every read and write. */
export function createJsonDir<T>(
  dir: string,
  schema: z.ZodType<T>,
  warn: (message: string) => void,
  keys: ItemKeys<T>,
  /** Names the store in the warning for a skipped file. */
  label: string,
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

  return {
    async save(item) {
      const parsed = schema.parse(item);
      const id = idSchema.parse(keys.id(parsed));
      await mkdir(dir, { recursive: true });
      await writeFileAtomic(fileOf(id), `${JSON.stringify(parsed, null, 2)}\n`);
    },

    async list() {
      let names: string[];
      try {
        names = (await readdir(dir)).filter((name) => name.endsWith(EXTENSION)).sort();
      } catch {
        return [];
      }
      const items = await Promise.all(names.map((name) => read(join(dir, name))));
      names.forEach((name, i) => {
        if (!items[i]) warn(`${label}: skipped ${name}: not valid`);
      });
      return newestBy(
        items.filter((item) => item !== undefined),
        keys,
      );
    },

    async get(id) {
      if (!idSchema.safeParse(id).success) return undefined;
      return read(fileOf(id));
    },
  };
}
