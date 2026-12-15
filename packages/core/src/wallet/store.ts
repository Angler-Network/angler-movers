import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { base58Address } from '../util/address.ts';
import { writeFileAtomic } from '../util/files/atomic-file.ts';
import { isMissingFile } from '../util/files/fs-error.ts';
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
    if (isMissingFile(error)) return { wallets: {} };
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

/** Follows in this process run one after the other, so two of them never read the same old file. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Replaces the tokens of one wallet. A stored token whose mint is in `unchecked` (the run could not
 * look it up) stays: a run that could not read everything never shortens the list. The file is
 * written through a temp file with a unique name.
 */
export function saveWalletFollow(
  path: string,
  wallet: string,
  tokens: readonly FollowedToken[],
  now: Date,
  unchecked: readonly string[] = [],
): Promise<FollowStore> {
  const write = async (): Promise<FollowStore> => {
    const store = await readFollowStore(path);
    const found = new Set(tokens.map((token) => token.mint));
    const kept = (store.wallets[wallet]?.tokens ?? []).filter(
      (token) => unchecked.includes(token.mint) && !found.has(token.mint),
    );
    const next: FollowStore = {
      wallets: {
        ...store.wallets,
        [wallet]: { followedAt: now.toISOString(), tokens: [...tokens, ...kept] },
      },
    };
    await writeFileAtomic(path, `${JSON.stringify(next, null, 2)}\n`);
    return next;
  };
  const result = queue.then(write, write);
  queue = result.catch(() => undefined);
  return result;
}

/** The mints of every followed wallet, once each. */
export function followedMints(store: FollowStore): string[] {
  return [
    ...new Set(
      Object.values(store.wallets).flatMap((wallet) => wallet.tokens.map((token) => token.mint)),
    ),
  ];
}
