import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMissingFile } from '../../util/files/fs-error.ts';
import { SchemaError } from '../../util/net/http.ts';
import { newsFixtureFile } from './fixture-name.ts';
import {
  type ApiNewsPage,
  apiNewsPageSchema,
  type NewsFeed,
  type NewsItem,
  type NewsSource,
  toNewsFeed,
  toNewsItems,
} from './schema.ts';

const DEFAULT_DIR = fileURLToPath(new URL('../../../fixtures/angler', import.meta.url));

/** The recorded page of the coin; a coin with no recorded file has an empty page. */
async function readPage(dir: string, symbol: string): Promise<ApiNewsPage> {
  const name = newsFixtureFile(symbol);
  if (!name) return { items: [] };
  let raw: string;
  try {
    raw = await readFile(join(dir, name), 'utf8');
  } catch (error) {
    if (isMissingFile(error)) return { items: [] };
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new SchemaError(`Angler fixture ${symbol} is not valid JSON`);
  }
  const parsed = apiNewsPageSchema.safeParse(json);
  if (!parsed.success) {
    throw new SchemaError(`Invalid Angler fixture ${symbol}: ${parsed.error.message}`);
  }
  return parsed.data;
}

/** Serves the recorded page for the coin, whatever the window: demo mode replays one fixed day. */
export function createFixtureNewsSource(fixturesRoot?: string): NewsSource {
  const dir = fixturesRoot ? join(fixturesRoot, 'angler') : DEFAULT_DIR;
  return {
    async newsForCoin(symbol: string): Promise<NewsItem[]> {
      return toNewsItems(await readPage(dir, symbol));
    },
    async newsFeed(symbol: string): Promise<NewsFeed> {
      return toNewsFeed(await readPage(dir, symbol));
    },
    // A recording holds the page of a coin, not a text search: demo notes have no name match.
    async newsByName(): Promise<NewsItem[]> {
      return [];
    },
  };
}
