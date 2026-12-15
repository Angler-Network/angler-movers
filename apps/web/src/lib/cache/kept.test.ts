import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetKept, kept, keptNow } from './kept.ts';

const TTL_SEC = 60;

/** A builder that counts its runs and returns the run number. */
function counter() {
  let runs = 0;
  return {
    build: vi.fn(async () => {
      runs += 1;
      return runs;
    }),
  };
}

describe('kept', () => {
  afterEach(forgetKept);

  it('builds once within the time to keep', async () => {
    const { build } = counter();
    let now = 1_000;
    const clock = () => now;
    expect(await kept('report', TTL_SEC, build, clock)).toBe(1);
    now += (TTL_SEC - 1) * 1_000;
    expect(await kept('report', TTL_SEC, build, clock)).toBe(1);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('serves the kept value past the time to keep while one new build runs', async () => {
    let now = 1_000;
    const clock = () => now;
    await kept('report', TTL_SEC, async () => 'first', clock);
    now += TTL_SEC * 1_000;
    let finish: (value: string) => void = () => undefined;
    const slow = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    expect(await kept('report', TTL_SEC, slow, clock)).toBe('first');
    expect(await kept('report', TTL_SEC, slow, clock)).toBe('first');
    expect(slow).toHaveBeenCalledOnce();
    finish('second');
    await vi.waitFor(async () => expect(await kept('report', TTL_SEC, slow, clock)).toBe('second'));
    expect(slow).toHaveBeenCalledOnce();
  });

  it('makes callers that come before the first build ends share it', async () => {
    const { build } = counter();
    const values = await Promise.all([1, 2, 3].map(() => kept('report', TTL_SEC, build)));
    expect(values).toEqual([1, 1, 1]);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('keeps the value when a new build fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let now = 1_000;
    const clock = () => now;
    await kept('report', TTL_SEC, async () => 'first', clock);
    now += TTL_SEC * 1_000;
    const failing = vi.fn(async (): Promise<string> => {
      throw new Error('store not read');
    });
    expect(await kept('report', TTL_SEC, failing, clock)).toBe('first');
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    expect(await kept('report', TTL_SEC, async () => 'second', clock)).toBe('first');
    warn.mockRestore();
  });

  it('builds on every call when the time to keep is 0', async () => {
    const { build } = counter();
    await kept('report', 0, build);
    await kept('report', 0, build);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('keeps each key apart', async () => {
    expect(await kept('a', TTL_SEC, async () => 'a')).toBe('a');
    expect(await kept('b', TTL_SEC, async () => 'b')).toBe('b');
  });
});

describe('keptNow', () => {
  afterEach(forgetKept);

  it('does not wait for the first build and gives its value afterwards', async () => {
    const { build } = counter();
    expect(keptNow('answer', TTL_SEC, build)).toBeUndefined();
    await kept('answer', TTL_SEC, build);
    expect(keptNow('answer', TTL_SEC, build)).toBe(1);
    expect(build).toHaveBeenCalledTimes(1);
  });
});
