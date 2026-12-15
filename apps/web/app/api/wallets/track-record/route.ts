import { loadConfig, walletTrackPage, walletTrackQuerySchema } from '@/src/core.ts';
import { baseOf, json, nextOf, parsedQuery, rateLimited } from '@/src/lib/api/api.ts';
import { walletTrackReport } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

/**
 * Wallets that were a top net buyer before the publication of news, with in how many notes the pool
 * price rose in the hour after. It shows what the trades hold, not who owns a wallet or why it bought.
 */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const query = parsedQuery(request, config, walletTrackQuerySchema);
  if ('response' in query) return query.response;
  const page = walletTrackPage(
    await walletTrackReport(config),
    query.data,
    config.whoKnew.trackMinNotes,
    baseOf(request, config),
  );
  const next = nextOf(request, page.nextOffset);
  return json(config, { ...page, ...(next && { next }) });
}
