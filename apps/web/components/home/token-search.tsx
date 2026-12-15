import { Search } from 'lucide-react';
import Link from 'next/link';

/** The way to the token search from every page: a symbol or a mint opens the token page. The field itself is on that page, so no other screen holds a second one. */
export function TokenSearchLink() {
  return (
    <Link
      href="/token"
      aria-label="Find a token"
      title="Find a token by symbol or mint"
      className="ml-auto inline-flex size-11 items-center justify-center rounded-control text-app-muted hover:text-app-ink sm:order-last sm:ml-0 sm:size-9"
    >
      <Search className="size-5" aria-hidden />
    </Link>
  );
}

export { TokenSearchField as TokenSearch } from '@/components/home/token-search-field.tsx';
