import { readFile, rename } from 'node:fs/promises';
import { z } from 'zod';
import { formatSchema, isCurrent, NOTE_FORMATS } from '../../store/format.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import { isMissingFile } from '../../util/files/fs-error.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import type { NewsLog } from './event.ts';

const seenFileSchema = z.object({
  seen: z.array(z.object({ key: z.string(), at: z.iso.datetime(), format: formatSchema })),
});

interface Entry {
  at: number;
  format: number;
}

const BAD_SUFFIX = '.bad';

/**
 * Which (news, coin) pairs were decided already, so a restart does not process them again. A pair
 * decided under an older Who knew format counts as not decided: its note is hidden from the views, so the
 * pair is decided again and written anew.
 */
export interface SeenStore {
  has(key: string): boolean;
  /** The time the key stands for, epoch ms, or undefined when it is not in the store. */
  addedAt(key: string): number | undefined;
  /** Resolves when the file holds the key. Without a path nothing is written (demo mode). `at` is the time the key stands for; now when absent. */
  add(key: string, at?: number): Promise<void>;
}

export function seenKey(newsId: number, symbol: string): string {
  return `${newsId}:${symbol}`;
}

/** A file that cannot be read back is moved aside, not overwritten: it may hold history to repair. */
async function readEntries(
  path: string,
  cutoff: number,
  log: Pick<NewsLog, 'warn'>,
): Promise<Map<string, Entry>> {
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
      .map(({ key, at, format }) => [key, { at: Date.parse(at), format }] as const)
      .filter(([, entry]) => entry.at > cutoff),
  );
}

async function setAside(
  path: string,
  why: string,
  log: Pick<NewsLog, 'warn'>,
): Promise<Map<string, Entry>> {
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
    : new Map<string, Entry>();
  let writes: Promise<void> = Promise.resolve();

  const persist = (): Promise<void> => {
    if (!path) return Promise.resolve();
    writes = writes
      .catch(() => undefined)
      .then(() => {
        const cutoff = Date.now() - ttlMs;
        const seen = [...entries]
          .filter(([, entry]) => entry.at > cutoff)
          .map(([key, entry]) => ({
            key,
            at: new Date(entry.at).toISOString(),
            format: entry.format,
          }));
        return writeFileAtomic(path, `${JSON.stringify({ seen })}\n`);
      });
    return writes;
  };

  return {
    has: (key) => {
      const entry = entries.get(key);
      return entry !== undefined && isCurrent('whoknew', entry.format);
    },
    addedAt: (key) => {
      const entry = entries.get(key);
      return entry !== undefined && isCurrent('whoknew', entry.format) ? entry.at : undefined;
    },
    add(key, at = Date.now()) {
      entries.set(key, { at, format: NOTE_FORMATS.whoknew });
      return persist();
    },
  };
}
