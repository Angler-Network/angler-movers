import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * An empty, error or not-found state: a card with an icon tile, a title, one line and at most one
 * action. An error tints the tile in the danger colour and is announced.
 */
export function StateFrame({
  icon: Icon,
  title,
  children,
  action,
  tone = 'neutral',
  className = '',
}: {
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  tone?: 'neutral' | 'error';
  className?: string;
}) {
  const error = tone === 'error';
  return (
    <div
      role={error ? 'alert' : undefined}
      className={`flex flex-col items-center gap-4 rounded-card border border-app-hairline bg-app-card px-6 py-10 text-center shadow-card ${className}`.trimEnd()}
    >
      <span
        aria-hidden
        className={`inline-flex size-11 items-center justify-center rounded-inset ${error ? 'bg-app-danger/10 text-app-danger' : 'bg-app-chip text-app-muted'}`}
      >
        <Icon className="size-5" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="text-title font-semibold">{title}</p>
        {children && <div className="text-body text-app-muted">{children}</div>}
      </div>
      {action}
    </div>
  );
}
