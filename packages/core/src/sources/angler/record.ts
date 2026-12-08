import { newsFixtureFile } from './fixture-name.ts';
import { fetchNewsPage, type LiveOptions } from './live.ts';
import { type ApiNewsPage, toNewsItems } from './schema.ts';

export interface RecordedNews {
  /** Relative to the Angler fixtures directory. */
  path: string;
  json: ApiNewsPage;
  /** Items with a link a reader can open: the ones a note can cite. */
  citable: number;
}

/**
 * The news page the fixture source replays for one coin. A coin whose symbol cannot name a fixture
 * file gives undefined: demo mode could never find it. Call this on live options with a key.
 */
export async function recordNews(
  options: LiveOptions,
  symbol: string,
  from: Date,
  to: Date,
): Promise<RecordedNews | undefined> {
  const path = newsFixtureFile(symbol);
  if (!path) return undefined;
  const json = await fetchNewsPage(options, symbol, from, to);
  return { path, json, citable: toNewsItems(json).length };
}
