import { resolve } from 'node:path';
import { z } from 'zod';
import { flag } from './env-schema.ts';

/** Env variables of the process itself: the mode, where its data lives, what it reports of itself. */
export const runtimeEnvShape = {
  DEMO_MODE: flag.default(true),
  MOVERS_DATA_DIR: z.string().default('data'),
  MOVERS_VERBOSE: flag.default(false),
  // Set by the image build (GitHub Actions passes the commit); `/api/health` reports it.
  MOVERS_COMMIT: z.string().min(1).default('unknown'),
  MOVERS_FIXTURES_DIR: z.string().optional(),
};

type RuntimeEnv = z.infer<z.ZodObject<typeof runtimeEnvShape>>;

/** A relative data dir is read from the repo root, so the CLI and the web app share one store. */
export function buildRuntimeConfig(env: RuntimeEnv, repoRoot: string) {
  return {
    demoMode: env.DEMO_MODE,
    commit: env.MOVERS_COMMIT,
    dataDir: resolve(repoRoot, env.MOVERS_DATA_DIR),
    verbose: env.MOVERS_VERBOSE,
    fixturesDir: env.MOVERS_FIXTURES_DIR,
  } as const;
}

export const httpEnvShape = {
  HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
};

export function buildHttpConfig(env: z.infer<z.ZodObject<typeof httpEnvShape>>) {
  return { httpTimeoutMs: env.HTTP_TIMEOUT_MS } as const;
}
