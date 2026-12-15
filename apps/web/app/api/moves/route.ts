import { loadConfig, moveSummary, pageQuerySchema } from '@/src/core.ts';
import { baseOf, json, nextOf, parsedQuery, rateLimited } from '@/src/lib/api/api.ts';
import { listNotes } from '@/src/notes/notes.ts';

export const dynamic = 'force-dynamic';

/** The move notes, newest first, each with its headline and page. */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const query = parsedQuery(request, config, pageQuerySchema);
  if ('response' in query) return query.response;
  const { limit, offset } = query.data;
  const notes = await listNotes(config);
  const end = offset + limit;
  const nextOffset = end < notes.length ? end : undefined;
  const next = nextOf(request, nextOffset);
  const base = baseOf(request, config);
  return json(config, {
    notes: notes
      .slice(offset, end)
      .map((note) => ({ ...moveSummary(note, base), self: `/api/moves/${note.id}` })),
    total: notes.length,
    ...(nextOffset !== undefined && { nextOffset }),
    ...(next && { next }),
  });
}
