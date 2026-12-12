import { describe, expect, it, vi } from 'vitest';
import { once } from './once.ts';

describe('once', () => {
  it('passes every argument to the read, so an option that changes the answer is not lost', async () => {
    const read = vi.fn(async (mint: string, options?: { withToken?: boolean }) =>
      options?.withToken ? `${mint} with its token` : mint,
    );
    const pools = once<[string, { withToken?: boolean }?], string>(
      read,
      (mint, options) => `${mint}:${options?.withToken === true}`,
    );
    expect(await pools('M', { withToken: true })).toBe('M with its token');
    expect(await pools('M')).toBe('M');
    expect(await pools('M', { withToken: true })).toBe('M with its token');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failure', async () => {
    const read = vi
      .fn<(key: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue('up');
    const answer = once(read, (key) => key);
    await expect(answer('a')).rejects.toThrow('down');
    expect(await answer('a')).toBe('up');
  });
});
