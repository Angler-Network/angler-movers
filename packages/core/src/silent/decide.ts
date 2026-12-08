/** What reading the Angler feed gave: the items it holds, or no reading at all. */
export type NewsCheck = { read: true; items: number } | { read: false };

/** Items published in the window, both ends included. The API filters by window, but a source that does not must not change the answer. */
export function itemsInWindow(published: readonly string[], from: Date, to: Date): number {
  return published.filter((time) => {
    const at = Date.parse(time);
    return at >= from.getTime() && at <= to.getTime();
  }).length;
}

/**
 * A move is silent only when the feed was read and holds no item for the token in the window. A
 * feed that failed or was not read says nothing about the news.
 */
export function isSilent(check: NewsCheck): boolean {
  return check.read && check.items === 0;
}
