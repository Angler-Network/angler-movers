/** Labels of the silent-section items. The section finds its items by kind and label. */
export const LABELS = {
  newsWindow: 'Window checked in the Angler feed',
  newsCount: 'Angler items for the token in that window',
  newsLeftOut: 'Angler items tagged with the token that only mention it, in the window of the move',
  feedRead: 'Angler feed was read for this move',
  feedUnreadReason: 'Why the Angler feed was not read for this move',
  poolCreated: 'Time a new pool of the token was created',
  poolReserve: 'Reserve of the new pool of the token',
  largeThreshold: 'Smallest trade counted as large',
  largeCount: 'Large trades in the window of the move',
  largeBuyCount: 'Large buy trades in the window of the move',
  largeSellCount: 'Large sell trades in the window of the move',
  largeBuyUsd: 'Value of the large buy trades in the window of the move',
  largeSellUsd: 'Value of the large sell trades in the window of the move',
  largeFirst: 'First large trade in the window of the move',
  largeLast: 'Last large trade in the window of the move',
  largeCovers: 'Large-trades data covers the whole window of the move',
  holdersCount: 'Number of top holders of the token',
  holdersShare: 'Share of the supply held by the top holders together',
} as const;

/** The kinds the section reports itself: the model does not see them. */
export const SECTION_KINDS: readonly string[] = [
  'news_check',
  'new_pool',
  'large_trades',
  'holder_concentration',
];
