import { APIConnectionError } from 'openai';
import { describe, expect, it } from 'vitest';
import { createCallLimit } from './call-limit.ts';
import { connectionCause } from './connection.ts';

describe('the limit on model calls at once', () => {
  it('runs at most the limit together, makes the rest wait, and fails none', async () => {
    const limit = createCallLimit(2);
    let running = 0;
    let most = 0;
    const releases: (() => void)[] = [];
    const call = (value: number) =>
      limit.run(async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise<void>((resolve) => releases.push(resolve));
        running -= 1;
        return value;
      });
    const all = Promise.all([1, 2, 3, 4, 5].map(call));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(limit.load()).toEqual({ running: 2, waiting: 3 });
    while (releases.length > 0 || limit.load().running > 0) {
      releases.shift()?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(await all).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });

  it('frees its place when a call fails', async () => {
    const limit = createCallLimit(1);
    await expect(limit.run(async () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await limit.run(async () => 'next')).toBe('next');
  });
});

describe('the cause of a connection error', () => {
  it('names the deepest code and message, with no URL and no key', () => {
    const socket = Object.assign(
      new Error('other side closed key-secret https://llm.example.com/v1'),
      {
        code: 'UND_ERR_SOCKET',
      },
    );
    const error = new APIConnectionError({
      cause: new TypeError('fetch failed', { cause: socket }),
    });
    expect(connectionCause(error, ['key-secret'])).toBe(
      'UND_ERR_SOCKET: other side closed <hidden> <url>',
    );
    expect(connectionCause(new APIConnectionError({}), [])).toBeUndefined();
  });
});
