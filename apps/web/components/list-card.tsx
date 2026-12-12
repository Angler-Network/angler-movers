import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SURFACE } from '@/components/card';

/** The surface of a list of rows. */
export function ListCard({ children }: { children: ReactNode }) {
  return <ul className={`overflow-hidden ${SURFACE}`}>{children}</ul>;
}

const ROW = 'flex gap-2 px-3 py-(--news-padding) sm:gap-3 sm:px-4';

/**
 * One row of a list: avatar, the heading (symbol), the badges, the time and the lines below. On a
 * wide screen the heading, the badges and the time are one row; on a narrow one the badges are one
 * wrapping row under the heading and the time is a line of its own, in the column of the headline.
 * With an `href` the whole row is a link with a chevron.
 */
export function NoteRow({
  href,
  mint,
  search,
  avatar,
  heading,
  badges,
  time,
  children,
}: {
  href?: string;
  /** The token the row is about: a list can put the rows of the tokens a visitor follows first. */
  mint?: string;
  /** The text a filter field matches: the token's symbol, name and mint, in lower case. */
  search?: string;
  avatar: ReactNode;
  heading: ReactNode;
  badges?: ReactNode;
  time?: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {heading}
          {badges && (
            <div className="flex basis-full flex-wrap items-center gap-1.5 sm:basis-auto">
              {badges}
            </div>
          )}
          {time && (
            <div className="basis-full text-label tabular-nums text-app-muted sm:ml-auto sm:basis-auto sm:shrink-0">
              {time}
            </div>
          )}
        </div>
        {children}
      </div>
    </>
  );
  return (
    <li
      data-mint={mint}
      data-search={search}
      className="border-b border-app-hairline last:border-b-0"
    >
      {href ? (
        <Link href={href} className={`${ROW} items-center hover:bg-app-chip`}>
          {body}
          <ChevronRight className="size-4 shrink-0 text-app-faint" aria-hidden />
        </Link>
      ) : (
        <div className={ROW}>{body}</div>
      )}
    </li>
  );
}
