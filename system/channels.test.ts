import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeChannelServer } from '../packages/cli/src/adapters/fake-server.ts';
import { cleanEnv, dataDir, movers, recordedTokens } from './support.ts';

const [first] = await recordedTokens();
if (!first) throw new Error('the fixture manifest lists no token');

const BOT_TOKEN = '123456:system-bot-token';
const WEBHOOK = 'system-webhook-token';
const NOTE_LINE = /^[0-9a-f-]{36} {2}/;

let channels: Awaited<ReturnType<typeof fakeChannelServer>>;
beforeEach(async () => {
  channels = await fakeChannelServer();
});
afterEach(() => channels.close());

async function env() {
  return cleanEnv({
    MOVERS_DATA_DIR: await dataDir(),
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    TELEGRAM_CHAT_ID: '-1001',
    TELEGRAM_API_BASE_URL: channels.origin,
    DISCORD_WEBHOOK_URL: `${channels.origin}/api/webhooks/42/${WEBHOOK}`,
  });
}

describe('the Telegram and Discord adapters, posting to a local server', () => {
  it('movers watch --once posts each note where a user reads it: linked figures, the attribution, no mention', async () => {
    const result = await movers(['watch', '--once'], await env());
    expect(result.code, result.stderr).toBe(0);
    const notes = result.stdout.split('\n').filter((line) => NOTE_LINE.test(line)).length;
    expect(notes).toBeGreaterThan(0);

    const telegram = channels.posted.filter((post) => post.url === `/bot${BOT_TOKEN}/sendMessage`);
    const discord = channels.posted.filter((post) => post.url.endsWith(WEBHOOK));
    expect([telegram.length, discord.length]).toEqual([notes, notes]);
    for (const { body } of telegram) {
      expect(body).toMatchObject({ chat_id: '-1001', parse_mode: 'HTML' });
      expect(String(body.text)).toMatch(/<a href="https:\/\/[^"]+">[^<]+<\/a>/);
      expect(String(body.text)).toContain('Powered by CoinGecko API');
    }
    for (const { body } of discord) {
      expect(body.allowed_mentions).toEqual({ parse: [] });
      expect(String(body.content)).toMatch(/\[[^\]]+\]\(<https:\/\/[^>]+>\)/);
      expect(String(body.content)).toContain('Powered by CoinGecko API');
    }
    expect(JSON.stringify(result)).not.toContain(BOT_TOKEN);
  });

  it('movers post sends one stored note to the channel it is given', async () => {
    const environment = await env();
    const explained = await movers(['explain', first.symbol], environment);
    const id = /note ([0-9a-f-]{36})/.exec(explained.stdout)?.[1] ?? '';
    const posted = await movers(['post', id, '--to', 'telegram'], environment);

    expect(posted.code, posted.stderr).toBe(0);
    expect(posted.stdout.trim()).toBe(`Posted note ${id} to telegram.`);
    expect(channels.posted).toHaveLength(1);
    expect(String(channels.posted[0]?.body.text)).toContain('<b>');
  });
});
