import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config/config.ts';
import { writeFileAtomic } from '../util/files/atomic-file.ts';
import type { Service } from '../util/net/service.ts';
import { iso } from '../util/time.ts';
import { observeServices } from './observe.ts';

export const SERVICES = [
  'coingecko',
  'angler',
  'solana',
  'llm',
] as const satisfies readonly Service[];

const FAILURE_MAX_CHARS = 40;

const seenSchema = z.object({
  okAt: z.iso.datetime().optional(),
  failedAt: z.iso.datetime().optional(),
  /** How the last failed call failed: "HTTP 429", "timed out". */
  failure: z.string().max(FAILURE_MAX_CHARS).optional(),
});

/** What one watcher process knows: when its last pass ended, what it watched and when each service last answered. */
export const writerStatusSchema = z.object({
  passAt: z.iso.datetime().optional(),
  tokens: z.number().int().nonnegative().optional(),
  services: z.object({
    coingecko: seenSchema.optional(),
    angler: seenSchema.optional(),
    solana: seenSchema.optional(),
    llm: seenSchema.optional(),
  }),
});
export type WriterStatus = z.infer<typeof writerStatusSchema>;

export interface StatusRecorder {
  /** Marks the end of a pass; `tokens` is how many tokens the pass looked at. Writes the file. */
  pass(tokens?: number): Promise<void>;
  /** Stops observing. */
  stop(): void;
}

/**
 * Keeps what this process saw of each service and writes it to `<dataDir>/status/<writer>.json` at
 * the end of each pass, one file for each writer so that two watchers never overwrite each other.
 * It holds a time, a state and a few words on the last failure, never an error body or a URL. Demo mode writes nothing.
 */
export function recordStatus(
  config: Pick<Config, 'dataDir' | 'demoMode' | 'status'>,
  writer: string,
  now: () => number = Date.now,
): StatusRecorder {
  const state: WriterStatus = { services: {} };
  if (config.demoMode) return { pass: async () => undefined, stop: () => undefined };
  observeServices((service, answered, failure) => {
    const seen = state.services[service] ?? {};
    state.services[service] = answered
      ? { ...seen, okAt: iso(now()) }
      : {
          ...seen,
          failedAt: iso(now()),
          failure: (failure ?? 'failed').slice(0, FAILURE_MAX_CHARS),
        };
  });
  return {
    async pass(tokens) {
      state.passAt = iso(now());
      if (tokens !== undefined) state.tokens = tokens;
      await writeFileAtomic(
        join(config.dataDir, config.status.subdir, `${writer}.json`),
        `${JSON.stringify(state)}\n`,
      );
    },
    stop: () => observeServices(undefined),
  };
}
