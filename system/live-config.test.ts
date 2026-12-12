import { describe, expect, it } from 'vitest';
import { fakeChannelServer } from '../packages/cli/src/adapters/fake-server.ts';
import { cleanEnv, dataDir, movers, recordedTokens } from './support.ts';

const KEY = 'cg-key-that-must-not-print';
const WALLET = '3J6jmxqnNcun9VAtNx2v4E7GqkMm4E8WRg8cT7KokoY6';

const commands = [
  ['explain', 'SYMBOL'],
  ['watch', '--once'],
  ['grade'],
  ['notes'],
  ['whoknew', 'watch'],
  ['follow', WALLET],
  ['post', 'note-id', '--to', 'telegram'],
  ['mcp'],
];

describe('live mode with a key missing', () => {
  it.each(commands)('movers %s stops with one clear line and no output', async (...argv) => {
    const env = cleanEnv({ MOVERS_DATA_DIR: await dataDir(), DEMO_MODE: 'false' });
    const result = await movers(argv, env);

    expect(result.code).toBe(1);
    // Only the commands that write a move note need the language model as well.
    const writesNotes = argv[0] === 'explain' || argv[0] === 'watch';
    expect(result.stderr.trim()).toBe(
      `movers: DEMO_MODE=false needs: COINGECKO_API_KEY${writesNotes ? ', LLM_API_KEY, LLM_MODEL' : ''}`,
    );
    expect(result.stdout).toBe('');
  });

  it('names only what is missing and never prints a key that is set', async () => {
    const env = cleanEnv({
      MOVERS_DATA_DIR: await dataDir(),
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: KEY,
    });
    const result = await movers(['explain', 'SYMBOL'], env);

    expect(result.code).toBe(1);
    expect(result.stderr.trim()).toBe('movers: DEMO_MODE=false needs: LLM_API_KEY, LLM_MODEL');
    expect(result.stdout + result.stderr).not.toContain(KEY);
  });

  it('refuses an invalid value with its name, not its value, and no stack', async () => {
    const env = cleanEnv({ MOVERS_DATA_DIR: await dataDir(), ANGLER_API_BASE_URL: KEY });
    const result = await movers(['notes'], env);

    expect(result.code).toBe(1);
    expect(result.stderr.trim()).toMatch(
      /^movers: Invalid environment: ANGLER_API_BASE_URL: [^\n]+$/,
    );
    expect(result.stdout + result.stderr).not.toContain(KEY);
  });

  it('fails with one line and no stack when CoinGecko rejects the key that is set', async () => {
    const [first] = await recordedTokens();
    const coingecko = await fakeChannelServer(() => ({
      status: 401,
      body: { status: 'unauthorized' },
    }));
    try {
      const env = cleanEnv({
        MOVERS_DATA_DIR: await dataDir(),
        DEMO_MODE: 'false',
        COINGECKO_API_KEY: KEY,
        COINGECKO_PRO_BASE_URL: coingecko.origin,
        ANGLER_API_KEY: 'angler-key-that-must-not-print',
        LLM_API_KEY: 'llm-key-that-must-not-print',
        LLM_MODEL: 'model',
      });
      const result = await movers(['explain', first?.symbol ?? ''], env);

      expect(result.code).toBe(1);
      expect(result.stderr.trim().split('\n')).toHaveLength(1);
      expect(result.stderr).toMatch(/^movers: .*401/);
      const shown = result.stdout + result.stderr;
      for (const secret of [KEY, 'angler-key', 'llm-key']) expect(shown).not.toContain(secret);
      expect(shown).not.toMatch(/\n\s+at /);
      expect(result.stdout).toBe('');
      expect(coingecko.posted.length).toBeGreaterThan(0);
    } finally {
      await coingecko.close();
    }
  });
});
