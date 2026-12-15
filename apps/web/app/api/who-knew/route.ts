import { loadConfig, queryWhoKnew, whoKnewQuerySchema } from '@/src/core.ts';
import { baseOf, json, nextOf, parsedQuery, rateLimited } from '@/src/lib/api/api.ts';
import { listWhoKnew } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

/** The Who knew notes of a query, ranked or newest first, each with its verdict and page. */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const query = parsedQuery(request, config, whoKnewQuerySchema);
  if ('response' in query) return query.response;
  const page = queryWhoKnew(await listWhoKnew(config), query.data, config, baseOf(request, config));
  const next = nextOf(request, page.nextOffset);
  return json(config, {
    ...page,
    notes: page.notes.map((note) => ({ ...note, self: `/api/who-knew/${note.id}` })),
    ...(next && { next }),
  });
}
