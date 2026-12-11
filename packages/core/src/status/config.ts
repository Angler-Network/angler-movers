import { z } from 'zod';

/** Env variables of the status the web view and `/api/health` show. */
export const statusEnvShape = {
  // A watcher that has not finished a pass in this long is shown as not running.
  STATUS_STALE_SEC: z.coerce.number().int().min(60).max(86_400).default(1_200),
};

const statusEnvSchema = z.object(statusEnvShape);

export function buildStatusConfig(env: z.infer<typeof statusEnvSchema>) {
  return { staleSec: env.STATUS_STALE_SEC, subdir: 'status' } as const;
}
