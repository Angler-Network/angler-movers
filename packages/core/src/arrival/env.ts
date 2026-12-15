import { z } from 'zod';
import { csvList, secureUrl } from '../config/env-schema.ts';
import { SEC_PER_HOUR } from '../util/time.ts';
import type { TitleRule } from './subject/kind.ts';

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
  // A second item with the same title (letters and digits), or the same link, about the same token
  // within this many seconds of the first is the same story: it is merged into the first event.
  WHOKNEW_DUPLICATE_WINDOW_SEC: z.coerce.number().int().min(0).max(86_400).default(1_800),
  WHOKNEW_SEEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  // The status line and /api/health count what the watcher did in this many past hours (at most the seen TTL).
  WHOKNEW_ACTIVITY_HOURS: z.coerce.number().int().min(1).max(72).default(24),
  // The text where the coin's name or symbol must appear as a whole word for the coin to be the
  // subject of the news. `none` turns the rule off.
  WHOKNEW_SUBJECT_FIELDS: csvList('title,summary').pipe(
    z.array(z.enum(['title', 'summary', 'none'])),
  ),
});

const MOVE_WORD =
  '(?:up|down|fell|falls|rose|rises|gains?|drops?|dropped|surges?|surged|plunges?|plunged|jumps?|jumped|slumps?|climbs?|declines?|rallies|tumbles?|pumps?|dumps?)';
const PERCENT = '[+\\-−]?\\d+(?:\\.\\d+)?\\s?%';
const FRAME = '(?:\\d+\\s?(?:h|hr|hrs|hours?|d|days?)\\b|24-hour|daily|weekly|today)';

/**
 * What a title says of an item that is not an event. Angler gives no kind for an item (its fields
 * are the entities with a role, `importance_score` and `is_unique`), so these patterns are the
 * rule: a stated percent move over a period, a market update, an explainer, a promotion.
 */
const titleRules: readonly TitleRule[] = [
  {
    kind: 'price alert or market recap',
    pattern: new RegExp(`\\b${MOVE_WORD}\\b.{0,30}${PERCENT}.{0,40}${FRAME}`, 'i'),
  },
  {
    kind: 'price alert or market recap',
    pattern:
      /(?:daily|weekly)\s+(?:market\s+)?(?:update|recap|wrap|report)|market\s+(?:recap|wrap)|price\s+(?:analysis|prediction|today)|24\s?小时(?:上涨|下跌|涨|跌)|日报|早报|晚报/i,
  },
  {
    kind: 'explainer',
    pattern:
      /^(?:[\w.\- ]{1,20}:\s*)?(?:what\s+(?:is|are)|how\s+(?:to|does|do)|why\s+(?:is|are))\b|\bexplained\b|\bbeginner'?s?\s+guide\b/i,
  },
  {
    kind: 'promotion',
    pattern:
      /\b(?:airdrop|giveaway|trading\s+(?:competition|contest)|referral|promo(?:tion)?|earn\s+month|zero\s+loss|sponsored)\b|空投|奖励活动/i,
  },
];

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
    duplicateWindowSec: env.WHOKNEW_DUPLICATE_WINDOW_SEC,
    titleRules,
    seenFile: 'whoknew-seen.json',
    activityFile: 'whoknew-activity.json',
    activityHours: env.WHOKNEW_ACTIVITY_HOURS,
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
