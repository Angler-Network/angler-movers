import { readdir, readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { loadConfig } from '../../config/config.ts';
import { noteFixtureSchema } from '../../note/fixtures.ts';
import { relatedPageSchema } from '../../sources/angler/related.ts';
import { apiNewsPageSchema } from '../../sources/angler/schema.ts';
import { fixtureDirs } from '../../sources/coingecko/index.ts';
import { rawMintSchema } from '../../sources/solana/schema.ts';
import { rawAccountsSchema } from '../../sources/solana/tokens/accounts.ts';
import { rawTransferSchema } from '../../sources/solana/transactions/transfer.ts';
import { walletAccountsSchema } from '../../wallet/schema.ts';
import { fixturesRoot } from './fixtures.ts';
import { manifestSchema, readManifest } from './manifest.ts';

const root = fixturesRoot(loadConfig({}));

/** Schema of every directory of the recorded set, matched on the whole directory, never on a file name. */
const directories: Record<string, z.ZodType> = {
  '.': manifestSchema,
  angler: apiNewsPageSchema,
  'angler/related': relatedPageSchema,
  llm: noteFixtureSchema,
  solana: rawMintSchema,
  'solana/holders': rawAccountsSchema,
  'solana/tx': rawTransferSchema,
  'solana/wallets': walletAccountsSchema,
  ...Object.fromEntries(
    Object.entries(fixtureDirs).map(([dir, schema]) => [`coingecko/${dir}`, schema]),
  ),
};

/** Routes of the repeat early buyers page: the recorded set holds no repeat wallet, so it holds none of their responses. */
const LIVE_ONLY = new Set(['coingecko/wallet_pnl', 'coingecko/top_traders']);

const dirOf = (file: string) => (file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '.');

async function recordedFiles(): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, `${entry.parentPath}/${entry.name}`))
    .sort();
}

describe('recorded fixtures', () => {
  it('every file of the set parses with the schema its live response is read with', async () => {
    const { onchainProvider, tokens, wallet } = await readManifest(root);
    const files = await recordedFiles();
    const problems: string[] = [];

    for (const file of files) {
      const schema = directories[dirOf(file)];
      if (!schema || !file.endsWith('.json')) {
        problems.push(`${file}: no schema for this directory, add it to the table of this test`);
        continue;
      }
      const result = schema.safeParse(JSON.parse(await readFile(`${root}/${file}`, 'utf8')));
      if (!result.success) problems.push(`${file}: ${result.error.issues[0]?.message}`);
    }

    // A route only a paid plan answers, and a coin page only a token with a coin id has, may be absent.
    const required = Object.keys(directories).filter(
      (dir) =>
        dir !== '.' &&
        ((dir !== 'coingecko/top_holders' && dir !== 'solana/holders') ||
          onchainProvider === 'coingecko') &&
        !LIVE_ONLY.has(dir) &&
        (dir !== 'coingecko/coins' || tokens.some((token) => token.coingeckoId)) &&
        (dir !== 'solana/wallets' || wallet),
    );
    for (const dir of required) {
      if (!files.some((file) => dirOf(file) === dir)) problems.push(`${dir}: no fixture`);
    }

    expect(problems).toEqual([]);
  });
});
