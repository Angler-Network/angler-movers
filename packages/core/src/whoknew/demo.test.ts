import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import { checkGrounding, renderNote } from '../note/index.ts';
import { fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { leadPool } from './analysis/verdict.ts';
import { createWhoKnew } from './service.ts';
import { terminalNote } from './view/who-knew-terminal.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'movers-whoknew-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));
const config = loadConfig({ DEMO_MODE: 'true', MOVERS_DATA_DIR: dataDir });
const recorded = (await readManifest(fixturesRoot(config))).whoknew;

describe('the committed Who knew demo event', () => {
  it('is recorded, and demo mode writes a grounded note from it alone, with buyers and the price after, over the whole window', async () => {
    expect(recorded).toBeDefined();
    const notes = await createWhoKnew(config).find(String(recorded?.newsId));
    expect(notes).toHaveLength(1);
    const [note] = notes;
    expect(note?.token.mint).toBe(recorded?.mint);
    // The picture comes with the pools in the same response, so it costs no call.
    expect(note?.token.image).toMatch(/^https:\/\//);
    expect(note && checkGrounding(note.draft, note.evidence)).toEqual({ ok: true });
    const labels = note?.evidence.map((item) => item.label) ?? [];
    expect(labels.some((label) => label.includes('Largest buyer before publication'))).toBe(true);
    expect(labels).toContain('Pool price change after publication');
    // The recorded range holds the window and the baseline.
    const flags = note?.evidence.filter((i) => i.label.startsWith('Data covers the whole window'));
    expect(flags?.length).toBeGreaterThan(0);
    for (const flag of flags ?? []) expect(flag.value).toBe('yes');
  });

  it('runs the first publication check on the recorded related stories: Angler groups no item with this news', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const check = note?.firstPublication;
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    expect(byId.get(check?.related ?? '')?.value).toBe(0);
    expect(check?.earliest).toBeUndefined();
    expect(check?.checks.length).toBeGreaterThan(0);
    for (const row of check?.checks ?? []) expect(row.outcome).toBe('no-earlier-coverage');
  });

  it('says a baseline window with no trade had no trades, and prints no zero amount as a finding', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const text = note
      ? renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl })
      : '';
    expect(text).toMatch(/In the baseline window .+ before it, there were no trades\./);
    expect(text).not.toMatch(/buys were \[\$0\.00\]|made by \[0\]/);
  });

  it('draws the flow chart of the pool the note leads with, the one its figures and buyers are about', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    expect(note?.chart?.pool).toBe(leadPool(note?.summary ?? [], byId)?.pool);
    // The same trades, counted the same way: the chart holds the buys of the window the note states.
    const window = note?.chart && (note.chart.windowStart - note.chart.from) / 60_000;
    const lead = leadPool(note?.summary ?? [], byId);
    const stated = Number(byId.get(lead?.buyUsd ?? '')?.value);
    const drawn = note?.chart?.buy
      .slice(Math.floor(window ?? 0), Math.floor(window ?? 0) + 16)
      .reduce((sum, usd) => sum + usd, 0);
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeCloseTo(stated, 0);
  });

  it('prints as plain text for a terminal: the verdict first, a table, the buyers, numbered sources and no URL in the text', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const text = note
      ? terminalNote(
          note,
          { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd },
          { coingeckoUrl: config.attribution.coingeckoUrl },
        )
      : '';
    const lines = text.split('\n');
    expect(lines[0]).toMatch(new RegExp(`^${note?.token.symbol}  `));
    expect(text).toMatch(/\n {2}Bought +Sold +Wallets/);
    expect(text).toContain('Buyers before publication');
    expect(text).toMatch(/\nSources\n {2}\[1\] /);
    expect(text).toContain('Powered by CoinGecko API');
    const sourcesAt = lines.indexOf('Sources');
    expect(lines.slice(0, sourcesAt).join('\n')).not.toMatch(/https?:\/\//);
    expect(text.length).toBeLessThan(2_500);
  });

  it('cites the wallet a row names, labels the signer and the transaction, and says which pool a row is from', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const text = note
      ? terminalNote(
          note,
          { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd },
          { coingeckoUrl: config.attribution.coingeckoUrl },
        )
      : '';
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    const sources = new Map(
      [...text.matchAll(/^ {2}\[(\d+)\] (.+?): (\S+)$/gm)].map(([, n, name, url]) => [
        `[${n}]`,
        { name: name ?? '', url: url ?? '' },
      ]),
    );
    const pools = (note?.summary ?? []).filter((pool) => pool.buyers.length > 0);
    expect(text).toMatch(/\n {2}Pool +Wallet /);
    for (const buyer of pools.flatMap((pool) => pool.buyers)) {
      const holder = byId.get(buyer.receiver ?? buyer.wallet);
      const wallet = [...sources.values()].find((source) => source.url === holder?.source.url);
      expect(wallet?.name).toMatch(/^Wallet /);
      const signer = byId.get(buyer.wallet);
      if (signer?.value !== holder?.value) {
        const named = [...sources.values()].find((source) => source.url === signer?.source.url);
        expect(named?.name).toMatch(/^Signer /);
      }
    }
    expect([...sources.values()].some((source) => /^Transaction /.test(source.name))).toBe(true);
  });
});
