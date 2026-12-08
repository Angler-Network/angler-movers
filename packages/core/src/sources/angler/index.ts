import type { Config } from '../../config.ts';
import { createFixtureNewsSource } from './fixtures.ts';
import { createLiveNewsSource } from './live.ts';
import type { NewsSource } from './schema.ts';

export { type LiveOptions as NewsLiveOptions, NEWS_ENDPOINT } from './live.ts';
export { type RecordedNews, recordNews } from './record.ts';
export type { NewsItem, NewsSource } from './schema.ts';

export function createNewsSource(config: Config): NewsSource {
  if (config.demoMode) return createFixtureNewsSource(config.fixturesDir);
  if (!config.angler.apiKey) {
    console.warn('ANGLER_API_KEY is not set: live notes carry no news.');
  }
  return createLiveNewsSource({ ...config.angler, timeoutMs: config.httpTimeoutMs });
}
