import { askJob } from '@/src/run/ask.ts';

export const dynamic = 'force-dynamic';

/** The steps of one note a visitor asked for, while it is written. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = askJob((await params).id);
  if (!job)
    return Response.json({ error: 'No such run, or it ended a while ago.' }, { status: 404 });
  return Response.json(job, { headers: { 'Cache-Control': 'no-store' } });
}
