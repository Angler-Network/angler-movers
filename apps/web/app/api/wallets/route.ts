import { loadConfig } from '@/src/core.ts';
import { json, rateLimited } from '@/src/lib/api/api.ts';
import { repeatBuyersReport } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

/** The repeat early buyers and the notes the list reads. It shows trades, not who owns a wallet. */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  return json(config, { report: await repeatBuyersReport(config) });
}
