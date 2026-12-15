import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from '../../config/config.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import {
  candlesFileSchema,
  type RawStore,
  tokenInfoFileSchema,
  tradesFileSchema,
  universeFileSchema,
} from '../record/raw.ts';
import { replayMoves, spreadMoves } from '../replay/replay.ts';
import { buildSeries } from '../replay/series.ts';
import { scanSettings } from '../replay/settings.ts';
import { buildRow } from './row.ts';
import type { BacktestManifest, BacktestRow } from './row-schema.ts';
import { splitByTime } from './split.ts';

export interface BuiltTable {
  rows: BacktestRow[];
  /** Moves the replay found, before the cap for each pool. */
  movesFound: number;
}

const DAY_LENGTH = 'YYYY-MM-DD'.length;

/** Rows sorted by time, at most `cap` for each UTC day, the ones of a busy day evenly spaced. */
function capPerDay(rows: readonly BacktestRow[], cap: number): BacktestRow[] {
  const byDay = Map.groupBy(rows, (row) => row.moveAt.slice(0, DAY_LENGTH));
  return [...byDay.values()].flatMap((day) => spreadMoves(day, cap));
}

/** Rebuilds the table from the raw recordings with no CoinGecko call. */
export async function buildRows(
  config: Config,
  raw: RawStore,
  recordedAt: Date,
): Promise<BuiltTable> {
  const universe = (await raw.read('pools', universeFileSchema))?.pools ?? [];
  const settings = scanSettings(config, recordedAt);
  const rows: BacktestRow[] = [];
  let movesFound = 0;
  for (const pool of universe) {
    const file = await raw.read(`candles/${pool.pool}`, candlesFileSchema);
    const series = file && buildSeries(file.candles, config.grade.candleSec, file.complete);
    if (!series) continue;
    const token = { symbol: pool.symbol, name: pool.name, mint: pool.mint };
    const found = replayMoves(series, token, settings.replay, settings.fromSec, settings.toSec);
    movesFound += found.length;
    const moves = spreadMoves(found, config.backtest.maxMovesPerPool);
    if (moves.length === 0) continue;
    const info = await raw.read(`token-info/${pool.mint}`, tokenInfoFileSchema);
    const trades = await raw.read(`trades/${pool.pool}`, tradesFileSchema);
    for (const move of moves) {
      const row = buildRow({
        pool,
        series,
        move,
        windowsSec: config.detector.windowsSec,
        grade: config.grade,
        minTrades: config.backtest.minTrades,
        ...(info && { info }),
        ...(trades && { trades }),
      });
      if (row) rows.push(row);
    }
  }
  rows.sort((a, b) => a.moveAt.localeCompare(b.moveAt) || a.id.localeCompare(b.id));
  return { rows: capPerDay(rows, config.backtest.maxMovesPerDay), movesFound };
}

function manifestOf(
  config: Config,
  { rows, movesFound }: BuiltTable,
  recordedAt: Date,
  calls: number,
): BacktestManifest {
  const { backtest, grade, detector } = config;
  const split = splitByTime(rows, backtest.trainShare, grade.delaySec);
  const byWindow: Record<string, number> = {};
  for (const row of rows) byWindow[row.window] = (byWindow[row.window] ?? 0) + 1;
  return {
    schemaVersion: 1,
    recordedAt: recordedAt.toISOString(),
    firstMoveAt: rows[0]?.moveAt ?? recordedAt.toISOString(),
    lastMoveAt: rows.at(-1)?.moveAt ?? recordedAt.toISOString(),
    rows: rows.length,
    movesFound,
    graded: rows.filter((r) => r.label.status === 'graded').length,
    pools: new Set(rows.map((r) => r.pool)).size,
    tokens: new Set(rows.map((r) => r.mint)).size,
    daysCovered: new Set(rows.map((r) => r.moveAt.slice(0, 10))).size,
    rowsByWindow: byWindow,
    rowsWithTrades: rows.filter((r) => r.trades !== null).length,
    coingeckoCalls: calls,
    settings: {
      thresholdPct: detector.thresholdPct,
      windowsSec: detector.windowsSec,
      horizonSec: grade.delaySec,
      candleSec: grade.candleSec,
      maxCandleAgeSec: grade.maxCandleAgeSec,
      flatPct: backtest.sizeFlatPct,
      largePct: backtest.sizeLargePct,
      minVolume24hUsd: backtest.minVolume24hUsd,
      maxMovesPerPool: backtest.maxMovesPerPool,
      maxMovesPerDay: backtest.maxMovesPerDay,
      scanSec: backtest.scanSec,
    },
    edges: {
      sizeFlatPct: backtest.sizeFlatPct,
      sizeLargePct: backtest.sizeLargePct,
      crashPct: backtest.crashPct,
      trainRows: split?.train.length ?? 0,
      trainUntil: split?.train.at(-1)?.moveAt ?? recordedAt.toISOString(),
    },
  };
}

/** Writes the table (one row a line, oldest first) and its manifest to the committed folder. */
export async function writeTable(
  config: Config,
  table: BuiltTable,
  recordedAt: Date,
  calls: number,
): Promise<BacktestManifest> {
  const { tableDir, tableFile, manifestFile } = config.backtest;
  await mkdir(tableDir, { recursive: true });
  await writeFile(
    join(tableDir, tableFile),
    table.rows.map((row) => `${JSON.stringify(row)}\n`).join(''),
  );
  const manifest = manifestOf(config, table, recordedAt, calls);
  await writeFileAtomic(join(tableDir, manifestFile), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
