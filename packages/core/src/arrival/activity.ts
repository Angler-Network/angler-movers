import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import type { Config } from '../config.ts';
import { isMissingFile } from '../fs-error.ts';
import { iso, MS_PER_HOUR } from '../time.ts';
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

const fileSchema = z.object({
  lastNoteAt: z.iso.datetime().optional(),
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
  tags: number;
  events: number;
  notes: number;
  /** Skipped tags by group, the largest first. */
  skipped: { reason: string; count: number }[];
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
    ...report,
    skipped: [...skipped]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  };
}
