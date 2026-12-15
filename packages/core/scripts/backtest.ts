import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBudget } from '../src/backtest/record/budget.ts';
import { createClient } from '../src/backtest/record/client.ts';
import { createRawStore } from '../src/backtest/record/raw.ts';
import { record } from '../src/backtest/record/record.ts';
import { buildRows, writeTable } from '../src/backtest/table/build.ts';
import { trainEdges } from '../src/backtest/table/edges.ts';
import { splitByTime } from '../src/backtest/table/split.ts';
import { loadConfig } from '../src/config/config.ts';

const USAGE = 'usage: backtest <record | build | edges>';

/**
 * `record` reads CoinGecko (the Pro key from COINGECKO_API_KEY) into `<dataDir>/backtest`, counting every
 * call. `build` turns the recordings into `backtest/moves.jsonl` with no call. `edges` prints the size
 * edges and the crash size that the train rows suggest, for the config.
 */
async function main(): Promise<void> {
  const command = process.argv[2];
  const config = loadConfig({ ...process.env, DEMO_MODE: 'true' });
  const root = join(config.dataDir, config.backtest.rawDir);
  mkdirSync(root, { recursive: true });
  const budget = openBudget(join(root, 'state.json'), config.backtest.maxCalls, new Date());
  const raw = createRawStore(root);
  const log = (line: string) => console.log(line);

  if (command === 'record') {
    await record({ config, client: createClient(config, budget), budget, raw, log });
  } else if (command === 'build') {
    const table = await buildRows(config, raw, budget.recordedAt);
    const manifest = await writeTable(config, table, budget.recordedAt, budget.calls());
    log(JSON.stringify(manifest, null, 2));
  } else if (command === 'edges') {
    const { rows } = await buildRows(config, raw, budget.recordedAt);
    const split = splitByTime(rows, config.backtest.trainShare, config.grade.delaySec);
    if (!split) throw new Error('no rows to split');
    log(
      JSON.stringify({ trainUntil: split.testStart, ...trainEdges(split.train, config.backtest) }),
    );
  } else {
    console.error(USAGE);
    process.exitCode = 2;
  }
  log(`CoinGecko calls so far: ${budget.calls()} (limit ${config.backtest.maxCalls})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : 'failed');
  process.exitCode = 1;
});
