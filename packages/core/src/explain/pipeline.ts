import type { Config } from '../config.ts';
import { type Detection, scanMoves } from '../detect/index.ts';
import { collectEvidence, type EvidenceSources } from '../evidence/index.ts';
import { withNoteChange } from '../evidence/move-change.ts';
import type { Evidence, Move, Note } from '../model.ts';
import { loadDemoFixture, type NoteModel, writeNote } from '../note/index.ts';
import { silentSettings } from '../silent/index.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { createChainSource } from '../sources/solana/index.ts';
import { createNoteStore, type NoteStore } from '../store/index.ts';
import { MS_PER_SEC } from '../time.ts';
import { demoOnly } from './demo-only.ts';
import { resolveMove } from './resolve.ts';

export class NoGroundedNoteError extends Error {
  override name = 'NoGroundedNoteError';
}

export interface Pipeline {
  store: NoteStore;
  /**
   * Resolves a symbol or a mint, explains its current move, stores the note. The move is the
   * window asked for, else the largest change of the token. A note of the same token (and of the
   * window asked for) that is younger than its window is returned instead of a new one: the note a
   * detector scan wrote keeps its window.
   */
  explain(query: string, window?: Move['window']): Promise<Note>;
  /** The moves the detector has not reported yet; commit each one once its note is stored. */
  detect(warn?: (message: string) => void): Promise<Detection>;
  /** Null when the model wrote no grounded draft: nothing is stored then. */
  explainMove(move: Move): Promise<Note | null>;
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

  const collectFor = (move: Move) =>
    collectEvidence(move, sources, config.evidence, { silent: silentSettings(config) });

  async function explainMove(move: Move): Promise<Note | null> {
    // Demo mode shows the recorded evidence, so collecting it would be wasted calls.
    const evidence = config.demoMode ? [] : await collectFor(move);
    const note = await writeNote(config, withNoteChange(move, evidence), evidence, model);
    if (note) await store.save(note);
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
    explainMove,
    evidence: (query, window) =>
      demoOnly(config, query, async () => {
        const move = await resolveMove(config, coingecko, query, new Date(), window);
        if (config.demoMode) {
          const recorded = await loadDemoFixture(config, move);
          return { move: recorded.move, evidence: [...recorded.evidence] };
        }
        return { move, evidence: await collectFor(move) };
      }),
    detect: (warn) => scanMoves(config, coingecko, warn ? { warn } : {}),
    explain: (query, window) =>
      demoOnly(config, query, async () => {
        const move = await resolveMove(config, coingecko, query, new Date(), window);
        const recent = await recentNote(move.token.mint, window);
        if (recent) return recent;
        const note = await explainMove(move);
        if (!note) throw new NoGroundedNoteError(`No grounded note for ${move.token.symbol}.`);
        return note;
      }),
  };
}
