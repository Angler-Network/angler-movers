/**
 * Node 25 and later warn on any read of `localStorage` unless `--localstorage-file` is set, and the
 * realtime client reads it to find its debug flag. Without a storage the client takes the branch it
 * has for browsers that have none, so the run prints no warning that looks like a fault.
 */
export function hideNodeLocalStorage(): void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  if (!descriptor?.get) return;
  Object.defineProperty(globalThis, 'localStorage', {
    value: undefined,
    writable: true,
    configurable: true,
  });
}
