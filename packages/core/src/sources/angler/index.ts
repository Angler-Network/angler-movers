import type { Config } from '../../config.ts';
import { createFixtureNewsSource } from './fixtures.ts';
import { createLiveNewsSource } from './live.ts';
import type { NewsSource } from './schema.ts';

export type { NewsItem, NewsSource } from './schema.ts';

export function createNewsSource(config: Config): NewsSource {
  return config.demoMode
    ? createFixtureNewsSource(config.fixturesDir)
    : createLiveNewsSource(config.angler);
}
