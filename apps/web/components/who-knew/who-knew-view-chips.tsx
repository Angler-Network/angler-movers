import Link from 'next/link';
import { ORDERS, SHOWS, viewHref, type WhoKnewView } from '@/src/who-knew/who-knew-view.ts';

function Group<T extends string>({
  label,
  options,
  current,
  href,
}: {
  label: string;
  options: readonly { key: T; label: string }[];
  current: T;
  href: (key: T) => string;
}) {
  return (
    <nav
      aria-label={label}
      className="inline-flex max-w-full flex-wrap gap-1 rounded-control bg-app-chip p-[3px]"
    >
      {options.map((option) => (
        <Link
          key={option.key}
          href={href(option.key)}
          aria-current={option.key === current ? 'true' : undefined}
          className={`inline-flex min-h-10 items-center rounded-chip px-3 text-body transition-colors duration-150 ${
            option.key === current
              ? 'bg-app-selected font-medium text-app-ink'
              : 'text-app-muted hover:text-app-ink'
          }`}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

/** The order and the filter of the Who knew list, as links: the view is in the address. */
export function WhoKnewViewChips({ view }: { view: WhoKnewView }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      <Group
        label="Order the notes"
        options={ORDERS}
        current={view.order}
        href={(order) => viewHref({ ...view, order })}
      />
      <Group
        label="Show"
        options={SHOWS}
        current={view.show}
        href={(show) => viewHref({ ...view, show })}
      />
    </div>
  );
}
