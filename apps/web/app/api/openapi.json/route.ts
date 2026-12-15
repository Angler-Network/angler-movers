import { loadConfig, openApi } from '@/src/core.ts';
import { json } from '@/src/lib/api/api.ts';

export const dynamic = 'force-dynamic';

/** The OpenAPI 3.1 document of the JSON routes, built from the schemas they answer with. */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  return json(config, openApi(config.noteBaseUrl ?? new URL(request.url).origin, config.commit));
}
