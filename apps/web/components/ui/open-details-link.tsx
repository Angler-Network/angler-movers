'use client';

import type { ReactNode } from 'react';

/**
 * A link to an element on the same page that sits in a closed `details`: the click opens it
 * first, so the browser scrolls to a box that is shown. Without script the link still jumps there.
 */
export function OpenDetailsLink({
  href,
  title,
  className,
  children,
}: {
  href: `#${string}`;
  title: string;
  className: string;
  children: ReactNode;
}) {
  const open = () => {
    const details = document.getElementById(href.slice(1))?.closest('details');
    if (details) details.open = true;
  };
  return (
    <a href={href} title={title} className={className} onClick={open}>
      {children}
    </a>
  );
}
