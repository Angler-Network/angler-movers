import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { walletAddress } from '../util/address.ts';
import { writeFileAtomic } from '../util/files/atomic-file.ts';
import { isMissingFile } from '../util/files/fs-error.ts';

const listSchema = z.object({
  tokens: z.array(z.string()),
  wallets: z.array(walletAddress),
  minPct: z.number().min(0),
  since: z.iso.datetime(),
});
export type Subscription = z.infer<typeof listSchema>;

const storeSchema = z.object({ chats: z.record(z.string().regex(/^\d+$/), listSchema) });
export type SubscriptionStore = z.infer<typeof storeSchema>;

export class SubscriptionStoreError extends Error {
  override name = 'SubscriptionStoreError';
}

/**
 * A missing file is an empty store. A file that cannot be read or no longer matches the schema is an
 * error: emptying it would silently delete what people asked to watch.
 */
export async function readSubscriptions(path: string): Promise<SubscriptionStore> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) return { chats: {} };
    throw new SubscriptionStoreError('The alert subscriptions file cannot be read');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new SubscriptionStoreError('The alert subscriptions file is not valid JSON');
  }
  const parsed = storeSchema.safeParse(json);
  if (!parsed.success)
    throw new SubscriptionStoreError('The alert subscriptions file does not match its schema');
  return parsed.data;
}

/** Replaces the list of one chat, or removes it with `null`. Only the `movers bot` process writes. */
export async function writeSubscription(
  path: string,
  chatId: string,
  list: Subscription | null,
): Promise<void> {
  const { chats } = await readSubscriptions(path);
  const { [chatId]: _removed, ...others } = chats;
  const next: SubscriptionStore = { chats: list ? { ...others, [chatId]: list } : others };
  await writeFileAtomic(path, `${JSON.stringify(next, null, 2)}\n`);
}
