/** Keeps each value for `ttlMs`. An expired entry is deleted when read, and swept on every set. */
export function createTtlCache<V>(ttlMs: number) {
  const entries = new Map<string, { expiresAt: number; value: V }>();

  return {
    get(key: string): V | undefined {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= Date.now()) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    delete(key: string): void {
      entries.delete(key);
    },
    set(key: string, value: V): void {
      const now = Date.now();
      for (const [k, entry] of entries) if (entry.expiresAt <= now) entries.delete(k);
      entries.set(key, { expiresAt: now + ttlMs, value });
    },
  };
}
