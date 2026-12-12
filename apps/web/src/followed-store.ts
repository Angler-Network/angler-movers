const KEY = 'angler-movers.followed';
const CHANGED = 'angler-movers:followed-changed';

/** What the browser keeps of a wallet preview: the mints the detector would watch for it. No account, no server state. */
type Stored = { mints: string[]; wallet: string };

export function readFollowed(): Stored | undefined {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const { mints, wallet } = parsed as Partial<Stored>;
    return Array.isArray(mints) && mints.every((mint) => typeof mint === 'string')
      ? { mints, wallet: typeof wallet === 'string' ? wallet : '' }
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveFollowed(stored: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Storage is off or full: the preview still shows; the list just is not kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function clearFollowed(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Calls `onChange` when the list changes in this tab or another. Returns the stop function. */
export function watchFollowed(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onStorage);
  };
}
