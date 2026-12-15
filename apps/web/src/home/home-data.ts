import type { Config, Note, WhoKnewNote } from '@angler-movers/core';
import { demoWallets, readStatus } from '../core.ts';
import { kept } from '../lib/cache/kept.ts';
import { poolOf, type TokenMarket, tokenMarkets } from '../markets/markets.ts';
import { groupByToken, listMoving, type TokenMoves } from '../markets/moving.ts';
import { withYoungPools } from '../markets/moving-tabs.ts';
import { listNotes } from '../notes/notes.ts';
import type { AgentView } from '../run/agent-run.ts';
import { agentView } from '../run/agent-run.ts';
import { listWhoKnew, repeatBuyersReport } from '../who-knew/who-knew.ts';
import { strongestRecent } from '../who-knew/who-knew-view.ts';
import { mostSharedTransaction, watcherNote } from './home-proof.ts';

type Status = Awaited<ReturnType<typeof readStatus>>;
type SharedTx = ReturnType<typeof mostSharedTransaction>;

/** What the home page reads from the store, CoinGecko and Solana, whatever tab or page the visitor asks for. */
export interface HomeData {
  all: Note[];
  whoKnew: WhoKnewNote[];
  moving: number;
  perToken: TokenMoves[];
  markets: Map<string, TokenMarket>;
  status: Status;
  agent: AgentView;
  sharedTx: SharedTx;
  watched: Note | undefined;
  strongest: WhoKnewNote | undefined;
  example: Awaited<ReturnType<typeof demoWallets>>[number] | undefined;
}

async function buildHome(config: Config): Promise<HomeData> {
  const [all, whoKnew] = await Promise.all([listNotes(config), listWhoKnew(config)]);
  const moving = await listMoving(config, all);
  const perToken = groupByToken(moving);
  const read = await tokenMarkets(
    config,
    perToken.map(({ item }) => ({
      mint: item.move.token.mint,
      pool: poolOf((item.pool ?? item.liquidity)?.source.url),
    })),
  );
  const [status, agent, repeat, [example]] = await Promise.all([
    readStatus(config),
    agentView(config),
    // The link is extra: when the report cannot be read the page shows without it.
    repeatBuyersReport(config).catch((error: unknown) => {
      console.warn(`The shared transaction link was left out: ${String(error)}`);
      return { buyers: [] };
    }),
    config.demoMode ? demoWallets(config) : Promise.resolve([]),
  ]);
  const now = Date.now();
  return {
    all,
    whoKnew,
    moving: moving.length,
    perToken,
    markets: withYoungPools(read, perToken, now),
    status,
    agent,
    sharedTx: mostSharedTransaction(repeat.buyers),
    watched: watcherNote(agent.fromNotes ? [] : agent.finished, all),
    strongest: strongestRecent(whoKnew, config, now),
    example,
  };
}

/**
 * The home page's data, kept in the process for `webHomeCacheSec`. A visit past it is served the
 * kept copy while one new build runs, so no visit waits for the store, CoinGecko or the Solana node;
 * only the first visit after a start waits, and `instrumentation.ts` builds it then. The clock the
 * agent strip counts from is the time of the visit, not of the build.
 */
export async function homeData(config: Config): Promise<HomeData> {
  const data = await kept('home', config.webHomeCacheSec, () => buildHome(config));
  return { ...data, agent: { ...data.agent, now: new Date().toISOString() } };
}
