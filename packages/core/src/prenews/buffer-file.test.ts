import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BufferState, emptyBuffer, readBuffer, writeBuffer } from './buffer-file.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('buffer file', () => {
  async function tempPath() {
    const dir = await mkdtemp(join(tmpdir(), 'movers-buffer-'));
    dirs.push(dir);
    return join(dir, 'buffer.json');
  }
  const series = { trades: [], from: 1, to: 2, endpoint: '/x' };

  it('survives a write and a read', async () => {
    const path = await tempPath();
    const state: BufferState = { pools: { a: { mint: 'm', all: series } } };
    await writeBuffer(path, state);
    expect(await readBuffer(path, () => undefined)).toEqual(state);
  });

  it('reads a missing file as empty without a warning', async () => {
    const warn = vi.fn();
    expect(await readBuffer(await tempPath(), warn)).toEqual(emptyBuffer());
    expect(warn).not.toHaveBeenCalled();
  });

  it('drops only the pool record that is invalid, and warns once', async () => {
    const path = await tempPath();
    const invalid = { pools: { good: { mint: 'm', all: series }, bad: { mint: 1 }, worse: 5 } };
    await writeFile(path, JSON.stringify(invalid));
    const warn = vi.fn();
    const state = await readBuffer(path, warn);
    expect(Object.keys(state.pools)).toEqual(['good']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2 pool record(s)'));
  });

  it('starts empty with one warning when the file is not JSON', async () => {
    const path = await tempPath();
    await writeFile(path, '{not json');
    const warn = vi.fn();
    expect(await readBuffer(path, warn)).toEqual(emptyBuffer());
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
