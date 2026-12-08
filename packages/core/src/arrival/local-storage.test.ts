import { expect, it } from 'vitest';
import { hideNodeLocalStorage } from './local-storage.ts';

it('removes the Node getter that warns on every read, and leaves the global unset', () => {
  hideNodeLocalStorage();
  expect(Object.getOwnPropertyDescriptor(globalThis, 'localStorage')?.get).toBeUndefined();
  expect(typeof localStorage).toBe('undefined');
});
