import type { NewsTitles } from '@angler-movers/core';

/** The title shown first: Angler's English title, or the post's own, marked with its language. */
export function NewsHeadline({ titles }: { titles: NewsTitles }) {
  return <span lang={titles.original ? undefined : titles.lang}>{titles.title}</span>;
}

/**
 * The post's own title under Angler's English one: smaller, muted, marked with its language.
 * Nothing when the post has no English title from Angler or is in English.
 */
export function OriginalTitle({ titles }: { titles: NewsTitles }) {
  if (!titles.original) return null;
  return (
    <p className="mt-0.5 text-body font-normal text-app-muted">
      <span className="sr-only">Original title: </span>
      <span lang={titles.lang}>{titles.original}</span>
    </p>
  );
}
