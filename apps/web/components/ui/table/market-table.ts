/**
 * The classes of the markets table of Angler Trade: a card that scrolls, a sticky 11 px header in faint sentence
 * case, 48 px rows with a hairline between them, figures right-aligned and tabular, the first column the token.
 */
export const marketTable = {
  frame: 'surface-card overflow-hidden rounded-2xl',
  header: 'flex flex-wrap items-center gap-3 border-b border-app-hairline px-4 py-3',
  title: 'text-[16px] font-semibold text-app-ink',
  subtitle: 'text-[12px] text-app-muted',
  // Relative, so the absolutely placed screen-reader text of a cell is clipped by the scroll box, not by the page.
  scroll: 'relative overflow-x-auto',
  table: 'w-full text-[12px] tabular-nums',
  head: 'sticky top-0 z-10 bg-app-card',
  th: 'px-3 py-2 text-right text-[11px] font-normal text-app-faint first:text-left',
  thLeft: 'px-3 py-2 text-left text-[11px] font-normal text-app-faint',
  row: 'accent-row h-12 whitespace-nowrap border-t border-app-hairline',
  td: 'px-3 py-1.5 text-right',
  tdLeft: 'px-3 py-1.5 text-left',
  muted: 'text-app-muted',
  missing: 'text-app-faint',
} as const;
