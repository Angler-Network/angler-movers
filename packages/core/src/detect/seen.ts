import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { moveSchema } from '../model.ts';

const seenEntrySchema = z.object({
  mint: z.string(),
  window: moveSchema.shape.window,
  reportedAt: z.iso.datetime(),
});
export type SeenEntry = z.infer<typeof seenEntrySchema>;

const seenFileSchema = z.object({ seen: z.array(seenEntrySchema) });

type WindowsSec = Record<SeenEntry['window'], number>;

function expiresAt(entry: SeenEntry, windowsSec: WindowsSec): number {
  return Date.parse(entry.reportedAt) + windowsSec[entry.window] * 1000;
}

/** A token reported in a window stays quiet for that window's length. */
export function isSeen(
  seen: readonly SeenEntry[],
  mint: string,
  window: SeenEntry['window'],
  windowsSec: WindowsSec,
  now: Date,
): boolean {
  return seen.some(
    (e) => e.mint === mint && e.window === window && expiresAt(e, windowsSec) > now.getTime(),
  );
}

/** A missing, unreadable or invalid file is an empty state: the worst case is one repeated move. */
export async function readSeen(path: string): Promise<SeenEntry[]> {
  try {
    const parsed = seenFileSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
    return parsed.success ? parsed.data.seen : [];
  } catch {
    return [];
  }
}

/** Writes the entries that still count, through a temp file so a crash never leaves half a file. */
export async function writeSeen(
  path: string,
  entries: readonly SeenEntry[],
  windowsSec: WindowsSec,
  now: Date,
): Promise<void> {
  const live = entries.filter((e) => expiresAt(e, windowsSec) > now.getTime());
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify({ seen: live })}\n`);
  await rename(temp, path);
}
