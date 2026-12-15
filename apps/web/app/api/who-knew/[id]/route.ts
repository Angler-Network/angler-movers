import { loadConfig, whoKnewView } from '@/src/core.ts';
import { baseOf, json, notFoundJson, rateLimited } from '@/src/lib/api/api.ts';
import { getWhoKnew } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

/** One Who knew note with its verdict, its page and every stored item with its source. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const { id } = await params;
  const note = await getWhoKnew(config, id);
  if (!note)
    return notFoundJson(config, `No Who knew note with id ${id}. GET /api/who-knew lists them.`);
  return json(config, {
    ...whoKnewView(note, config, baseOf(request, config)),
    self: `/api/who-knew/${note.id}`,
  });
}
