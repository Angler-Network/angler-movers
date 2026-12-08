import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { demoWallets, loadConfig } from './core.ts';
import { runFollow } from './follow.ts';

const temp: string[] = [];
afterEach(async () => {
  await Promise.all(temp.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function demoConfig() {
  const dir = await mkdtemp(join(tmpdir(), 'movers-follow-'));
  temp.push(dir);
  return loadConfig({ NODE_ENV: 'test', MOVERS_DATA_DIR: dir });
}

describe('runFollow', () => {
  it('follows the recorded demo wallet and reports coins and the rest apart', async () => {
    const config = await demoConfig();
    const [wallet] = await demoWallets(config);
    const state = await runFollow(config, wallet ?? '');
    expect(state).toMatchObject({ status: 'done', uncovered: 2, skipped: 0 });
    if (state.status !== 'done') throw new Error('not done');
    expect(state.followed.map((t) => t.symbol).sort()).toEqual(['$WIF', 'JUP']);
  });

  it('says it is not an address, without echoing the input', async () => {
    const state = await runFollow(await demoConfig(), 'hello <script>');
    expect(state).toEqual({ status: 'error', message: 'That is not a Solana wallet address.' });
  });

  it('says demo mode follows only a recorded wallet', async () => {
    const state = await runFollow(await demoConfig(), '2'.repeat(44));
    expect(state).toEqual({
      status: 'error',
      message: 'Demo mode can follow only a recorded wallet.',
    });
  });
});
