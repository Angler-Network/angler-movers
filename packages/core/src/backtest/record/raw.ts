import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { z } from 'zod';
import { ohlcvSchema, tokenInfoSchema, tradesSchema } from '../../sources/coingecko/schemas.ts';
import { base58Address } from '../../util/address.ts';
import { isMissingFile } from '../../util/files/fs-error.ts';

/** One pool of the universe, as the list that found it showed it on the day of the recording. */
export const poolRefSchema = z.object({
  pool: base58Address,
  mint: base58Address,
  symbol: z.string(),
  name: z.string(),
  createdAt: z.string().nullable(),
  reserveUsd: z.number().nullable(),
  fdvUsd: z.number().nullable(),
  marketCapUsd: z.number().nullable(),
  /** The list the pool came from, for the report of what the universe is made of. */
  list: z.string(),
});
export type PoolRef = z.infer<typeof poolRefSchema>;

export const universeFileSchema = z.object({ pools: z.array(poolRefSchema) });

/** All 5-minute candles of a pool from the cut of the recording, oldest first. */
export const candlesFileSchema = z.object({
  complete: z.boolean(),
  candles: ohlcvSchema.shape.data.shape.attributes.shape.ohlcv_list,
});

/** `null` for a token that CoinGecko has no info for. */
export const tokenInfoFileSchema = z.object({ info: tokenInfoSchema.nullable() });

export const tradesFileSchema = tradesSchema.extend({ fetchedAt: z.iso.datetime() });

/** The raw recordings of one run: gzipped JSON under `<dataDir>/backtest`, next to the state of the recorder. */
export function createRawStore(root: string) {
  const path = (name: string) => join(root, `${name}.json.gz`);

  async function read<S extends z.ZodType>(
    name: string,
    schema: S,
  ): Promise<z.infer<S> | undefined> {
    try {
      const text = gunzipSync(await readFile(path(name))).toString('utf8');
      return schema.parse(JSON.parse(text));
    } catch (error) {
      if (isMissingFile(error)) return undefined;
      throw error;
    }
  }

  async function write(name: string, value: unknown): Promise<void> {
    const target = path(name);
    await mkdir(dirname(target), { recursive: true });
    const temp = `${target}.tmp`;
    await writeFile(temp, gzipSync(JSON.stringify(value)));
    await rename(temp, target);
  }

  const has = (name: string) =>
    access(path(name)).then(
      () => true,
      () => false,
    );

  return {
    root,
    read,
    write,
    has,
  };
}
export type RawStore = ReturnType<typeof createRawStore>;
