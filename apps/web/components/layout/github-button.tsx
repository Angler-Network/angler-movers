import { connection } from 'next/server';
import { Suspense } from 'react';
import { loadConfig } from '@/src/core.ts';
import { githubStars } from '@/src/lib/cache/github-stars.ts';

// The GitHub mark (Octicons, MIT), as GitHub asks the mark to be shown: one colour, unaltered.
export const GITHUB_MARK =
  'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z';

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export async function Stars({ repo }: { repo: ReturnType<typeof loadConfig>['site']['repo'] }) {
  // Read per request: a page built once would keep the count of the build.
  await connection();
  const stars = await githubStars(repo);
  // No count to show yet: a zero reads as a broken button, so the button says only "GitHub".
  if (!stars) return null;
  return (
    <span className="border-l border-app-hairline pl-1.5 tabular-nums">
      <span className="sr-only">, stars: </span>
      {COMPACT.format(stars)}
    </span>
  );
}

/**
 * The public repository, with its star count once GitHub has answered; without it, no number. A
 * phone narrower than 375 px has no room for it in the top bar: the foot of the page has it.
 */
export function GithubButton() {
  const { repo } = loadConfig().site;
  return (
    <a
      href={repo.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${repo.name} on GitHub`}
      className="inline-flex h-11 items-center max-[374px]:hidden gap-1.5 rounded-control border border-app-hairline px-2.5 text-label font-medium text-app-muted transition-colors hover:bg-app-card/60 hover:text-app-ink sm:order-last sm:h-9"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4">
        <path d={GITHUB_MARK} fill="currentColor" />
      </svg>
      <span className="sr-only md:not-sr-only">GitHub</span>
      <Suspense fallback={null}>
        <Stars repo={repo} />
      </Suspense>
    </a>
  );
}
