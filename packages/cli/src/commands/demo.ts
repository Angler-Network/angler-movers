import { type Config, fixturesRoot, readManifest } from '@angler-movers/core';
import type { Out } from '../log.ts';
import { whoknewShow } from './whoknew.ts';

/** The first command of the README: the Who knew note of the news item the recorder picked. */
export async function demo(config: Config, out: Out, terminal: boolean): Promise<void> {
  if (!config.demoMode) throw new Error('demo runs on recorded data. Set DEMO_MODE=true.');
  const { whoknew } = await readManifest(fixturesRoot(config));
  if (!whoknew) throw new Error('The recorded set holds no Who knew event.');
  await whoknewShow(config, String(whoknew.newsId), out, terminal);
}
