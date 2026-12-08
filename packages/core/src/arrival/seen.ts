import { readFile, rename } from 'node:fs/promises';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import { isMissingFile } from '../fs-error.ts';
import { MS_PER_HOUR } from '../time.ts';
import type { NewsLog } from './event.ts';

const seenFileSchema = z.object({
  seen: z.array(z.object({ key: z.string(), at: z.iso.datetime() })),
});

const BAD_SUFFIX = '.bad';

/** Which (news, coin) pairs were decided already, so a restart does not process them again. */
export interface SeenStore {
  has(key: string): boolean;
  /** Resolves when the file holds the key. Without a path nothing is written (demo mode). */
  add(key: string): Promise<void>;
}

export function seenKey(newsId: number, symbol: string): string {
  return `${newsId}:${symbol}`;
}

/** A file that cannot be read back is moved aside, not overwritten: it may hold history to repair. */
async function readEntries(
  path: string,
  cutoff: number,
  log: Pick<NewsLog, 'warn'>,
): Promise<Map<string, number>> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) return new Map();
    return setAside(path, 'unreadable', log);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return setAside(path, 'not valid JSON', log);
  }
  const parsed = seenFileSchema.safeParse(json);
  if (!parsed.success) return setAside(path, 'does not match its schema', log);
  return new Map(
    parsed.data.seen
      .map(({ key, at }) => [key, Date.parse(at)] as const)
      .filter(([, at]) => at > cutoff),
  );
}

async function setAside(
  path: string,
  why: string,
  log: Pick<NewsLog, 'warn'>,
): Promise<Map<string, number>> {
  const bad = `${path}${BAD_SUFFIX}`;
  try {
    await rename(path, bad);
    log.warn(`whoknew: ${path} is ${why}; moved to ${bad}, history starts empty`);
  } catch {
    log.warn(`whoknew: ${path} is ${why} and could not be moved aside, history starts empty`);
  }
  return new Map();
}

/** Entries older than `ttlHours` are dropped: an item that old falls outside the poll window. */
export async function openSeenStore(
  path: string | undefined,
  ttlHours: number,
  log: Pick<NewsLog, 'warn'>,
): Promise<SeenStore> {
  const ttlMs = ttlHours * MS_PER_HOUR;
  const entries = path
    ? await readEntries(path, Date.now() - ttlMs, log)
    : new Map<string, number>();
  let writes: Promise<void> = Promise.resolve();

  const persist = (): Promise<void> => {
    if (!path) return Promise.resolve();
    writes = writes
      .catch(() => undefined)
      .then(() => {
        const cutoff = Date.now() - ttlMs;
        const seen = [...entries]
          .filter(([, at]) => at > cutoff)
          .map(([key, at]) => ({ key, at: new Date(at).toISOString() }));
        return writeFileAtomic(path, `${JSON.stringify({ seen })}\n`);
      });
    return writes;
  };

  return {
    has: (key) => entries.has(key),
    add(key) {
      entries.set(key, Date.now());
      return persist();
    },
  };
}
