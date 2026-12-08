import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import { seriesSchema } from './series.ts';

export const poolBufferSchema = z.object({
  mint: z.string(),
  /** Every trade the route returned. */
  all: seriesSchema.optional(),
  /** Only the trades above the large-trade threshold, which reach further back. */
  large: seriesSchema.optional(),
});
export type PoolBuffer = z.infer<typeof poolBufferSchema>;

export type BufferState = { pools: Record<string, PoolBuffer> };

const bufferFileSchema = z.object({ pools: z.record(z.string(), z.unknown()) });

export const emptyBuffer = (): BufferState => ({ pools: {} });

const isMissingFile = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * A missing file is an empty buffer. A file that cannot be read or parsed is an empty buffer too,
 * with one warning. A pool record that no longer matches its schema is dropped alone, with one
 * warning for all of them. The next polls rebuild what is gone, and the coverage says how far back
 * the data reaches.
 */
export async function readBuffer(
  path: string,
  warn: (message: string) => void,
): Promise<BufferState> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (!isMissingFile(error)) warn('Trade buffer: file unreadable, starting empty');
    return emptyBuffer();
  }
  const file = bufferFileSchema.safeParse(json);
  if (!file.success) {
    warn('Trade buffer: file invalid, starting empty');
    return emptyBuffer();
  }
  const pools: BufferState['pools'] = {};
  let dropped = 0;
  for (const [pool, record] of Object.entries(file.data.pools)) {
    const parsed = poolBufferSchema.safeParse(record);
    if (parsed.success) pools[pool] = parsed.data;
    else dropped++;
  }
  if (dropped > 0) warn(`Trade buffer: ${dropped} pool record(s) invalid, dropped`);
  return { pools };
}

export async function writeBuffer(path: string, state: BufferState): Promise<void> {
  await writeFileAtomic(path, `${JSON.stringify(state)}\n`);
}
