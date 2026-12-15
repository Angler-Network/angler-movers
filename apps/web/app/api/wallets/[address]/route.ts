import { loadConfig, walletTrackView } from '@/src/core.ts';
import { baseOf, json, notFoundJson, rateLimited } from '@/src/lib/api/api.ts';
import { walletTrackReport } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

/** The track record of one wallet and each note it counts. It shows what the trades hold, not who owns the wallet. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ address: string }> },
): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  const { address } = await params;
  const track = (await walletTrackReport(config)).wallets.find((w) => w.wallet === address);
  if (!track)
    return notFoundJson(
      config,
      `No stored note lists ${address} as a top net buyer before the news. GET /api/wallets/track-record lists the wallets.`,
    );
  return json(config, walletTrackView(track, baseOf(request, config)));
}
