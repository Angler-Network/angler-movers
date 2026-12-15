import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { type ActivityReport, readActivity } from '../arrival/feed/activity.ts';
import type { Config } from '../config/config.ts';
import { readBuffer } from '../trades-before-news/polling/buffer-file.ts';
import { isMissingFile } from '../util/files/fs-error.ts';
import type { Service } from '../util/net/service.ts';
import { MS_PER_HOUR, MS_PER_SEC } from '../util/time.ts';
import { SERVICES, writerStatusSchema } from './recorder.ts';

/** `ok`: the last call answered. `failing`: the last call did not. `unknown`: no call seen yet. */
export type ServiceState = 'ok' | 'failing' | 'unknown';

export interface ServiceStatus {
  state: ServiceState;
  lastOkAt?: string;
  /** The newest failed call across the watchers and how it failed, so a reader can tell a limit from an outage. */
  lastFailure?: { at: string; reason: string };
}

export interface StatusReport {
  /** A watcher finished a pass within `STATUS_STALE_SEC`. */
  running: boolean;
  lastCheckAt?: string;
  services: Record<Service, ServiceStatus>;
  /** Absent where no watcher has said so (demo mode, or no pass yet). */
  tokensWatched?: number;
  poolsWatched: number;
  newsAnalysed: number;
  newsHours: number;
  /** What the Who knew watcher did with the news lately: the last note and what it read and skipped. */
  whoKnew: ActivityReport;
}

const latest = (a: string | undefined, b: string | undefined) =>
  a === undefined ? b : b === undefined ? a : a > b ? a : b;

/** The status files of the watchers, merged: the newest pass, and for each service the newest answer and failure. */
async function readWriters(dir: string) {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
  const files = await Promise.all(
    names
      .filter((name) => name.endsWith('.json'))
      .map(async (name) => {
        try {
          return writerStatusSchema.safeParse(JSON.parse(await readFile(join(dir, name), 'utf8')));
        } catch {
          return undefined;
        }
      }),
  );
  return files.flatMap((parsed) => (parsed?.success ? [parsed.data] : []));
}

const seenFileSchema = z.object({ seen: z.array(z.object({ at: z.iso.datetime() })) });

async function newsAnalysed(config: Config): Promise<number> {
  const { seenFile, seenTtlHours } = config.arrival;
  try {
    const { seen } = seenFileSchema.parse(
      JSON.parse(await readFile(join(config.dataDir, seenFile), 'utf8')),
    );
    const cutoff = Date.now() - seenTtlHours * MS_PER_HOUR;
    return seen.filter(({ at }) => Date.parse(at) > cutoff).length;
  } catch {
    return 0;
  }
}

/** What the agent is doing now, from the files the watchers write. Reads only; a missing file is "not seen yet". */
export async function readStatus(config: Config, now: number = Date.now()): Promise<StatusReport> {
  const writers = await readWriters(join(config.dataDir, config.status.subdir));
  const lastCheckAt = writers.reduce<string | undefined>(
    (best, w) => latest(best, w.passAt),
    undefined,
  );
  const services = Object.fromEntries(
    SERVICES.map((service) => {
      const okAt = writers.reduce<string | undefined>(
        (best, w) => latest(best, w.services[service]?.okAt),
        undefined,
      );
      const failed = writers.reduce<{ at: string; reason: string } | undefined>((best, w) => {
        const seen = w.services[service];
        if (!seen?.failedAt || (best && best.at >= seen.failedAt)) return best;
        return { at: seen.failedAt, reason: seen.failure ?? 'failed' };
      }, undefined);
      const failedAt = failed?.at;
      const state: ServiceState =
        failedAt !== undefined && (okAt === undefined || failedAt > okAt)
          ? 'failing'
          : okAt === undefined
            ? 'unknown'
            : 'ok';
      return [
        service,
        { state, ...(okAt && { lastOkAt: okAt }), ...(failed && { lastFailure: failed }) },
      ];
    }),
  ) as Record<Service, ServiceStatus>;
  const tokens = writers.flatMap((w) => (w.tokens === undefined ? [] : [w.tokens]));
  const buffer = await readBuffer(join(config.dataDir, config.prenews.bufferFile), () => undefined);
  return {
    running:
      lastCheckAt !== undefined &&
      now - Date.parse(lastCheckAt) < config.status.staleSec * MS_PER_SEC,
    ...(lastCheckAt && { lastCheckAt }),
    services,
    ...(tokens.length > 0 && { tokensWatched: Math.max(...tokens) }),
    poolsWatched: Object.keys(buffer.pools).length,
    newsAnalysed: await newsAnalysed(config),
    newsHours: config.arrival.seenTtlHours,
    whoKnew: await readActivity(config, now),
  };
}

/** The parts that are paused, in plain words, for the strip and the smoke check. */
export function pausedParts(report: StatusReport): { service: Service; text: string }[] {
  const reason: Record<Service, string> = {
    llm: 'Note writer paused: the language model is not answering. Data cards stay live.',
    coingecko: 'Price and trade data paused: CoinGecko is not answering.',
    angler: 'News check paused: Angler news is not answering.',
    solana: 'Wallet checks paused: the Solana RPC is not answering.',
  };
  return SERVICES.filter((service) => report.services[service].state === 'failing').map(
    (service) => ({ service, text: reason[service] }),
  );
}
