/** The kinds of item that is not an event: nobody can trade "before" it. */
export type TitleKind = 'price alert or market recap' | 'explainer' | 'promotion';

export interface TitleRule {
  kind: TitleKind;
  pattern: RegExp;
}

/** The first rule the English title matches. Angler has no field for the kind of an item, so the title is all there is to read. */
export function titleKind(title: string, rules: readonly TitleRule[]): TitleKind | undefined {
  return rules.find(({ pattern }) => pattern.test(title))?.kind;
}

/**
 * A title is one story when its letters and digits are the same, whatever the case, the marks or
 * the emoji around it.
 */
export const storyTitle = (title: string): string =>
  title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The link without its query and fragment: two sources of one article often differ there only. */
export function storyUrl(url: string): string {
  try {
    const { host, pathname } = new URL(url);
    return `${host}${pathname.replace(/\/+$/, '')}`;
  } catch {
    return url;
  }
}

const storyKey = (kind: 'title' | 'url', mint: string, value: string) =>
  `story:${kind}:${mint}:${value}`;

/** The seen-store keys under which an event is remembered, so a second item of the same story is found. */
export const storyKeys = (mint: string, news: { title: string; url: string }) => ({
  title: storyKey('title', mint, storyTitle(news.title)),
  url: storyKey('url', mint, storyUrl(news.url)),
});
