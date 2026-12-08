import { loadConfig } from '@/src/core';

export const dynamic = 'force-dynamic';

/** For the deploy check: the server answers, and the commit its image was built from. */
export function GET(): Response {
  return Response.json({ status: 'ok', commit: loadConfig().commit });
}
