import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { FixtureMissingError, fixturesRoot, readFixture } from '../../util/files/fixtures.ts';
import { fetchJson } from '../../util/net/http.ts';
import { utcTime } from './arrived.ts';
import { bearer, NEWS_ENDPOINT, routeUrl } from './live.ts';
import { retryOnce } from './retry.ts';

/** The route as a source cites it: the id stays a placeholder, as for `GET /v1/news/{id}`. */
export const RELATED_ENDPOINT = `${NEWS_ENDPOINT}/{id}/related`;

/** An item Angler groups with another as the same story: a duplicate or a confirmation from another source. */
export const relatedItemSchema = z.object({
  id: z.number().int(),
  title: z.string().optional(),
  url: z.string().optional(),
  published_at: utcTime,
  ingested_at: utcTime.optional(),
  source_id: z.number().int().nullish(),
  canonical_id: z.number().int().nullish(),
  is_unique: z.boolean().optional(),
});
export type RelatedItem = z.infer<typeof relatedItemSchema>;

/** Response of `GET /v1/news/{id}/related`. Like the news route, it may send `items: null` for none. */
export const relatedPageSchema = z.object({
  items: z
    .array(relatedItemSchema)
    .nullable()
    .transform((items) => items ?? []),
});

export interface RelatedSource {
  /** The items of the same story as news `id`. Undefined when they cannot be read here (no key, no recording); throws when a read fails. */
  related(id: number): Promise<RelatedItem[] | undefined>;
}

/** Where the recording of one item's related stories is, under the fixtures root. */
export const relatedFixturePath = (id: number) => join('angler', 'related', `${id}.json`);

export function fetchRelated(
  {
    baseUrl,
    apiKey,
    timeoutMs,
  }: { baseUrl: string; apiKey: string | undefined; timeoutMs: number },
  id: number,
): Promise<RelatedItem[]> {
  const url = routeUrl(baseUrl, `${NEWS_ENDPOINT}/${id}/related`).toString();
  return fetchJson(url, relatedPageSchema, RELATED_ENDPOINT, 'angler', timeoutMs, {
    headers: bearer(apiKey),
  }).then((page) => page.items);
}

export function createRelatedSource(config: Config): RelatedSource {
  if (config.demoMode) {
    const root = fixturesRoot(config);
    return {
      async related(id) {
        try {
          return (await readFixture(root, relatedFixturePath(id), relatedPageSchema)).items;
        } catch (error) {
          if (error instanceof FixtureMissingError) return undefined;
          throw error;
        }
      },
    };
  }
  const { baseUrl, apiKey, retryDelayMs } = config.angler;
  const options = { baseUrl, apiKey, timeoutMs: config.httpTimeoutMs };
  return {
    async related(id) {
      if (!apiKey) return undefined;
      return retryOnce(() => fetchRelated(options, id), retryDelayMs);
    },
  };
}
