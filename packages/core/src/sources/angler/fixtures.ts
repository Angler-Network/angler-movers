import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SchemaError } from '../../http.ts';
import { apiNewsPageSchema, type NewsItem, type NewsSource, toNewsItems } from './schema.ts';

const DEFAULT_DIR = fileURLToPath(new URL('../../../fixtures/angler', import.meta.url));
const SYMBOL = /^[A-Za-z0-9]{1,16}$/;

/** Serves the recorded page for the coin, whatever the window: demo mode replays one fixed day. */
export function createFixtureNewsSource(fixturesRoot?: string): NewsSource {
  const dir = fixturesRoot ? join(fixturesRoot, 'angler') : DEFAULT_DIR;
  return {
    async newsForCoin(symbol: string): Promise<NewsItem[]> {
      if (!SYMBOL.test(symbol)) return [];
      const file = join(dir, `${symbol.toUpperCase()}.json`);
      let raw: string;
      try {
        raw = await readFile(file, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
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
      return toNewsItems(parsed.data);
    },
  };
}
