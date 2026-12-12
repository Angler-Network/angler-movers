import Link from 'next/link';
import { ORDERS, SHOWS, viewHref, type WhoKnewView } from '@/src/who-knew-view';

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
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Link
          key={option.key}
          href={href(option.key)}
          aria-current={option.key === current ? 'true' : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-body ${
            option.key === current
              ? 'border-app-accent text-app-ink'
              : 'border-app-hairline-strong text-app-muted'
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
    <div className="mb-3 space-y-2">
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
