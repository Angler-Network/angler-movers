import Link from 'next/link';

/** The link under a paged list: the next page of rows, with how many are left. */
export function ShowMore({
  href,
  remaining,
  size,
}: {
  href: string;
  remaining: number;
  size: number;
}) {
  if (remaining <= 0) return null;
  return (
    <p data-hide-when-empty className="mt-4 text-center text-body">
      <Link href={href} className="font-medium underline">
        Show {Math.min(size, remaining)} more
      </Link>{' '}
      <span className="text-app-muted">({remaining} older not shown)</span>
    </p>
  );
}
