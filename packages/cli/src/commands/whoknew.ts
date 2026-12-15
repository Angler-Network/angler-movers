import {
  type Config,
  coingeckoSource,
  countOlder,
  createEarlyActive,
  createNewsArrival,
  createRpc,
  createWhoKnew,
  earlyActiveMarkdown,
  earlyActiveTerminal,
  errorName,
  fixturesRoot,
  followedList,
  olderNotRead,
  openActivity,
  priceAfterUpdated,
  readManifest,
  renderNote,
  repeatMarkdown,
  repeatTerminal,
  resolveScope,
  runBackfill,
  runTradePoller,
  type StatusRecorder,
  terminalNote,
  verifyCommit,
} from '@angler-movers/core';
import { deliver } from '../channels/index.ts';
import { errorText, secretsOf } from '../errors.ts';
import type { Log, Out } from '../log.ts';
import { withOlder } from '../older-line.ts';
import { earlyLine, eventLine, plain, whoKnewLine } from './lines.ts';

/**
 * Prints one line per news event, writes a Who knew note for it once the delay after the publication
 * has passed, prints the note's line and posts it to the enabled channels. Live mode also keeps the
 * trade buffer that the "Early buyers are active" notes read; a Who knew note reads its window
 * from the trades range route. Demo mode replays the recorded
 * events and returns. Runs until `signal` aborts, or until the news arrival or the trade poller fails
 * (a key Angler rejects): the failure stops the other parts through the same signal, so no timer
 * keeps the process alive after the error line.
 */
export async function whoknewWatch(
  config: Config,
  log: Log,
  outerSignal: AbortSignal,
  status?: StatusRecorder,
): Promise<void> {
  const failed = new AbortController();
  const signal = AbortSignal.any([outerSignal, failed.signal]);
  const stopOnFailure = (work: Promise<void>) =>
    work.catch((error: unknown) => {
      failed.abort();
      throw error;
    });
  const source = coingeckoSource(config);
  const whoKnew = createWhoKnew(config, source, log.warn);
  const newsLog = {
    info: (text: string) => log.warn(plain(text)),
    warn: (text: string) => log.warn(plain(text)),
    debug: (text: string) => {
      if (config.verbose) log.warn(plain(text));
    },
  };
  const watcher = await whoKnew.watcher({
    log: newsLog,
    signal,
    onNote: async (note) => {
      if (!config.demoMode) await openActivity(config).noteWritten();
      log.out(whoKnewLine(note));
      await deliver(config, { ...note, page: 'who-knew' }, (text) => log.warn(`whoknew: ${text}`));
    },
  });
  const arrival = createNewsArrival(
    config,
    (event) => {
      log.out(eventLine(event));
      watcher.handle(event);
    },
    newsLog,
    source,
  );
  const detector = createEarlyActive(config, whoKnew, source, log.warn).detector();
  const poller = config.demoMode
    ? Promise.resolve()
    : runTradePoller(
        { source, config, warn: log.warn, now: Date.now },
        async () => resolveScope(source, config, await followedList(config, log.warn), log.warn),
        signal,
        async (buffer) => {
          await status?.pass();
          for (const note of await detector.pass(buffer)) {
            log.out(earlyLine(note));
            await deliver(config, { ...note, path: `who-knew/active#${note.id}` }, (text) =>
              log.warn(`early: ${text}`),
            ).catch((error: unknown) =>
              log.warn(`early: note ${note.id} not posted (${errorName(error)})`),
            );
          }
        },
      );
  // The notes of the last days are written (again) in the background; the live news does not wait for them.
  if (!config.demoMode && config.whoKnew.backfillOnStart) void runDayBackfill();
  await Promise.all([stopOnFailure(arrival.run(signal)), stopOnFailure(poller)]);
  await watcher.idle();

  async function runDayBackfill(): Promise<void> {
    const activity = openActivity(config);
    await activity.backfillStarted();
    const result = await runBackfill(config, newsLog, {
      signal,
      onNote: () => activity.noteWritten(),
    }).catch(async (error: unknown) => {
      const why = errorText(error, secretsOf(config));
      log.warn(`whoknew: backfill of the last days failed: ${why}`);
      await activity.backfillEnded({ failed: why });
      return undefined;
    });
    if (result) await activity.backfillEnded(result);
    if (result)
      log.warn(
        `whoknew: backfill of the last days: ${result.items} news items, ${result.written} notes written, ${result.calls} CoinGecko calls${result.stoppedByBudget ? ', stopped at the call limit (it goes on at the next start)' : ''}.`,
      );
  }
}

/** The Who knew notes of a news id or a token, as Markdown. */
export async function whoknewShow(
  config: Config,
  query: string,
  out: Out,
  terminal: boolean,
): Promise<void> {
  const notes = await createWhoKnew(config).find(query);
  const coingeckoUrl = config.attribution.coingeckoUrl;
  const rules = { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd };
  for (const note of notes) {
    out(
      terminal
        ? terminalNote(note, rules, { coingeckoUrl, solana: config.solana })
        : renderNote(note, 'markdown', { coingeckoUrl }),
    );
    out(
      `\nWho knew note ${note.id}${note.demo ? ' (demo mode: recorded data)' : ''}. ${priceAfterUpdated(note)}`.trimEnd(),
    );
  }
}

/** The first command of the README: the Who knew note of the news item the recorder picked. */
export async function demo(config: Config, out: Out, terminal: boolean): Promise<void> {
  if (!config.demoMode) throw new Error('demo runs on recorded data. Set DEMO_MODE=true.');
  const { whoknew } = await readManifest(fixturesRoot(config));
  if (!whoknew) throw new Error('The recorded set holds no Who knew event.');
  await whoknewShow(config, String(whoknew.newsId), out, terminal);
}

/** The wallets among the largest buyers before more than one news item, with the windows read. */
export async function whoknewBuyers(config: Config, out: Out, terminal = false): Promise<void> {
  const report = await createWhoKnew(config).repeatBuyers();
  const { whoKnew } = await countOlder(config);
  const { coingeckoUrl } = config.attribution;
  out(
    withOlder(
      terminal
        ? repeatTerminal(report, { coingeckoUrl })
        : repeatMarkdown(report, { coingeckoUrl }),
      olderNotRead(report, whoKnew),
    ),
  );
}

/** The notes of watched wallets buying a token with no news in the Angler feed, and how many wallets are watched. */
export async function whoknewActive(config: Config, out: Out, terminal = false): Promise<void> {
  const whoKnew = createWhoKnew(config);
  const early = createEarlyActive(config, whoKnew);
  const render = terminal ? earlyActiveTerminal : earlyActiveMarkdown;
  const text = render(await early.list(), {
    coingeckoUrl: config.attribution.coingeckoUrl,
    watched: await early.watched(),
    demo: config.demoMode,
  });
  out(withOlder(text, (await countOlder(config)).early));
}

/** Writes the Who knew notes of the last days of news and prints what it read, wrote, skipped and cost. */
export async function whoknewBackfill(
  config: Config,
  log: Log,
  options: { days?: number | undefined; maxCalls?: number | undefined },
  out: Out,
): Promise<void> {
  const result = await runBackfill(
    config,
    { info: log.warn, warn: log.warn, debug: () => undefined },
    options,
  );
  const stored = result.alreadyStored;
  out(
    [
      `Backfill: ${result.items} news items (${result.alreadyDone} read in an earlier run), ${result.events} events, ${result.written} notes written.`,
      stored > 0
        ? `${stored} ${stored === 1 ? 'event already had' : 'events already had'} a note.`
        : undefined,
      ...result.unwritten.map(
        ({ newsId, symbol, reason }) => `No note for news ${newsId} ${symbol}: ${reason}.`,
      ),
      `CoinGecko calls: ${result.calls}.${result.stoppedByBudget ? ' Stopped at the call limit: run it again to go on.' : ''}`,
    ]
      .filter((line) => line !== undefined)
      .join('\n'),
  );
}

/** The hash of each note of a news id or a token as it is now, against the hash in the memo that the chain holds. */
export async function whoknewVerify(config: Config, query: string, out: Out): Promise<void> {
  const rpc = createRpc(config.noteCommit.rpcUrl, config.httpTimeoutMs);
  for (const note of await createWhoKnew(config).find(query)) {
    const result = await verifyCommit(note, rpc);
    switch (result.kind) {
      case 'no-commit':
        out(
          `Note ${note.id}: no record on chain (NOTE_COMMIT_SECRET_KEY was not set when it was stored).`,
        );
        break;
      case 'no-record':
        out(
          `Note ${note.id}: nothing to verify, the memo was not ${result.status === 'skipped' ? 'sent (the hourly limit was reached)' : 'sent (the send failed)'}.`,
        );
        break;
      case 'not-found':
        out(
          `Note ${note.id}: the node does not hold the transaction ${result.signature}. It may not be confirmed yet, or NOTE_COMMIT_RPC_URL names another cluster.`,
        );
        break;
      case 'checked':
        out(
          [
            `Note ${note.id}: ${result.match ? 'the hash matches' : 'the hash does NOT match'}.`,
            `  memo on chain    ${result.onChain ?? 'not a memo of this agent'}`,
            `  stored in note   ${result.stored}`,
            `  computed now     ${result.recomputed}`,
            `  transaction      ${result.signature}${result.blockTime ? ` (block time ${result.blockTime})` : ''}`,
          ].join('\n'),
        );
        break;
    }
  }
}
