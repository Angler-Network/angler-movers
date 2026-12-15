import { loadConfig } from '@/src/core.ts';
import { suggest } from '@/src/markets/token-suggest.ts';

export const dynamic = 'force-dynamic';

/** The suggestions under the token field while a visitor types: a list of tokens, each with the address it opens. */
export async function GET(request: Request): Promise<Response> {
  const text = new URL(request.url).searchParams.get('q') ?? '';
  return Response.json(await suggest(loadConfig(), text));
}
