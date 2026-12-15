import type { Config } from '../config/config.ts';
import type { Evidence, Move, Note } from '../data-model.ts';
import { type Detection, scanMoves } from '../detect/index.ts';
import { collectEvidence, type EvidenceSources } from '../evidence/index.ts';
import { noteMove, withNoteChange } from '../evidence/items/move-change.ts';
import { silentSettings } from '../evidence/silent/index.ts';
import { expectCalls } from '../grade/index.ts';
import { createMoveCardStore, moveCardOf } from '../moving-now/index.ts';
import { loadDemoFixture, type NoteModel, writeNote } from '../note/index.ts';
import { newsWords, type RunProgress } from '../run-log/index.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { createChainSource } from '../sources/solana/index.ts';
import { createNoteStore, type NoteStore } from '../store/index.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { demoOnly, recordedWindowOnly } from './demo-only.ts';
import { resolveMove } from './resolve.ts';

export class NoGroundedNoteError extends Error {
  override name = 'NoGroundedNoteError';
}

/** The move is real but its note would not show it: nothing is written, and the move is done. */
export class MoveSkippedError extends Error {
  override name = 'MoveSkippedError';
}

export interface Pipeline {
  store: NoteStore;
  /**
   * Resolves a symbol or a mint, explains its current move, stores the note. The move is the
   * window asked for, else the largest change of the token. A note of the same token (and of the
   * window asked for) that is younger than its window is returned instead of a new one: the note a
   * detector scan wrote keeps its window. With `force` the stored note is not returned and a new
   * one is written: a note written while a source failed would otherwise stay for its whole window.
   */
  explain(
    query: string,
    window?: Move['window'],
    options?: { force?: boolean; progress?: RunProgress },
  ): Promise<Note>;
  /**
   * The move of a symbol or a mint and its note when one is younger than its window: what a page
   * opens at once instead of writing a new note. A few CoinGecko calls, no model call.
   */
  fresh(query: string): Promise<{ move: Move; note?: Note }>;
  /** The moves the detector has not reported yet; commit each one once its note is stored. */
  detect(warn?: (message: string) => void): Promise<Detection>;
  /**
   * Null when the model wrote no grounded draft: nothing is stored then. Throws `MoveSkippedError`
   * when the evidence does not show the move (no change, under the threshold, or the other way) or
   * when a note of the token and the window is younger than its window (`explain` wrote it, or an
   * earlier pass did): no model call is made.
   */
  explainMove(move: Move, progress?: RunProgress): Promise<Note | null>;
  /** The numbered evidence for a symbol or a mint. Demo mode returns the recorded evidence a note cites. */
  evidence(query: string, window?: Move['window']): Promise<{ move: Move; evidence: Evidence[] }>;
}

/** What the pipeline reads from. Tests give it fakes; `defaultDeps` builds the real ones. */
export interface PipelineDeps {
  coingecko: CoingeckoSource;
  sources: EvidenceSources;
  /** Writes the drafts. Without it, live mode builds the model from `config.llm`. */
  model?: NoteModel;
}

function defaultDeps(config: Config): PipelineDeps {
  const coingecko = coingeckoSource(config);
  return {
    coingecko,
    sources: { coingecko, chain: createChainSource(config), news: createNewsSource(config) },
  };
}

/** One instance per process: the CoinGecko source keeps a response cache. */
export function createPipeline(config: Config, deps: PipelineDeps = defaultDeps(config)): Pipeline {
  const { coingecko, sources, model } = deps;
  const store = createNoteStore(config);
  const cards = createMoveCardStore(config);

  const collectFor = (move: Move) =>
    collectEvidence(move, sources, config.evidence, {
      silent: silentSettings(config),
      nameNews: config.angler,
      subjectFields: config.arrival.subjectFields,
      split: { flatPct: config.backtest.sizeFlatPct },
    });

  /** `checked`: a move the detector found must be shown by its evidence; one a user asked for is explained as it is. */
  async function explainWith(
    move: Move,
    checked: boolean,
    progress?: RunProgress,
  ): Promise<Note | null> {
    // Demo mode shows the recorded evidence, so collecting it would be wasted calls.
    const evidence = config.demoMode ? [] : await collectFor(move);
    await progress?.collected(newsWords(evidence), evidence.length);
    const noted =
      checked && !config.demoMode
        ? noteMove(move, evidence, config.detector.thresholdPct)
        : { move: withNoteChange(move, evidence) };
    if ('skip' in noted) throw new MoveSkippedError(noted.skip);
    // Kept before the model is asked, so a page shows the move while the model is down.
    if (!config.demoMode) {
      await cards.save(
        moveCardOf(noted.move, evidence, {
          at: new Date().toISOString(),
          demo: false,
          marketShare: config.evidence.marketShare,
        }),
      );
    }
    await progress?.writing();
    const note = await writeNote(config, noted.move, evidence, model, coingecko);
    if (note) {
      await store.save(note);
      await progress?.stored(note.evidence.length);
    }
    return note;
  }

  /** A note of the token that is younger than its own window, in the window asked for if one is. */
  async function recentNote(mint: string, window?: Move['window']): Promise<Note | undefined> {
    const now = Date.now();
    return (await store.list()).find(
      (note) =>
        note.demo === config.demoMode &&
        note.move.token.mint === mint &&
        (!window || note.move.window === window) &&
        now - Date.parse(note.createdAt) <
          config.detector.windowsSec[note.move.window] * MS_PER_SEC,
    );
  }

  return {
    store,
    explainMove: async (move, progress) => {
      const recent = await recentNote(move.token.mint, move.window);
      if (recent) {
        throw new MoveSkippedError(
          `already explained in note ${recent.id}, its window is not over`,
        );
      }
      return explainWith(move, true, progress);
    },
    evidence: (query, window) =>
      demoOnly(config, query, async () => {
        const move = await resolveMove(config, coingecko, query, new Date(), window);
        // The note cites the signs its calls name after the evidence it was written from; the list holds them too.
        const withCalls = async (shown: Move, items: readonly Evidence[]) => [
          ...items,
          ...((await expectCalls(items, shown, config, coingecko))?.evidence ?? []),
        ];
        if (config.demoMode) {
          const recorded = await loadDemoFixture(config, move);
          return {
            move: recorded.move,
            evidence: await withCalls(recorded.move, recorded.evidence),
          };
        }
        const evidence = await collectFor(move);
        const shown = withNoteChange(move, evidence);
        return { move: shown, evidence: await withCalls(shown, evidence) };
      }),
    fresh: (query) =>
      demoOnly(config, query, async () => {
        const move = await resolveMove(config, coingecko, query, new Date());
        const note = await recentNote(move.token.mint);
        return note ? { move, note } : { move };
      }),
    detect: (warn) => scanMoves(config, coingecko, warn ? { warn } : {}),
    explain: (query, window, { force = false, progress } = {}) =>
      demoOnly(config, query, async () => {
        const move = await resolveMove(config, coingecko, query, new Date(), window);
        if (config.demoMode && window) await recordedWindowOnly(config, move);
        const recent = force ? undefined : await recentNote(move.token.mint, window);
        if (recent) return recent;
        const note = await explainWith(move, false, progress);
        if (!note) throw new NoGroundedNoteError(`No grounded note for ${move.token.symbol}.`);
        return note;
      }),
  };
}
