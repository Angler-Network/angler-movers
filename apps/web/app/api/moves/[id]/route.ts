import { loadConfig, moveView } from '@/src/core.ts';
import { baseOf, json, notFoundJson, rateLimited } from '@/src/lib/api/api.ts';
import { getNote } from '@/src/notes/notes.ts';

export const dynamic = 'force-dynamic';

/** One move note with its page and every stored item with its source. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const { id } = await params;
  const note = await getNote(config, id);
  if (!note) return notFoundJson(config, `No move note with id ${id}. GET /api/moves lists them.`);
  return json(config, {
    ...moveView(note, baseOf(request, config), config),
    self: `/api/moves/${note.id}`,
  });
}
