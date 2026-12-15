import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../core.ts';
import { githubStars, resetGithubStars } from './github-stars.ts';

const { repo } = loadConfig({ NODE_ENV: 'test', DEMO_MODE: 'true' }).site;
const HOUR = 3_600_000;

afterEach(() => {
  resetGithubStars();
  vi.restoreAllMocks();
});

const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('githubStars', () => {
  it('asks GitHub once an hour and keeps the count', async () => {
    const fetcher = answer({ stargazers_count: 42 });
    expect(await githubStars(repo, fetcher, () => 0 + HOUR)).toBe(42);
    expect(await githubStars(repo, fetcher, () => HOUR + HOUR / 2)).toBe(42);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(repo.apiUrl, expect.anything());
  });

  it('has no count when GitHub fails, never a zero, and keeps the last count after', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await githubStars(repo, answer({ message: 'rate limited' }, 403), () => HOUR)).toBe(
      undefined,
    );
    resetGithubStars();
    await githubStars(repo, answer({ stargazers_count: 7 }), () => HOUR);
    expect(await githubStars(repo, answer({ nope: 1 }), () => 3 * HOUR)).toBe(7);
  });
});
