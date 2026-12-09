import { z } from 'zod';
import { csvList, secureUrl } from '../env-schema.ts';
import { SEC_PER_HOUR } from '../time.ts';

const wsUrl = secureUrl('wss');

/** Env keys of the news arrival; `config.ts` merges them into the one env schema. */
export const arrivalEnvSchema = z.object({
  ANGLER_WS_URL: wsUrl.default('wss://ws.angler.network/connection/websocket'),
  WHOKNEW_POLL_INTERVAL_SEC: z.coerce.number().int().min(5).max(3_600).default(30),
  // The poll only fills gaps of the realtime channel: it reads the last few minutes. A page of 200
  // items is about 700 KB, so a wide window or a short interval costs bandwidth.
  WHOKNEW_POLL_LOOKBACK_SEC: z.coerce.number().int().min(60).max(86_400).default(300),
  WHOKNEW_POLL_LIMIT: z.coerce.number().int().min(1).max(200).default(200),
  // On start, `movers whoknew watch` reads the news of this many past hours once, so a fresh data
  // folder shows notes at once. 0 turns it off. Each 200 items cost about 700 KB.
  WHOKNEW_BACKFILL_HOURS: z.coerce.number().int().min(0).max(168).default(24),
  // The most items one start reads, newest first: 20,000 items are about 70 MB. The 24 hours of a
  // busy feed hold about 18,000; a lower cap reads only the newest few hours.
  WHOKNEW_BACKFILL_MAX_ITEMS: z.coerce.number().int().min(1).max(200_000).default(20_000),
  WHOKNEW_RECONNECT_MIN_MS: z.coerce.number().int().min(100).default(1_000),
  WHOKNEW_RECONNECT_MAX_MS: z.coerce.number().int().min(100).default(30_000),
  WHOKNEW_SEEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  // The text where the coin's name or symbol must appear as a whole word for the coin to be the
  // subject of the news. `none` turns the rule off.
  WHOKNEW_SUBJECT_FIELDS: csvList('title,summary').pipe(
    z.array(z.enum(['title', 'summary', 'none'])),
  ),
});

export function buildArrivalConfig(env: z.infer<typeof arrivalEnvSchema>) {
  return {
    wsUrl: env.ANGLER_WS_URL,
    pollIntervalSec: env.WHOKNEW_POLL_INTERVAL_SEC,
    pollLookbackSec: env.WHOKNEW_POLL_LOOKBACK_SEC,
    pollLimit: env.WHOKNEW_POLL_LIMIT,
    backfillHours: env.WHOKNEW_BACKFILL_HOURS,
    backfillMaxItems: env.WHOKNEW_BACKFILL_MAX_ITEMS,
    reconnectMinMs: env.WHOKNEW_RECONNECT_MIN_MS,
    reconnectMaxMs: env.WHOKNEW_RECONNECT_MAX_MS,
    seenTtlHours: env.WHOKNEW_SEEN_TTL_HOURS,
    seenFile: 'whoknew-seen.json',
    subjectFields: env.WHOKNEW_SUBJECT_FIELDS.filter((field) => field !== 'none'),
  } as const;
}

type ArrivalEnv = z.infer<typeof arrivalEnvSchema>;

/** A decided id must outlive the poll window, or the poll would hand the same item back. */
export const seenOutlivesPoll = (env: ArrivalEnv) =>
  env.WHOKNEW_SEEN_TTL_HOURS * SEC_PER_HOUR >= env.WHOKNEW_POLL_LOOKBACK_SEC;

export const reconnectRangeHolds = (env: ArrivalEnv) =>
  env.WHOKNEW_RECONNECT_MAX_MS >= env.WHOKNEW_RECONNECT_MIN_MS;

/** A backfilled item must still be remembered when the poll sees it again. */
export const seenOutlivesBackfill = (env: ArrivalEnv) =>
  env.WHOKNEW_SEEN_TTL_HOURS >= env.WHOKNEW_BACKFILL_HOURS;
