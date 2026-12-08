import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { base58Address } from '../address.ts';
import { type FollowedToken, followedTokenSchema } from './schema.ts';

const storeSchema = z.object({
  wallets: z.record(
    base58Address,
    z.object({ followedAt: z.iso.datetime(), tokens: z.array(followedTokenSchema) }),
  ),
});
export type FollowStore = z.infer<typeof storeSchema>;

export class FollowStoreError extends Error {
  override name = 'FollowStoreError';
}

/**
 * A missing file is an empty store. A file that cannot be read or no longer matches the schema is an
 * error, unlike the seen-state: emptying it would silently delete what the user chose to follow.
 */
export async function readFollowStore(path: string): Promise<FollowStore> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return { wallets: {} };
    throw new FollowStoreError('The followed-wallets file cannot be read');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new FollowStoreError('The followed-wallets file is not valid JSON');
  }
  const parsed = storeSchema.safeParse(json);
  if (!parsed.success)
    throw new FollowStoreError('The followed-wallets file does not match its schema');
  return parsed.data;
}

/** Replaces the tokens of one wallet. Written through a temp file so a crash never leaves half a file. */
export async function saveWalletFollow(
  path: string,
  wallet: string,
  tokens: readonly FollowedToken[],
  now: Date,
): Promise<FollowStore> {
  const store = await readFollowStore(path);
  const next: FollowStore = {
    wallets: { ...store.wallets, [wallet]: { followedAt: now.toISOString(), tokens: [...tokens] } },
  };
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(next, null, 2)}\n`);
  await rename(temp, path);
  return next;
}

/** The mints of every followed wallet, once each. */
export function followedMints(store: FollowStore): string[] {
  return [
    ...new Set(
      Object.values(store.wallets).flatMap((wallet) => wallet.tokens.map((token) => token.mint)),
    ),
  ];
}
