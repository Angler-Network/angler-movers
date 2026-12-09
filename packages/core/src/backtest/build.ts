import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../atomic-file.ts';
import type { Config } from '../config.ts';
import {
  candlesFileSchema,
  type RawStore,
  tokenInfoFileSchema,
  tradesFileSchema,
  universeFileSchema,
} from './raw.ts';
import { replayMoves } from './replay.ts';
import { buildRow } from './row.ts';
import type { BacktestManifest, BacktestRow } from './row-schema.ts';
import { buildSeries } from './series.ts';
import { scanSettings } from './settings.ts';
import { splitByTime } from './split.ts';

/** Rebuilds the table from the raw recordings with no CoinGecko call. */
export async function buildRows(
  config: Config,
  raw: RawStore,
  recordedAt: Date,
): Promise<BacktestRow[]> {
  const universe = (await raw.read('pools', universeFileSchema))?.pools ?? [];
  const settings = scanSettings(config, recordedAt);
  const rows: BacktestRow[] = [];
  for (const pool of universe) {
    const file = await raw.read(`candles/${pool.pool}`, candlesFileSchema);
    const series = file && buildSeries(file.candles, config.grade.candleSec, file.complete);
    if (!series) continue;
    const token = { symbol: pool.symbol, name: pool.name, mint: pool.mint };
    const moves = replayMoves(series, token, settings.replay, settings.fromSec, settings.toSec);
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
        minTrades: config.grade.thresholds.minTrades,
        ...(info && { info }),
        ...(trades && { trades }),
      });
      if (row) rows.push(row);
    }
  }
  return rows.sort((a, b) => a.moveAt.localeCompare(b.moveAt) || a.id.localeCompare(b.id));
}

function manifestOf(
  config: Config,
  rows: readonly BacktestRow[],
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
      flatPct: grade.thresholds.flatPct,
      largePct: grade.thresholds.largePct,
      minVolume24hUsd: backtest.minVolume24hUsd,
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
  rows: readonly BacktestRow[],
  recordedAt: Date,
  calls: number,
): Promise<BacktestManifest> {
  const { tableDir, tableFile, manifestFile } = config.backtest;
  await mkdir(tableDir, { recursive: true });
  await writeFile(
    join(tableDir, tableFile),
    rows.map((row) => `${JSON.stringify(row)}\n`).join(''),
  );
  const manifest = manifestOf(config, rows, recordedAt, calls);
  await writeFileAtomic(join(tableDir, manifestFile), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
