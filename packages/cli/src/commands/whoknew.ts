import {
  type Config,
  coingeckoSource,
  countOlder,
  createEarlyActive,
  createNewsArrival,
  createWhoKnew,
  earlyActiveMarkdown,
  errorName,
  followedList,
  olderNotRead,
  priceAfterUpdated,
  renderNote,
  repeatMarkdown,
  resolveScope,
  runTradePoller,
  WhoKnewNotFoundError,
} from '@angler-movers/core';
import { deliver } from '../adapters/index.ts';
import type { Log, Out } from '../log.ts';
import { withOlder } from '../older.ts';
import { earlyLine, eventLine, plain, whoKnewLine } from './lines.ts';

/**
 * Prints one line per news event, writes a Who knew note for it once the delay after the publication
 * has passed, prints the note's line and posts it to the enabled channels. Live mode also keeps the
 * trade buffer, so the note can reach back before the publication. Demo mode replays the recorded
 * events and returns. Runs until `signal` aborts, or until the news arrival or the trade poller fails
 * (a key Angler rejects): the failure stops the other parts through the same signal, so no timer
 * keeps the process alive after the error line.
 */
export async function whoknewWatch(
  config: Config,
  log: Log,
  outerSignal: AbortSignal,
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
  await Promise.all([stopOnFailure(arrival.run(signal)), stopOnFailure(poller)]);
  await watcher.idle();
}

/** The Who knew notes of a news id or a token, as Markdown. Having none is an answer: it says why. */
export async function whoknewShow(config: Config, query: string, out: Out): Promise<void> {
  const notes = await createWhoKnew(config)
    .find(query)
    .catch((error: unknown) => {
      if (!(error instanceof WhoKnewNotFoundError)) throw error;
      out(error.message);
      return [];
    });
  for (const note of notes) {
    out(renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl }));
    out(
      `\nWho knew note ${note.id}${note.demo ? ' (demo mode: recorded data, not a complete window)' : ''}. ${priceAfterUpdated(note)}`.trimEnd(),
    );
  }
}

/** The wallets among the largest buyers before more than one news item, with the windows read. */
export async function whoknewBuyers(config: Config, out: Out): Promise<void> {
  const report = await createWhoKnew(config).repeatBuyers();
  const { whoKnew } = await countOlder(config);
  out(
    withOlder(
      repeatMarkdown(report, { coingeckoUrl: config.attribution.coingeckoUrl }),
      olderNotRead(report, whoKnew),
    ),
  );
}

/** The notes of watched wallets buying a token with no news in the Angler feed, and how many wallets are watched. */
export async function whoknewActive(config: Config, out: Out): Promise<void> {
  const whoKnew = createWhoKnew(config);
  const early = createEarlyActive(config, whoKnew);
  const text = earlyActiveMarkdown(await early.list(), {
    coingeckoUrl: config.attribution.coingeckoUrl,
    watched: await early.watched(),
    demo: config.demoMode,
  });
  out(withOlder(text, (await countOlder(config)).early));
}
