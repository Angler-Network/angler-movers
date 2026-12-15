import { rmSync } from 'node:fs';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { constants, tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config/config.ts';
import { createNoteModel } from '../src/note/index.ts';
import {
  createPacer,
  createStaging,
  NothingRecordedError,
  onchainProvider,
  recordDrafts,
  recordFixtures,
  recordGrades,
  recordingTransport,
  recordSilentMove,
  recordWhoKnew,
  restoreInterrupted,
  swapIn,
} from '../src/recorder/index.ts';
import { fetchRecentNews, recordNews } from '../src/sources/angler/index.ts';
import { fetchRelated } from '../src/sources/angler/related.ts';
import { createCoingeckoSource } from '../src/sources/coingecko/index.ts';
import { createRpc } from '../src/sources/solana/index.ts';
import { fixturesRoot } from '../src/util/files/fixtures.ts';

/** A process killed by a signal exits with this base plus the signal number. */
const SIGNAL_EXIT_BASE = 128;

/** Removes a scratch path without throwing: a failed cleanup must not hide the error of the run. */
async function discard(path: string): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    console.error(`Could not remove ${path}`);
  }
}

/** `--silent` keeps the committed set and adds one silent move to it. */
const SILENT_FLAG = '--silent';
/** `--grades` keeps the committed set and adds the candles that grade its notes, once their hour is over. */
const GRADES_FLAG = '--grades';

/** `--drafts` keeps the committed set and writes its note drafts again with the live model. */
const DRAFTS_FLAG = '--drafts';

/** `--whoknew` keeps the committed set and adds the Who knew event to it. */
const WHOKNEW_FLAG = '--whoknew';

/**
 * Records one fresh fixture set from the live APIs and replaces `packages/core/fixtures` with it.
 * Reads every key from the environment and writes none of them anywhere.
 * `DEMO_MODE` is forced on for the config only: it makes the evidence collector read the staged
 * files; the live sources below are built by hand and never look at it.
 */
async function main(): Promise<void> {
  const root = fixturesRoot(loadConfig({ ...process.env, DEMO_MODE: 'true' }));
  const silentOnly = process.argv.includes(SILENT_FLAG);
  const gradesOnly = process.argv.includes(GRADES_FLAG);
  const whoknewOnly = process.argv.includes(WHOKNEW_FLAG);
  const draftsOnly = process.argv.includes(DRAFTS_FLAG);
  const staging = await createStaging(root);
  if (silentOnly || gradesOnly || whoknewOnly || draftsOnly)
    await cp(root, staging, { recursive: true });
  const dataDir = await mkdtemp(join(tmpdir(), 'movers-recorder-'));
  let swapped = false;
  const onSignal = (signal: NodeJS.Signals) => {
    restoreInterrupted(root, staging);
    rmSync(staging, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
    process.exit(SIGNAL_EXIT_BASE + constants.signals[signal]);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    const config = loadConfig({
      ...process.env,
      // The Who knew recorder reads the news of the whole category: quiet pools make better events.
      ...(whoknewOnly && {
        COINGECKO_MARKETS_PER_PAGE: process.env.COINGECKO_MARKETS_PER_PAGE ?? '250',
      }),
      DEMO_MODE: 'true',
      MOVERS_FIXTURES_DIR: staging,
      MOVERS_DATA_DIR: dataDir,
    });
    if (!config.angler.apiKey && !gradesOnly && !draftsOnly) {
      throw new Error('ANGLER_API_KEY is empty: the recorder picks tokens that have news');
    }
    console.log(
      config.coingecko.apiKey
        ? 'CoinGecko: keyed API'
        : 'CoinGecko: no key, public API; onchain routes from GeckoTerminal public API',
    );
    const pacer = createPacer(config.recorder);
    const newsOptions = { ...config.angler, timeoutMs: config.httpTimeoutMs };
    const live = {
      coingecko: createCoingeckoSource(config, recordingTransport(config, pacer)),
      news: async (symbol: string, from: Date, to: Date) =>
        (await pacer(() => recordNews(newsOptions, symbol, from, to)))?.json,
      rpc: createRpc(config.solana.rpcUrl, config.httpTimeoutMs),
    };
    const now = new Date();
    const model = config.llm.apiKey && config.llm.model ? createNoteModel(config.llm) : undefined;
    if (!model) console.log('LLM not configured: no note drafts are recorded');
    if (silentOnly && !model)
      throw new Error('LLM is not configured: the silent move needs a note draft');
    if (draftsOnly && !model) throw new Error('LLM is not configured: no draft can be recorded');
    const warn = console.log;
    const manifest = gradesOnly
      ? await recordGrades(config, live, { now, warn })
      : draftsOnly && model
        ? await recordDrafts(config, { model, warn })
        : whoknewOnly
          ? await recordWhoKnew(
              config,
              {
                ...live,
                recentNews: async (from, to, limit) =>
                  (await pacer(() => fetchRecentNews(newsOptions, from, limit, undefined, to)))
                    .items,
                related: (id) => pacer(() => fetchRelated(newsOptions, id)),
              },
              { now, warn },
            )
          : silentOnly && model
            ? await recordSilentMove(config, live, { now, model, warn })
            : await recordFixtures(config, live, {
                now,
                onchainProvider: onchainProvider(config),
                model,
                warn,
              });
    const leftover = await swapIn(root, staging);
    swapped = true;
    if (leftover) console.error(`The old set could not be removed: ${leftover}`);
    console.log(`The set holds ${manifest.tokens.map((t) => t.symbol).join(', ')}`);
    if (manifest.whoknew) console.log(`Who knew event: ${manifest.whoknew.symbol}`);
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await discard(dataDir);
    if (!swapped) await discard(staging);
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
