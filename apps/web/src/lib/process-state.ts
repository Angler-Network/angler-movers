/**
 * One value for the whole process. Every page and route is its own bundle with its own copy of a
 * module, so state that bundles must share lives on `globalThis` under a name.
 */
export function processState<T>(name: string, init: () => T): T {
  const key = Symbol.for(`angler-movers.${name}`);
  const shared = globalThis as Record<symbol, T | undefined>;
  const state = shared[key] ?? init();
  shared[key] = state;
  return state;
}
