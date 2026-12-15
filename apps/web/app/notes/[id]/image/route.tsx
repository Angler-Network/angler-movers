import { shareImage } from '@/components/note/share/share-image.tsx';
import { loadConfig } from '@/src/core.ts';
import { getNote } from '@/src/notes/notes.ts';
import { moveShare } from '@/src/notes/share/note-share.ts';

export const dynamic = 'force-dynamic';

/** The picture a chat shows for a link to a move note: the token, the change and period, the cause label and the figures. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = loadConfig();
  const note = await getNote(config, (await params).id);
  if (!note) return new Response('This note does not exist.', { status: 404 });
  return shareImage(note.move.token.symbol, moveShare(note, config));
}
