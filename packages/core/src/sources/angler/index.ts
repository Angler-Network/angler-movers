import type { Config } from '../../config/config.ts';
import { createFixtureNewsSource } from './fixtures.ts';
import { createLiveNewsSource } from './live.ts';
import type { NewsSource } from './schema.ts';

export type { ArrivedNews } from './arrived.ts';
export { fromApiItem, fromEnrichedMessage } from './arrived.ts';
export { fetchNewsItem, fetchRecentNews } from './feed.ts';
export { fixtureNewsFeed } from './fixtures-feed.ts';
export { NEWS_ENDPOINT, NewsNotReadError, type NewsRequest, newsRequest } from './live.ts';
export { recordNews } from './record.ts';
export type { NewsEntity, NewsFeed, NewsItem, NewsSource, NewsText } from './schema.ts';
export { type ConnectOptions, enrichedChannels, mintTicket, type Ticket } from './ticket.ts';

export function createNewsSource(config: Config): NewsSource {
  if (config.demoMode) return createFixtureNewsSource(config.fixturesDir);
  return createLiveNewsSource({ ...config.angler, timeoutMs: config.httpTimeoutMs });
}
