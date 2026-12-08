import { describe, expect, it } from 'vitest';
import { cleanEnv, dataDir, movers } from './support.ts';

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
    expect(result.stderr.trim()).toBe(
      'movers: DEMO_MODE=false needs: COINGECKO_API_KEY, LLM_API_KEY, LLM_MODEL',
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
    expect(result.stderr.trim()).toBe('movers: Invalid environment: ANGLER_API_BASE_URL');
    expect(result.stdout + result.stderr).not.toContain(KEY);
  });
});
