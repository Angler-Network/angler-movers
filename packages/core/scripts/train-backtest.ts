import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { backtestManifestSchema, backtestRowSchema } from '../src/backtest/index.ts';
import { splitByTime } from '../src/backtest/table/split.ts';
import { loadConfig } from '../src/config/config.ts';
import { callSpecs, FILTER_SPECS, modelRows } from '../src/grade/model/features.ts';
import { toModelFile } from '../src/grade/model/file.ts';
import { type Trained, trainAndEvaluate } from '../src/grade/model/train.ts';
import { writeFileAtomic } from '../src/util/files/atomic-file.ts';
import { MS_PER_SEC } from '../src/util/time.ts';

const config = loadConfig();
const { backtest, backtestModel, grade } = config;
const MODEL_FILE = 'model.json';
const RESULTS_FILE = 'results.json';

const manifest = backtestManifestSchema.parse(
  JSON.parse(await readFile(join(backtest.tableDir, backtest.manifestFile), 'utf8')),
);
const edges = {
  sizeFlatPct: backtest.sizeFlatPct,
  sizeLargePct: backtest.sizeLargePct,
  crashPct: backtest.crashPct,
};
for (const [name, value] of Object.entries(edges)) {
  const recorded = manifest.edges[name as keyof typeof edges];
  if (recorded !== value) {
    throw new Error(`${name} is ${value} in config but ${recorded} in the manifest of the table.`);
  }
}

const table = (await readFile(join(backtest.tableDir, backtest.tableFile), 'utf8'))
  .split('\n')
  .filter(Boolean)
  .map((line) => backtestRowSchema.parse(JSON.parse(line)));
const split = splitByTime(table, backtest.trainShare, grade.delaySec);
if (!split) throw new Error('The table has no rows to split.');

function run(includeToday: boolean): Trained {
  const train = modelRows(split?.train ?? [], edges, { includeToday });
  const test = modelRows(split?.test ?? [], edges, { includeToday });
  return trainAndEvaluate({ train: train.rows, test: test.rows }, callSpecs(train.names), {
    ...backtestModel,
    filterSpecs: FILTER_SPECS,
    embargoMs: grade.delaySec * MS_PER_SEC,
  });
}

const asOf = run(false);
const withToday = run(true);
const days = new Set(split.test.map((row) => row.moveAt.slice(0, 10))).size;

const rates = ({ size, risk, continuation }: Trained) => ({
  size: size.report,
  risk: risk.report,
  continuation: { ...continuation.report, threshold: continuation.threshold },
});

await writeFileAtomic(
  join(backtest.tableDir, MODEL_FILE),
  `${JSON.stringify(toModelFile(asOf), null, 2)}\n`,
);
await writeFileAtomic(
  join(backtest.tableDir, RESULTS_FILE),
  `${JSON.stringify(
    {
      schemaVersion: 1,
      edges: manifest.edges,
      train: asOf.train,
      test: { ...asOf.test, distinctDays: days },
      asOf: rates(asOf),
      // Reads figures of the recording day (holders, authorities, reserve): it measures their leakage, it is not the model.
      withToday: rates(withToday),
    },
    null,
    2,
  )}\n`,
);
console.log(`Wrote ${MODEL_FILE} and ${RESULTS_FILE} to ${backtest.tableDir}.`);
