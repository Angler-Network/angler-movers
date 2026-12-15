import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { NewsEvent } from '../../arrival/feed/event.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';

const newsEventSchema = z.object({
  newsId: z.number().int(),
  title: z.string(),
  titleTranslated: z.boolean().optional(),
  originalTitle: z.string().optional(),
  language: z.string().optional(),
  lang: z.string().optional(),
  summary: z.string().optional(),
  url: z.string(),
  publishedAt: z.string(),
  ingestedAt: z.string().optional(),
  mint: z.string(),
  symbol: z.string(),
  coinName: z.string().optional(),
  match: z
    .object({
      field: z.enum(['title', 'summary']),
      kind: z.enum(['symbol', 'name']),
      quote: z.string(),
      translated: z.boolean().default(false),
      language: z.string().optional(),
    })
    .optional(),
}) satisfies z.ZodType<NewsEvent>;

const preparedSchema = z.object({
  refs: z.array(z.object({ pool: z.string(), mint: z.string() })),
  tokenPage: z.object({ url: z.string(), endpoint: z.string() }),
});

const entrySchema = z.object({
  event: newsEventSchema,
  /** Epoch ms: the publication plus the wait. */
  dueAt: z.number().int(),
  /** What was read at arrival. Absent when the process stopped before that. */
  prepared: preparedSchema.optional(),
  /** The note is stored; only its price after is read again at `dueAt`, when the horizon has passed. */
  refresh: z.literal(true).optional(),
  /** Reads of the price after that failed so far. */
  tries: z.number().int().min(0).optional(),
});
export type PendingEntry = z.infer<typeof entrySchema>;

const fileSchema = z.object({ entries: z.array(z.unknown()) });

const keyOf = ({ newsId, mint }: NewsEvent) => `${newsId}:${mint}`;

export interface PendingStore {
  list(): PendingEntry[];
  put(entry: PendingEntry): Promise<void>;
  remove(event: NewsEvent): Promise<void>;
}

/**
 * The events that arrived and have no note yet, kept in a file: an event is marked seen when it
 * arrives, so a stop during the wait would otherwise lose it. An entry that no longer matches its
 * schema is dropped, a file that cannot be read is an empty list.
 */
export async function openPending(path: string): Promise<PendingStore> {
  const entries = new Map<string, PendingEntry>();
  try {
    const file = fileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    for (const raw of file.entries) {
      const parsed = entrySchema.safeParse(raw);
      if (parsed.success) entries.set(keyOf(parsed.data.event), parsed.data);
    }
  } catch {
    // Missing or unreadable: nothing is pending.
  }
  let writes: Promise<void> = Promise.resolve();
  const persist = () => {
    writes = writes
      .catch(() => undefined)
      .then(() => writeFileAtomic(path, `${JSON.stringify({ entries: [...entries.values()] })}\n`));
    return writes;
  };
  return {
    list: () => [...entries.values()],
    put(entry) {
      entries.set(keyOf(entry.event), entry);
      return persist();
    },
    remove(event) {
      entries.delete(keyOf(event));
      return persist();
    },
  };
}
