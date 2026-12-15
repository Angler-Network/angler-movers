import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { ApiNewsPage } from '../../sources/angler/schema.ts';
import { groundedModel as model } from '../../testing/note.ts';
import { committed, committedSource, rpc, tokens } from '../../testing/recorder.ts';
import { tempDir } from '../../testing/temp-dir.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { MANIFEST_FILE, readManifest } from '../../util/files/manifest.ts';
import { writeJson } from '../io/staging.ts';
import { NothingRecordedError } from './run.ts';
import { recordSilentMove } from './silent.ts';
import type { LiveSources } from './token.ts';

const NOW = new Date();
const feed = (published: string[]): ApiNewsPage => ({
  items: published.map((published_at, id) => ({
    id,
    url: 'https://news.example.com/a',
    title: 'A headline',
    coins: [],
    importance_score: 50,
    published_at,
  })),
});
const live = (page: ApiNewsPage): LiveSources => ({
  coingecko: committedSource(),
  news: async () => page,
  rpc,
});

/** A copy of the committed set without its first token: that token is the one a run can add. */
async function stagedWithoutFirst() {
  const parent = await tempDir('recorder-silent-');
  const staging = join(parent, 'staging');
  await cp(fixturesRoot(committed), staging, { recursive: true });
  const [dropped, ...kept] = tokens;
  if (!dropped || kept.length === 0) throw new Error('the manifest needs two tokens');
  await writeJson(staging, MANIFEST_FILE, { ...(await readManifest(staging)), tokens: kept });
  const config = loadConfig({
    DEMO_MODE: 'true',
    MOVERS_FIXTURES_DIR: staging,
    MOVERS_DATA_DIR: join(parent, 'data'),
    MOVE_THRESHOLD_PCT: '0.001',
    RECORDER_MAX_MOVES: '100',
  });
  return { config, staging, dropped, kept };
}

describe('recordSilentMove', () => {
  it('adds one silent move, marks it in the manifest and keeps the tokens already there', async () => {
    const { config, staging, kept } = await stagedWithoutFirst();
    const manifest = await recordSilentMove(config, live(feed([])), {
      now: NOW,
      model,
      warn: () => {},
    });

    expect(manifest.tokens.slice(0, kept.length)).toEqual(kept);
    const added = manifest.tokens.slice(kept.length);
    expect(added).toHaveLength(1);
    expect(added[0]?.silent).toBe(true);
    expect(await readManifest(staging)).toEqual(manifest);
    const [silent] = added;
    const note = JSON.parse(await readFile(join(staging, 'llm', `${silent?.mint}.json`), 'utf8'));
    expect(note.evidence.some((item: { kind: string }) => item.kind === 'news_check')).toBe(true);
    const page = JSON.parse(
      await readFile(join(staging, 'angler', `${silent?.symbol}.json`), 'utf8'),
    );
    expect(page).toEqual({ items: [] });
  });

  it('records nothing when the feed holds an item in the window for every mover', async () => {
    const { config } = await stagedWithoutFirst();
    const recent = new Date(NOW.getTime() - 60_000).toISOString();
    const anyTagged = { ...config, arrival: { ...config.arrival, subjectFields: [] } };
    await expect(
      recordSilentMove(anyTagged, live(feed([recent])), { now: NOW, model, warn: () => {} }),
    ).rejects.toThrow(NothingRecordedError);
  });
});
