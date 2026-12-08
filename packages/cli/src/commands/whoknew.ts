import { type Config, createNewsArrival, type NewsEvent } from '@angler-movers/core';

type Log = { out: (text: string) => void; warn: (text: string) => void };

/** News titles come from third parties: a control character in one must not reach the terminal. */
function plain(text: string): string {
  return text.replace(/\p{Cc}/gu, ' ');
}

export function eventLine(event: NewsEvent): string {
  return [
    event.publishedAt,
    event.symbol,
    event.mint,
    `news ${event.newsId}`,
    plain(event.title),
    event.url,
  ].join('  ');
}

/** Prints one line per news event until `signal` aborts; demo mode prints the recorded ones and ends. */
export async function whoknewWatch(config: Config, log: Log, signal: AbortSignal): Promise<void> {
  const arrival = createNewsArrival(config, (event) => log.out(eventLine(event)), {
    info: (text) => log.warn(plain(text)),
    warn: (text) => log.warn(plain(text)),
  });
  await arrival.run(signal);
}
