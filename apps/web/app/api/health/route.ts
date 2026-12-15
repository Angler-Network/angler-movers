import { loadConfig, pausedParts, readStatus } from '@/src/core.ts';

export const dynamic = 'force-dynamic';

/**
 * For the deploy check and the status strip: the server answers (HTTP 200 while the web view works),
 * the commit its image was built from, when the watchers last finished a pass and what each service
 * last did, and what the Who knew watcher read, skipped and wrote in the last hours. `degraded` when a service is failing or the watchers stopped. Times and states only:
 * never a key, a URL or an error body.
 */
export async function GET(): Promise<Response> {
  const config = loadConfig();
  const status = await readStatus(config);
  const degraded = !config.demoMode && (!status.running || pausedParts(status).length > 0);
  return Response.json({
    status: degraded ? 'degraded' : 'ok',
    commit: config.commit,
    demo: config.demoMode,
    lastCheckAt: status.lastCheckAt ?? null,
    watchers: status.running ? 'running' : 'stopped',
    dependencies: status.services,
    whoKnew: status.whoKnew,
  });
}
