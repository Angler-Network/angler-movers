import { z } from 'zod';

const link = z.object({ name: z.string().min(1), url: z.url() });

/** "Name=url,Name=url": the order is the order the foot of the page lists them in. */
const links = z.string().transform((value, ctx) =>
  value.split(',').flatMap((pair) => {
    const at = pair.indexOf('=');
    const parsed = link.safeParse({
      name: pair.slice(0, at).trim(),
      url: pair.slice(at + 1).trim(),
    });
    if (at > 0 && parsed.success) return [parsed.data];
    ctx.addIssue({ code: 'custom', message: `"${pair}" is not Name=url` });
    return [];
  }),
);

/** Env variables of the frame every page shares: the repository button and the foot of the page. */
export const siteEnvShape = {
  // The public repository: the top bar shows its stars, the foot of the page links it.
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
  WEB_ANGLER_NEWS_URL: z.url().default('https://news.angler.network'),
  // The products of the Angler family the foot of the page lists, this one included.
  WEB_FAMILY_LINKS: links.default([
    { name: 'Angler Movers', url: 'https://movers.angler.network' },
    { name: 'Angler Fills', url: 'https://fills.angler.network' },
    { name: 'Angler Pocket', url: 'https://pocket.angler.network' },
  ]),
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
    anglerNewsUrl: env.WEB_ANGLER_NEWS_URL,
    family: env.WEB_FAMILY_LINKS,
    demoVideoUrl: env.DEMO_VIDEO_URL,
  } as const;
}
