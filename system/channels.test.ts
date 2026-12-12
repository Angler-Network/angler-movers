import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { evidenceById, formatValue, type Note, noteSchema, toPlainText } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeChannelServer } from '../packages/cli/src/adapters/fake-server.ts';
import { cleanEnv, dataDir, movers, recordedTokens, withoutLinks } from './support.ts';

const [first] = await recordedTokens();
if (!first) throw new Error('the fixture manifest lists no token');

const BOT_TOKEN = '123456:system-bot-token';
const WEBHOOK = 'system-webhook-token';
const NOTE_LINE = /^[0-9a-f-]{36} {2}/;

const numbers = (text: string) => text.match(/\d[\d.,]*/g) ?? [];

/** Every figure of a stored note, as the page shows it: the only numbers a post may show. */
async function storedFigures(dataDir: string): Promise<Map<string, string[]>> {
  const files = await readdir(join(dataDir, 'notes'));
  const figures = new Map<string, string[]>();
  for (const file of files) {
    const note: Note = noteSchema.parse(
      JSON.parse(await readFile(join(dataDir, 'notes', file), 'utf8')),
    );
    const byId = evidenceById(note.evidence);
    const sentences = [
      ...note.draft.sentences,
      ...(note.sections ?? []).flatMap((s) => s.sentences),
    ];
    const text = [note.draft.headline, ...sentences.map((sentence) => sentence.text)]
      .map((part) => toPlainText(part, byId))
      .join(' ');
    // A card also shows the figures of the evidence the sentences do not name, as the page shows them.
    figures.set(note.move.token.symbol, [
      ...numbers(text),
      ...note.evidence.flatMap((item) => numbers(formatValue(item))),
    ]);
  }
  return figures;
}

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
    const environment = await env();
    const result = await movers(['watch', '--once'], environment);
    expect(result.code, result.stderr).toBe(0);
    const notes = result.stdout.split('\n').filter((line) => NOTE_LINE.test(line)).length;
    expect(notes).toBeGreaterThan(0);

    const figures = await storedFigures(environment.MOVERS_DATA_DIR ?? '');
    const telegram = channels.posted.filter((post) => post.url === `/bot${BOT_TOKEN}/sendMessage`);
    const discord = channels.posted.filter((post) => post.url.endsWith(WEBHOOK));
    expect([telegram.length, discord.length]).toEqual([notes, notes]);
    // A post is a card: the finding first, three figures, the pages behind them and the attribution.
    // Each number it shows is a stored figure of its note, apart from the period in the title.
    const stored = (symbol: string) => figures.get(symbol) ?? [];
    const plainFigures = (text: string) => numbers(withoutLinks(text.replace(/ in \d+h\./, '.')));
    for (const { body } of telegram) {
      expect(body).toMatchObject({ chat_id: '-1001', parse_mode: 'HTML' });
      const text = String(body.text);
      expect(text).toMatch(/<a href="https:\/\/[^"]+">[^<]+<\/a>/);
      expect(text).toContain('Powered by CoinGecko API');
      const symbol = /^<b>(\w+) /.exec(text)?.[1] ?? '';
      expect(figures.has(symbol), 'a stored note behind the post').toBe(true);
      for (const shown of plainFigures(text)) expect(stored(symbol)).toContain(shown);
    }
    for (const { body } of discord) {
      expect(body.allowed_mentions).toEqual({ parse: [] });
      const [embed] = body.embeds as {
        title: string;
        description: string;
        color: number;
        fields: { name: string; value: string }[];
        footer: { text: string };
      }[];
      expect(embed?.description).toMatch(/\[[^\]]+\]\(<https:\/\/[^>]+>\)/);
      expect(embed?.color).toBeGreaterThan(0);
      expect(embed?.footer.text).toBe('Powered by CoinGecko API');
      const symbol = embed?.title.split(' ')[0] ?? '';
      expect(figures.has(symbol), 'a stored note behind the post').toBe(true);
      const content = [
        embed?.title,
        embed?.description,
        ...(embed?.fields.map((f) => f.value) ?? []),
      ];
      for (const shown of plainFigures(content.join('\n'))) expect(stored(symbol)).toContain(shown);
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
  });
});
