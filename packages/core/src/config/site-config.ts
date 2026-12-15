import { z } from 'zod';

/** Env variables of the frame every page shares: the repository button and the foot of the page. */
export const siteEnvShape = {
  // The public repository: the top bar and the foot of the page show its stars.
  WEB_REPO: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .default('Angler-Network/angler-movers'),
  GITHUB_URL: z.url().default('https://github.com'),
  GITHUB_API_URL: z.url().default('https://api.github.com'),
  // A web process asks GitHub for the star count at most once in this long; GitHub allows 60 calls an hour without a token.
  WEB_GITHUB_STARS_CACHE_SEC: z.coerce.number().int().min(60).max(86_400).default(3_600),
  // A slower answer is dropped: the button then shows no count.
  WEB_GITHUB_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(3_000),
  WEB_ANGLER_HOME_URL: z.url().default('https://www.angler.network'),
  // The demo video: the foot of the page links it only when it is set.
  DEMO_VIDEO_URL: z.url().optional(),
};

type SiteEnv = z.infer<z.ZodObject<typeof siteEnvShape>>;

export function buildSiteConfig(env: SiteEnv) {
  return {
    repo: {
      name: env.WEB_REPO,
      url: `${env.GITHUB_URL}/${env.WEB_REPO}`,
      apiUrl: `${env.GITHUB_API_URL}/repos/${env.WEB_REPO}`,
      starsCacheSec: env.WEB_GITHUB_STARS_CACHE_SEC,
      timeoutMs: env.WEB_GITHUB_TIMEOUT_MS,
    },
    anglerHomeUrl: env.WEB_ANGLER_HOME_URL,
    demoVideoUrl: env.DEMO_VIDEO_URL,
  } as const;
}
