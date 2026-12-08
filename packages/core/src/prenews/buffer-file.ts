import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import { seriesSchema } from './series.ts';

const poolBufferSchema = z.object({
  mint: z.string(),
  /** Every trade the route returned. */
  all: seriesSchema.optional(),
  /** Only the trades above the large-trade threshold, which reach further back. */
  large: seriesSchema.optional(),
});
export type PoolBuffer = z.infer<typeof poolBufferSchema>;

const bufferFileSchema = z.object({ pools: z.record(z.string(), poolBufferSchema) });
export type BufferState = z.infer<typeof bufferFileSchema>;

export const emptyBuffer = (): BufferState => ({ pools: {} });

/** A missing, unreadable or invalid file is an empty buffer: the next polls rebuild it, and the coverage says how far back it reaches. */
export async function readBuffer(path: string): Promise<BufferState> {
  try {
    const parsed = bufferFileSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
    return parsed.success ? parsed.data : emptyBuffer();
  } catch {
    return emptyBuffer();
  }
}

export async function writeBuffer(path: string, state: BufferState): Promise<void> {
  await writeFileAtomic(path, `${JSON.stringify(state)}\n`);
}
