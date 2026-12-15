import type { Config } from '@angler-movers/core';
import { z } from 'zod';
import { MS_PER_SEC } from './time.ts';

const repoSchema = z.object({ stargazers_count: z.number().int().min(0) });

type State = { stars?: number | undefined; at: number; asking?: Promise<void> | undefined };

// One copy for the whole process: every page bundle has its own copy of this module.
const STATE_KEY = Symbol.for('angler-movers.github-stars');
const shared = globalThis as Record<symbol, State | undefined>;
const state: State = shared[STATE_KEY] ?? { at: 0 };
shared[STATE_KEY] = state;

async function ask(repo: Config['site']['repo'], fetcher: typeof fetch): Promise<number> {
  const response = await fetcher(repo.apiUrl, {
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(repo.timeoutMs),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return repoSchema.parse(await response.json()).stargazers_count;
}

/**
 * The star count of the repository, asked of GitHub at most once in `starsCacheSec`, failed asks
 * included: GitHub allows 60 calls an hour without a token. A failed ask keeps the last count, and
 * with none it is undefined: the button then shows no number, never a wrong one.
 */
export async function githubStars(
  repo: Config['site']['repo'],
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<number | undefined> {
  if (now() - state.at >= repo.starsCacheSec * MS_PER_SEC && !state.asking) {
    state.asking = ask(repo, fetcher)
      .then(
        (stars) => {
          state.stars = stars;
        },
        (error: unknown) => console.warn(`The GitHub star count was not read: ${String(error)}`),
      )
      .finally(() => {
        state.at = now();
        state.asking = undefined;
      });
  }
  await state.asking;
  return state.stars;
}

/** Forgets the kept count: tests only. */
export function resetGithubStars(): void {
  state.stars = undefined;
  state.at = 0;
  state.asking = undefined;
}
