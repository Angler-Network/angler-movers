import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';

const seenFileSchema = z.object({
  seen: z.array(z.object({ key: z.string(), at: z.iso.datetime() })),
});

const MS_PER_HOUR = 3_600_000;

/** Which (news, coin) pairs were decided already, so a restart does not process them again. */
export interface SeenStore {
  has(key: string): boolean;
  /** Resolves when the file holds the key. Without a path nothing is written (demo mode). */
  add(key: string): Promise<void>;
}

export function seenKey(newsId: number, symbol: string): string {
  return `${newsId}:${symbol}`;
}

async function readEntries(path: string, cutoff: number): Promise<Map<string, number>> {
  try {
    const parsed = seenFileSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
    if (!parsed.success) return new Map();
    return new Map(
      parsed.data.seen
        .map(({ key, at }) => [key, Date.parse(at)] as const)
        .filter(([, at]) => at > cutoff),
    );
  } catch {
    // A missing or unreadable file is an empty state: the worst case is one item seen twice.
    return new Map();
  }
}

/** Entries older than `ttlHours` are dropped: an item that old falls outside the poll window. */
export async function openSeenStore(
  path: string | undefined,
  ttlHours: number,
): Promise<SeenStore> {
  const ttlMs = ttlHours * MS_PER_HOUR;
  const entries = path ? await readEntries(path, Date.now() - ttlMs) : new Map<string, number>();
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
