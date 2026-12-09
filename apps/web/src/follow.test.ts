import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  demoWallets,
  fixturesRoot,
  loadConfig,
  PreviewBusyError,
  UnreachableError,
  WalletTooLargeError,
} from './core.ts';
import { previewFailure, runPreview } from './follow.ts';

const temp: string[] = [];
afterEach(async () => {
  await Promise.all(temp.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function demoConfig() {
  const dir = await mkdtemp(join(tmpdir(), 'movers-follow-'));
  temp.push(dir);
  return loadConfig({ NODE_ENV: 'test', MOVERS_DATA_DIR: dir });
}

describe('runPreview', () => {
  it('previews the recorded demo wallet, reports coins and the rest apart, and stores nothing', async () => {
    const config = await demoConfig();
    const [wallet] = await demoWallets(config);
    const state = await runPreview(config, wallet ?? '');
    if (state.status !== 'done') throw new Error('not done');
    const recorded = JSON.parse(
      await readFile(`${fixturesRoot(config)}/solana/wallets/${wallet}.json`, 'utf8'),
    ) as { accounts: { mint: string; amount: string }[] };
    const held = new Set(recorded.accounts.filter((a) => a.amount !== '0').map((a) => a.mint));
    expect(state.notLooked).toBe(0);
    expect(state.tokens.length + state.uncovered).toBe(held.size);
    await expect(readFile(join(config.dataDir, 'followed-wallets.json'))).rejects.toThrow();
  });

  it('asks for an address when the field is empty', async () => {
    for (const empty of ['', '   ']) {
      expect(await runPreview(await demoConfig(), empty)).toEqual({
        status: 'error',
        message: 'Paste a Solana wallet address first.',
      });
    }
  });

  it('says it is not an address, without echoing the input', async () => {
    const state = await runPreview(await demoConfig(), 'hello <script>');
    expect(state).toEqual({ status: 'error', message: 'That is not a Solana wallet address.' });
  });

  it('refuses a wallet address with its last character cut off, and says it is not a fault', async () => {
    const config = await demoConfig();
    const [wallet] = await demoWallets(config);
    const state = await runPreview(config, (wallet ?? '').slice(0, -1));
    expect(state).toEqual({ status: 'error', message: 'That is not a Solana wallet address.' });
  });

  it('says demo mode follows only a recorded wallet', async () => {
    const state = await runPreview(await demoConfig(), '2'.repeat(44));
    expect(state).toEqual({
      status: 'error',
      message: 'Demo mode can preview only a recorded wallet.',
    });
  });
});

describe('previewFailure', () => {
  it.each([
    [
      'a node that does not answer in time',
      new UnreachableError('solana', true),
      'Solana RPC did not answer in time.',
    ],
    ['a preview that is busy', new PreviewBusyError(12), 'The preview is busy. Try again in 12 s.'],
    [
      'a wallet with too many token accounts',
      new WalletTooLargeError(10_000),
      'This wallet has more than 10000 token accounts, more than the web preview reads. Run movers follow <address> to read it.',
    ],
    [
      'an error the page does not know',
      new Error('boom at https://rpc.example/key'),
      'The wallet could not be read. Try again later.',
    ],
  ])('gives one line in the form for %s, never the raw error', (_name, error, message) => {
    expect(previewFailure(error, 10_000)).toEqual({ status: 'error', message });
  });
});
