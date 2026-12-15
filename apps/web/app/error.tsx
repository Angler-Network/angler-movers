'use client';

import { TriangleAlert } from 'lucide-react';
import { StateFrame } from '@/components/layout/state-frame.tsx';

/** A page that failed to render: one card with the next step, the rest of the site still works. */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <StateFrame
      icon={TriangleAlert}
      tone="error"
      title="This page did not load"
      action={
        <button
          type="button"
          onClick={reset}
          className="min-h-11 rounded-control bg-app-accent px-4 text-body font-semibold text-app-on-accent transition-colors duration-150 hover:bg-app-accent/85 active:translate-y-px"
        >
          Try again
        </button>
      }
    >
      A part of the data could not be read. Try again in a moment.
      {error.digest && (
        <span className="mt-1 block font-mono text-label">Reference: {error.digest}</span>
      )}
    </StateFrame>
  );
}
