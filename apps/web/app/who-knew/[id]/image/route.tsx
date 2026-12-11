import { loadConfig } from '@/src/core';
import { whoKnewShare } from '@/src/note-share';
import { shareImage } from '@/src/share-image';
import { getWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

/** The picture a chat shows for a link to a Who knew note: the token, the verdict, the figures and the flow around the news. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const config = loadConfig();
  const note = await getWhoKnew(config, (await params).id);
  if (!note) return new Response('This note does not exist.', { status: 404 });
  const { chart } = note;
  return shareImage(
    note.token.symbol,
    whoKnewShare(note, config),
    chart && { buy: chart.buy, sell: chart.sell },
  );
}
