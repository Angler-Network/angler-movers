import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import { isMissingFile } from '../../util/files/fs-error.ts';
import { iso, MS_PER_HOUR } from '../../util/time.ts';
import type { MapSkip } from './map-token.ts';
import type { Decision, SkipKind } from './process.ts';

const bucketSchema = z.object({
  /** Tags that were decided in the hour: an event or a skip. A tag decided before is not counted again. */
  tags: z.number().int().nonnegative(),
  events: z.number().int().nonnegative(),
  notes: z.number().int().nonnegative(),
  skips: z.record(z.string(), z.number().int().nonnegative()),
});
type Bucket = z.infer<typeof bucketSchema>;

/** The last run of the 30-day backfill of the Who knew watcher: what it read, wrote and why it stopped. */
const backfillSchema = z.object({
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
  items: z.number().int().nonnegative().optional(),
  alreadyDone: z.number().int().nonnegative().optional(),
  events: z.number().int().nonnegative().optional(),
  written: z.number().int().nonnegative().optional(),
  alreadyStored: z.number().int().nonnegative().optional(),
  calls: z.number().int().nonnegative().optional(),
  stoppedByBudget: z.boolean().optional(),
  /** The events that got no note, counted by reason. */
  unwritten: z.record(z.string(), z.number().int().nonnegative()).optional(),
  /** The newest of them, for a check by news id. */
  recentUnwritten: z
    .array(z.object({ newsId: z.number().int(), symbol: z.string(), reason: z.string() }))
    .optional(),
  /** Why the run failed, in one line with no key and no URL. */
  failed: z.string().optional(),
});
export type BackfillRun = z.infer<typeof backfillSchema>;

/** How many of the events with no note a report keeps by news id. */
const RECENT_UNWRITTEN = 20;

const fileSchema = z.object({
  lastNoteAt: z.iso.datetime().optional(),
  backfill: backfillSchema.optional(),
  /** Keyed by the start of the hour, ISO. */
  hours: z.record(z.string(), bucketSchema),
});
type ActivityFile = z.infer<typeof fileSchema>;

/** What the Who knew watcher did with the news: written by the watcher, read by the web view. */
export interface Activity {
  /** Counts the decisions of one news item. */
  decided(decisions: readonly Decision[]): Promise<void>;
  /** Records that the watcher wrote a note. */
  noteWritten(): Promise<void>;
  /** Records the start, then the end (or the failure) of a backfill run. */
  backfillStarted(): Promise<void>;
  backfillEnded(
    result:
      | {
          items: number;
          alreadyDone: number;
          events: number;
          written: number;
          alreadyStored: number;
          calls: number;
          stoppedByBudget: boolean;
          unwritten: readonly { newsId: number; symbol: string; reason: string }[];
        }
      | { failed: string },
  ): Promise<void>;
}

type Settings = Pick<Config, 'dataDir' | 'arrival'>;

const emptyBucket = (): Bucket => ({ tags: 0, events: 0, notes: 0, skips: {} });
const hourOf = (ms: number) => iso(Math.floor(ms / MS_PER_HOUR) * MS_PER_HOUR);
const pathOf = ({ dataDir, arrival }: Settings) => join(dataDir, arrival.activityFile);

async function readFileOf(path: string): Promise<ActivityFile> {
  try {
    return fileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (!isMissingFile(error) && !(error instanceof SyntaxError || error instanceof z.ZodError)) {
      throw error;
    }
    return { hours: {} };
  }
}

const open = new Map<string, Activity>();

/**
 * One writer for each file in a process, so two parts of the watcher never overwrite each other's
 * counts. Hours older than the seen store keeps its ids are dropped.
 */
export function openActivity(settings: Settings, now: () => number = Date.now): Activity {
  const path = pathOf(settings);
  const known = open.get(path);
  if (known) return known;
  let state: Promise<ActivityFile> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const change = (apply: (file: ActivityFile, bucket: Bucket) => void): Promise<void> => {
    queue = queue.then(async () => {
      state ??= readFileOf(path);
      const file = await state;
      const { seenTtlHours, activityHours } = settings.arrival;
      const keep = now() - Math.max(seenTtlHours, activityHours) * MS_PER_HOUR;
      for (const hour of Object.keys(file.hours)) {
        if (Date.parse(hour) < keep) delete file.hours[hour];
      }
      const key = hourOf(now());
      const bucket = file.hours[key] ?? emptyBucket();
      file.hours[key] = bucket;
      apply(file, bucket);
      await writeFileAtomic(path, `${JSON.stringify(file)}\n`);
    });
    return queue.catch(() => undefined);
  };

  const activity: Activity = {
    decided: (decisions) =>
      change((_file, bucket) => {
        for (const decision of decisions) {
          if (decision.kind === 'known') continue;
          bucket.tags += 1;
          if (decision.kind === 'event') bucket.events += 1;
          else bucket.skips[decision.reason] = (bucket.skips[decision.reason] ?? 0) + 1;
        }
      }),
    noteWritten: () =>
      change((file, bucket) => {
        bucket.notes += 1;
        file.lastNoteAt = iso(now());
      }),
    backfillStarted: () =>
      change((file) => {
        file.backfill = { startedAt: iso(now()) };
      }),
    backfillEnded: (result) =>
      change((file) => {
        const startedAt = file.backfill?.startedAt ?? iso(now());
        if ('failed' in result) {
          file.backfill = { startedAt, endedAt: iso(now()), failed: result.failed };
          return;
        }
        const unwritten: Record<string, number> = {};
        for (const { reason } of result.unwritten) unwritten[reason] = (unwritten[reason] ?? 0) + 1;
        file.backfill = {
          startedAt,
          endedAt: iso(now()),
          items: result.items,
          alreadyDone: result.alreadyDone,
          events: result.events,
          written: result.written,
          alreadyStored: result.alreadyStored,
          calls: result.calls,
          stoppedByBudget: result.stoppedByBudget,
          unwritten,
          recentUnwritten: result.unwritten.slice(-RECENT_UNWRITTEN),
        };
      }),
  };
  open.set(path, activity);
  return activity;
}

const MAP_SKIPS: ReadonlySet<string> = new Set<MapSkip>([
  'no ranked CoinGecko coin',
  'several Solana tokens',
  'stablecoin',
  'home chain is not Solana',
  'no Solana mint',
  'no CoinGecko data',
]);
const KEPT_SKIPS: ReadonlySet<string> = new Set<SkipKind>([
  'price alert or market recap',
  'explainer',
  'promotion',
  'flagged late',
  'duplicate of an earlier item',
]);

/** The skip reasons a reader needs, from the many the arrival gives: what is not a Solana token, what is not about the token, and the rest as they are. */
export const NOT_SOLANA = 'not a Solana token';
export const NOT_ABOUT = 'not about the token';
export const skipGroup = (reason: string): string =>
  MAP_SKIPS.has(reason) ? NOT_SOLANA : KEPT_SKIPS.has(reason) ? reason : NOT_ABOUT;

export interface ActivityReport {
  /** When the watcher last wrote a note; absent when it never has. */
  lastNoteAt?: string;
  /** The window the counts cover, in hours, ending now. */
  hours: number;
  /** Coin tags of news items decided in the window, one per coin an item is tagged with: `events` plus every skip. */
  tags: number;
  /** The tags kept as news about a Solana token, each handed to the Who knew watcher. */
  events: number;
  /** Who knew notes written in the window, live or by the backfill of earlier news: not a part of `tags`. */
  notes: number;
  /** Skipped tags by group, the largest first. */
  skipped: { reason: string; count: number }[];
  /** The last run of the 30-day backfill; absent before the first one. */
  backfill?: BackfillRun;
}

/** What the watcher did in the last `hours` hours. A missing file is an empty report. */
export async function readActivity(
  settings: Settings & { hours?: number },
  now: number = Date.now(),
): Promise<ActivityReport> {
  const hours = settings.hours ?? settings.arrival.activityHours;
  const file = await readFileOf(pathOf(settings));
  const from = now - hours * MS_PER_HOUR;
  const report = { hours, tags: 0, events: 0, notes: 0 };
  const skipped = new Map<string, number>();
  for (const [hour, bucket] of Object.entries(file.hours)) {
    // A bucket is an hour long: it counts when any part of it lies inside the window.
    if (Date.parse(hour) + MS_PER_HOUR <= from) continue;
    report.tags += bucket.tags;
    report.events += bucket.events;
    report.notes += bucket.notes;
    for (const [reason, count] of Object.entries(bucket.skips)) {
      skipped.set(skipGroup(reason), (skipped.get(skipGroup(reason)) ?? 0) + count);
    }
  }
  return {
    ...(file.lastNoteAt && { lastNoteAt: file.lastNoteAt }),
    ...(file.backfill && { backfill: file.backfill }),
    ...report,
    skipped: [...skipped]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  };
}
