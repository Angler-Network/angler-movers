import type { ComponentProps } from 'react';

/** A link to another site. It always opens a new tab without handing the page over to it. */
export function ExternalAnchor({
  children,
  ...props
}: Omit<ComponentProps<'a'>, 'target' | 'rel'>) {
  return (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
