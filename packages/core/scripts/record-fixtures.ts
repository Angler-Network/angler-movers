import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { fixturesRoot } from '../src/fixtures.ts';
import { createNoteModel } from '../src/note/index.ts';
import {
  createStaging,
  NothingRecordedError,
  onchainProvider,
  recordFixtures,
  recordingTransport,
  swapIn,
} from '../src/recorder/index.ts';
import { createCoingeckoSource } from '../src/sources/coingecko/index.ts';
import { createRpc } from '../src/sources/solana/index.ts';

/**
 * Records one fresh fixture set from the live APIs and replaces `packages/core/fixtures` with it.
 * Reads every key from the environment and writes none of them anywhere.
 * `DEMO_MODE` is forced on for the config only: it makes the evidence collector read the staged
 * files; the live sources below are built by hand and never look at it.
 */
async function main(): Promise<void> {
  const root = fixturesRoot(loadConfig({ ...process.env, DEMO_MODE: 'true' }));
  const staging = await createStaging(root);
  const dataDir = await mkdtemp(join(tmpdir(), 'movers-recorder-'));
  let swapped = false;
  try {
    const config = loadConfig({
      ...process.env,
      DEMO_MODE: 'true',
      MOVERS_FIXTURES_DIR: staging,
      MOVERS_DATA_DIR: dataDir,
    });
    if (!config.angler.apiKey) {
      throw new Error('ANGLER_API_KEY is empty: the recorder picks tokens that have news');
    }
    const keyless = !config.coingecko.apiKey;
    const provider = onchainProvider(config);
    console.log(
      keyless
        ? 'Coingecko: no key, public API; onchain routes from GeckoTerminal public API'
        : 'Coingecko: keyed API',
    );
    const model = config.llm.apiKey && config.llm.model ? createNoteModel(config.llm) : undefined;
    if (!model) console.log('LLM not configured: no note drafts are recorded');

    const manifest = await recordFixtures(
      config,
      {
        coingecko: createCoingeckoSource(config, recordingTransport(config)),
        news: { ...config.angler, timeoutMs: config.httpTimeoutMs },
        rpc: createRpc(config.solana.rpcUrl, config.httpTimeoutMs),
      },
      { now: new Date(), onchainProvider: provider, model, warn: console.log },
    );
    await swapIn(root, staging);
    swapped = true;
    console.log(`Recorded ${manifest.tokens.map((t) => t.symbol).join(', ')} into ${root}`);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
    if (!swapped) await rm(staging, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  const known = error instanceof Error;
  console.error(
    `record-fixtures failed: ${known ? `${error.name}: ${error.message}` : 'unknown error'}`,
  );
  if (error instanceof NothingRecordedError) console.error('The current fixtures are unchanged.');
  process.exitCode = 1;
});
