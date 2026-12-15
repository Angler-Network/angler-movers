import { listFixtureIds, readFixture } from '../../util/files/fixtures.ts';
import type { ArrivedNews } from './arrived.ts';
import { fromApiItem } from './arrived.ts';
import { apiNewsPageSchema } from './schema.ts';

const DIR = 'angler';

/**
 * Every recorded item that mentions a coin, oldest first. A fixture holds no ingest time and no
 * `late` flag, so the items carry neither.
 */
export async function fixtureNewsFeed(root: string): Promise<ArrivedNews[]> {
  const byId = new Map<number, ArrivedNews>();
  for (const name of await listFixtureIds(root, DIR)) {
    const page = await readFixture(root, `${DIR}/${name}.json`, apiNewsPageSchema);
    for (const item of page.items) {
      const news = fromApiItem(item);
      if (!news || news.coins.length === 0 || byId.has(news.id)) continue;
      byId.set(news.id, news);
    }
  }
  return [...byId.values()].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
}
