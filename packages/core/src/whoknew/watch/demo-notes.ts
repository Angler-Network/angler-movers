import { createNewsArrival, type NewsEvent, type NewsLog } from '../../arrival/index.ts';
import type { Config } from '../../config/config.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { readManifest } from '../../util/files/manifest.ts';
import { type Analyzer, analyseEvents } from '../analysis/analyzer.ts';
import type { WhoKnewNote } from '../note-schema.ts';

const NO_LOG: NewsLog = { info: () => undefined, warn: () => undefined, debug: () => undefined };

/**
 * Demo mode analyses one news event: the one the recorder picked, whose trades it recorded. The
 * other recorded news has no trades from its time, so a note about it would show nothing.
 */
export async function recordedEvent(config: Config, event: NewsEvent): Promise<boolean> {
  const recorded = (await readManifest(fixturesRoot(config))).whoknew;
  return recorded?.newsId === event.newsId && recorded.mint === event.mint;
}

/** The recorded event, analysed on the recorded trades once for each service. Never stored: it is the same every time. */
export function createDemoNotes(
  config: Config,
  source: CoingeckoSource,
  analyzer: Analyzer,
): () => Promise<WhoKnewNote[]> {
  let demo: Promise<WhoKnewNote[]> | undefined;
  return () => {
    demo ??= (async () => {
      const events: NewsEvent[] = [];
      await createNewsArrival(config, (event) => void events.push(event), NO_LOG, source).run(
        AbortSignal.abort(),
      );
      const recorded = await Promise.all(events.map((event) => recordedEvent(config, event)));
      return analyseEvents(
        analyzer,
        events.filter((_, index) => recorded[index]),
      );
    })();
    return demo;
  };
}
