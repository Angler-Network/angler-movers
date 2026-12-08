import { listFixtureIds, readFixture } from '../../fixtures.ts';
import type { ArrivedNews } from './arrived.ts';
import { apiNewsPageSchema, toNewsItems } from './schema.ts';

const DIR = 'angler';

/**
 * Every recorded item that mentions a coin, oldest first. A fixture holds no ingest time and no
 * `late` flag, so the items carry neither.
 */
export async function fixtureNewsFeed(root: string): Promise<ArrivedNews[]> {
  const byId = new Map<number, ArrivedNews>();
  for (const name of await listFixtureIds(root, DIR)) {
    const page = await readFixture(root, `${DIR}/${name}.json`, apiNewsPageSchema);
    for (const item of toNewsItems(page)) {
      if (item.coins.length === 0 || byId.has(item.id)) continue;
      byId.set(item.id, {
        id: item.id,
        title: item.title,
        url: item.url,
        publishedAt: item.publishedAt,
        coins: item.coins,
      });
    }
  }
  return [...byId.values()].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
}
