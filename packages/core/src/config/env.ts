import { z } from 'zod';
import { alertsEnvShape } from '../alerts/config.ts';
import {
  arrivalEnvShape,
  reconnectRangeHolds,
  seenOutlivesBackfill,
  seenOutlivesPoll,
} from '../arrival/env.ts';
import { backtestEnvShape } from '../backtest/config.ts';
import { detectorEnvShape } from '../detect/config.ts';
import { earlyEnvShape } from '../early-active/config.ts';
import { evidenceEnvShape } from '../evidence/config.ts';
import { silentEnvShape } from '../evidence/silent/config.ts';
import { gradeEnvShape } from '../grade/config.ts';
import { backtestModelEnvShape } from '../grade/model/config.ts';
import { llmEnvShape } from '../note/llm/config.ts';
import { recorderEnvShape } from '../recorder/config.ts';
import { runEnvShape } from '../run-log/config.ts';
import { anglerEnvShape } from '../sources/angler/config.ts';
import { coingeckoEnvShape } from '../sources/coingecko/config.ts';
import { solanaEnvShape } from '../sources/solana/config.ts';
import { statusEnvShape } from '../status/config.ts';
import { prenewsEnvShape } from '../trades-before-news/config.ts';
import { spanHoldsBaselineAndDelay, whoKnewEnvShape } from '../whoknew/config.ts';
import { channelsEnvShape } from './channels-config.ts';
import { httpEnvShape, runtimeEnvShape } from './runtime-config.ts';
import { siteEnvShape } from './site-config.ts';
import { webEnvShape } from './web-config.ts';

export const envSchema = z
  .object({
    ...arrivalEnvShape,
    ...runtimeEnvShape,
    ...coingeckoEnvShape,
    ...anglerEnvShape,
    ...evidenceEnvShape,
    ...llmEnvShape,
    ...webEnvShape,
    ...channelsEnvShape,
    ...httpEnvShape,
    ...runEnvShape,
    ...detectorEnvShape,
    ...recorderEnvShape,
    ...prenewsEnvShape,
    ...silentEnvShape,
    ...whoKnewEnvShape,
    ...earlyEnvShape,
    ...alertsEnvShape,
    ...siteEnvShape,
    ...gradeEnvShape,
    ...backtestEnvShape,
    ...backtestModelEnvShape,
    ...solanaEnvShape,
    ...statusEnvShape,
  })
  .refine(seenOutlivesPoll, {
    path: ['WHOKNEW_SEEN_TTL_HOURS'],
    message: 'must cover WHOKNEW_POLL_LOOKBACK_SEC',
  })
  .refine(seenOutlivesBackfill, {
    path: ['WHOKNEW_SEEN_TTL_HOURS'],
    message: 'must cover WHOKNEW_BACKFILL_HOURS',
  })
  .refine(reconnectRangeHolds, {
    path: ['WHOKNEW_RECONNECT_MAX_MS'],
    message: 'must not be below WHOKNEW_RECONNECT_MIN_MS',
  })
  .refine(spanHoldsBaselineAndDelay, {
    path: ['PRENEWS_BUFFER_SPAN_SEC'],
    message:
      'must hold the window and the baseline before it, and the longer of the wait before a note (WHOKNEW_ANALYSIS_DELAY_SEC) and the price-after horizon (WHOKNEW_AFTER_HORIZON_SEC)',
  })
  .refine((env) => env.BACKTEST_SIZE_FLAT_PCT < env.BACKTEST_SIZE_LARGE_PCT, {
    path: ['BACKTEST_SIZE_LARGE_PCT'],
    message: 'must be above BACKTEST_SIZE_FLAT_PCT',
  });

export type Env = z.infer<typeof envSchema>;
