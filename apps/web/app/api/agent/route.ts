import { loadConfig } from '@/src/core.ts';
import { agentView } from '@/src/run/agent-run.ts';

export const dynamic = 'force-dynamic';

/** The steps of the move watcher now, and its last runs. Reads one file of the data folder. */
export async function GET(): Promise<Response> {
  const config = loadConfig();
  return Response.json(await agentView(config), {
    headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
  });
}
