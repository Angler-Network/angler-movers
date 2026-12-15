import { MS_PER_SEC } from './time.ts';

/**
 * Values a page or a route builds from the whole store, kept in the process. Pages and routes are
 * built as separate bundles, each with its own copy of this module, so the values live on
 * `globalThis`, which the whole process shares: a page and its JSON route read one copy.
 */
type Entry = { value?: unknown; at: number; building?: Promise<unknown> | undefined };

const STATE_KEY = Symbol.for('angler-movers.kept');
const shared = globalThis as Record<symbol, Map<string, Entry> | undefined>;
const entries = shared[STATE_KEY] ?? new Map<string, Entry>();
shared[STATE_KEY] = entries;

/**
 * The value under `key`, built by `build` at most once in `ttlSec`. Past it, the kept value is
 * returned while one new build runs; a build that fails leaves the kept value. Callers that come
 * before the first build ends wait for that one build. A `ttlSec` of 0 builds on every call.
 */
export async function kept<T>(
  key: string,
  ttlSec: number,
  build: () => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  if (ttlSec <= 0) return build();
  const entry = entries.get(key) ?? { at: 0 };
  entries.set(key, entry);
  const has = 'value' in entry;
  if (has && now() - entry.at < ttlSec * MS_PER_SEC) return entry.value as T;
  if (!entry.building) {
    const building = build().then((value) => {
      entry.value = value;
      entry.at = now();
      return value;
    });
    entry.building = building;
    building.then(
      () => {
        if (entry.building === building) entry.building = undefined;
      },
      (error: unknown) => {
        if (entry.building === building) entry.building = undefined;
        if (has) console.warn(`The kept ${key} was not built again: ${String(error)}`);
      },
    );
  }
  return has ? (entry.value as T) : (entry.building as Promise<T>);
}

/**
 * The kept value of `key`, or undefined when none is built yet. A build starts when there is none
 * or it is past `ttlSec`; it is never waited for, so a page that can do without the value is not
 * held up by the outside services it reads.
 */
export function keptNow<T>(key: string, ttlSec: number, build: () => Promise<T>): T | undefined {
  const entry = entries.get(key);
  const value = entry && 'value' in entry ? (entry.value as T) : undefined;
  kept(key, ttlSec, build).catch((error: unknown) =>
    console.warn(`The kept ${key} was not built: ${String(error)}`),
  );
  return value;
}

/** Forgets every kept value: for tests. */
export function forgetKept(): void {
  entries.clear();
}
