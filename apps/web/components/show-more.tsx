import Link from 'next/link';

/** The link under a paged list: the next page of rows, with how many are left. */
export function ShowMore({
  href,
  remaining,
  size,
  hidden = 'older not shown',
}: {
  href: string;
  remaining: number;
  size: number;
  /** What follows the count of rows left. */
  hidden?: string;
}) {
  if (remaining <= 0) return null;
  return (
    <p data-hide-when-empty className="mt-4 text-center text-body">
      <Link href={href} className="font-medium underline">
        Show {Math.min(size, remaining)} more
      </Link>{' '}
      <span className="text-app-muted">
        ({remaining} {hidden})
      </span>
    </p>
  );
}
