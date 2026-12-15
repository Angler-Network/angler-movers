import { loadConfig } from '../config/config.ts';
import type { Move } from '../data-model.ts';
import type { EvidenceSources } from '../evidence/collect/collect.ts';
import {
  createNewsSource,
  type NewsFeed,
  type NewsItem,
  type NewsText,
} from '../sources/angler/index.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { createChainSource } from '../sources/solana/index.ts';
import { fixturesRoot, listFixtureIds } from '../util/files/fixtures.ts';

/** Shared setup of the evidence tests: demo config, the fixture sources and one move per fixture token. */
export const demo = loadConfig({});
export const limits = demo.evidence;
export const AT = '2026-12-08T10:00:00.000Z';

export const sources: EvidenceSources = {
  coingecko: coingeckoSource(demo),
  chain: createChainSource(demo),
  news: createNewsSource(demo),
};

export async function fixtureMoves(window: Move['window'] = '24h'): Promise<Move[]> {
  const mints = await listFixtureIds(`${fixturesRoot(demo)}/coingecko`, 'tokens');
  if (mints.length === 0) throw new Error('no token fixtures');
  return Promise.all(
    mints.map(async (mint) => {
      const { symbol, name } = (await sources.coingecko.token(mint)).data.data.attributes;
      return {
        token: { symbol, name, mint },
        trigger: 'gainers_losers',
        changePct: 10,
        window,
        detectedAt: AT,
      };
    }),
  );
}

/** An item whose title names the coin, so the subject rule keeps it. */
export function aboutItem(symbol: string, publishedAt: string, id = 1): NewsItem {
  return {
    id,
    url: `https://news.example.com/${id}`,
    title: `${symbol} lists on a new exchange`,
    coins: [symbol],
    importanceScore: 50,
    publishedAt,
  };
}

/** A feed with these items and no more. */
export function feedOf(items: NewsItem[], unlinked: NewsText[] = []): NewsFeed {
  return {
    items,
    unlinked,
    published: [...items, ...unlinked].map((item) => item.publishedAt),
  };
}
