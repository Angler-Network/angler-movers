import { createNoteStore, loadConfig } from '@/src/core.ts';
import { rateLimited } from '@/src/lib/api/api.ts';
import { answerMcpHttp, createReadOnlyMcpServer } from '@/src/lib/api/mcp.ts';
import { getNote, listNotes } from '@/src/notes/notes.ts';

export const dynamic = 'force-dynamic';

/**
 * The read-only MCP tools over Streamable HTTP, stateless. Every tool reads the stored notes only:
 * a request never calls CoinGecko, Angler, Solana or the model. One address is limited as the JSON
 * routes are.
 */
async function answer(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  // The move notes the pages show: in demo mode, the recorded ones.
  const moves = {
    list: () => listNotes(config),
    get: (id: string) => getNote(config, id),
    olderCount: () => createNoteStore(config).olderCount(),
  };
  const response = await answerMcpHttp(
    request,
    createReadOnlyMcpServer(config, moves, console.warn),
  );
  response.headers.set('Access-Control-Allow-Origin', '*');
  return response;
}

export const GET = answer;
export const POST = answer;
export const DELETE = answer;
