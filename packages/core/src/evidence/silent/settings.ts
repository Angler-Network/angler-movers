import type { Config } from '../../config/config.ts';
import { seriesRules } from '../../trades-before-news/polling/poll.ts';
import { MS_PER_SEC } from '../../util/time.ts';

/** What the silent collector needs from the config, in one place so a caller passes one value. */
export function silentSettings(config: Config) {
  return {
    newsWindowMs: config.silent.newsWindowSec * MS_PER_SEC,
    newPoolMaxAgeMs: config.silent.newPoolMaxAgeSec * MS_PER_SEC,
    largeTradesMin: config.silent.largeTradesMin,
    newPoolMinReserveUsd: config.silent.newPoolMinReserveUsd,
    largeTradeUsd: config.prenews.largeTradeUsd,
    indexLagMs: config.prenews.indexLagSec * MS_PER_SEC,
    rules: seriesRules(config),
    demoMode: config.demoMode,
    news: {
      baseUrl: config.angler.baseUrl,
      newsLimit: config.angler.newsLimit,
      newsPageUrl: config.angler.newsPageUrl,
    },
  } as const;
}
export type SilentSettings = ReturnType<typeof silentSettings>;
