import { json, rateLimited } from '@/src/api';
import { loadConfig } from '@/src/core';
import { loadGrades } from '@/src/grades';

export const dynamic = 'force-dynamic';

/** Every graded call of a move note, as stored. */
export async function GET(request: Request): Promise<Response> {
  const config = loadConfig();
  const limited = rateLimited(request, config);
  if (limited) return limited;
  return json(config, { grades: (await loadGrades(config)).grades });
}
