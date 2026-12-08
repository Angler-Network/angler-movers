import {
  type Config,
  coingeckoSource,
  createEarlyActive,
  createNewsArrival,
  createWhoKnew,
  type EarlyActiveNote,
  earlyActiveMarkdown,
  followedList,
  type NewsEvent,
  renderNote,
  repeatMarkdown,
  resolveScope,
  runTradePoller,
  type WhoKnewNote,
} from '@angler-movers/core';
import { deliver } from '../adapters/index.ts';

const errorName = (error: unknown) => (error instanceof Error ? error.name : 'error');

type Log = { out: (text: string) => void; warn: (text: string) => void };

/** News text comes from third parties: a control character in a title or a URL must not reach the terminal. */
function plain(text: string): string {
  return text.replace(/\p{Cc}/gu, ' ');
}

export function eventLine(event: NewsEvent): string {
  return [
    event.publishedAt,
    event.symbol,
    event.mint,
    `news ${event.newsId}`,
    event.title,
    event.url,
  ]
    .map(plain)
    .join('  ');
}

export function whoKnewLine(note: WhoKnewNote): string {
  return [note.id, note.createdAt, note.token.symbol, `news ${note.news.id}`, note.news.title]
    .map(plain)
    .join('  ');
}

export function earlyLine(note: EarlyActiveNote): string {
  return [note.id, note.createdAt, note.token.symbol, 'early buyers are active']
    .map(plain)
    .join('  ');
}

/**
 * Prints one line per news event, writes a Who knew note for it once the delay after the publication
 * has passed, prints the note's line and posts it to the enabled channels. Live mode also keeps the
 * trade buffer, so the note can reach back before the publication. Demo mode replays the recorded
 * events and returns. Runs until `signal` aborts.
 */
export async function whoknewWatch(config: Config, log: Log, signal: AbortSignal): Promise<void> {
  const source = coingeckoSource(config);
  const whoKnew = createWhoKnew(config, source, log.warn);
  const newsLog = {
    info: (text: string) => log.warn(plain(text)),
    warn: (text: string) => log.warn(plain(text)),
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
  await Promise.all([arrival.run(signal), poller]);
  await watcher.idle();
}

/** The Who knew notes of a news id or a token, as Markdown. */
export async function whoknewShow(
  config: Config,
  query: string,
  out: (text: string) => void,
): Promise<void> {
  const notes = await createWhoKnew(config).find(query);
  for (const note of notes) {
    out(renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl }));
    out(
      `\nWho knew note ${note.id}${note.demo ? ' (demo mode: recorded data, not a complete window)' : ''}.`,
    );
  }
}

/** The wallets among the largest buyers before more than one news item, with the windows read. */
export async function whoknewBuyers(config: Config, out: (text: string) => void): Promise<void> {
  const report = await createWhoKnew(config).repeatBuyers();
  out(repeatMarkdown(report, { coingeckoUrl: config.attribution.coingeckoUrl }));
}

/** The notes of watched wallets buying a token with no news in the Angler feed, and how many wallets are watched. */
export async function whoknewActive(config: Config, out: (text: string) => void): Promise<void> {
  const whoKnew = createWhoKnew(config);
  const early = createEarlyActive(config, whoKnew);
  out(
    earlyActiveMarkdown(await early.list(), {
      coingeckoUrl: config.attribution.coingeckoUrl,
      watched: await early.watched(),
      demo: config.demoMode,
    }),
  );
}
