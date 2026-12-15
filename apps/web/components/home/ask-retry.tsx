'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const TICK_MS = 1000;

/**
 * A question that has to wait: the seconds left count down on the page, and at zero the page asks
 * again by itself, so a visitor never has to come back and press the button.
 */
export function AskRetry({ seconds, reason }: { seconds: number; reason: string }) {
  const router = useRouter();
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) {
      router.refresh();
      return;
    }
    const timer = setTimeout(() => setLeft((value) => value - 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [left, router]);
  return (
    <p role="status" className="mb-4 text-setting-title font-normal">
      {reason}{' '}
      <span className="text-app-muted">
        {left > 0 ? `Asking again in ${left} s.` : 'Asking again now.'}
      </span>
    </p>
  );
}
