import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Config } from '../config/config.ts';
import {
  type Evidence,
  type Move,
  type Note,
  type NoteDraft,
  noteDraftSchema,
} from '../data-model.ts';
import { leftOutSection, silentSection, unreadSection } from '../evidence/silent/index.ts';
import { splitSection } from '../evidence/split/section.ts';
import { type Calls, expectCalls } from '../grade/index.ts';
import { NOTE_FORMATS } from '../store/format.ts';
import { candleCoverageSentence } from './checks/candle-coverage.ts';
import { checkConsistency } from './checks/consistency.ts';
import { checkFigureKinds } from './checks/figure-kind.ts';
import { youngPoolSentence } from './checks/young-pool.ts';
import { loadDemoFixture } from './demo.ts';
import { checkGrounding, type GroundingIssue } from './grounding.ts';
import type { Feedback } from './llm/prompt.ts';
import { createNoteModel, type NoteModel } from './llm/provider.ts';
import { callSection } from './render/call-section.ts';
import { moveHeadline } from './render/headline.ts';
import { assertGrounded } from './render/sections.ts';

/** The first try plus one retry that shows the model its errors. */
const MAX_ATTEMPTS = 2;

type Outcome = { ok: true; draft: NoteDraft } | { ok: false; issues: GroundingIssue[] };

/**
 * A draft whose only fault is sentences that repeat what the agent states itself (the creation of a
 * young pool), without them; undefined when another fault remains or no sentence would be left.
 * Leaving a sentence out never adds a claim, and the draft is checked again in full.
 */
function withoutRepeats(
  draft: NoteDraft,
  issues: readonly GroundingIssue[],
): NoteDraft | undefined {
  if (!issues.every((issue) => issue.droppable && issue.where.startsWith('sentence ')))
    return undefined;
  const dropped = new Set(issues.map((issue) => Number(issue.where.slice('sentence '.length)) - 1));
  const sentences = draft.sentences.filter((_, index) => !dropped.has(index));
  return sentences.length > 0 ? { ...draft, sentences } : undefined;
}

function validate(raw: unknown, evidence: readonly Evidence[]): Outcome {
  const parsed = noteDraftSchema.safeParse(raw);
  if (!parsed.success) {
    const problem = `the output does not match the note shape: ${z.prettifyError(parsed.error)}`;
    return { ok: false, issues: [{ where: 'output', problem }] };
  }
  const draft = { ...parsed.data, headline: moveHeadline(evidence) ?? parsed.data.headline };
  const grounding = checkGrounding(draft, evidence);
  if (!grounding.ok) return grounding;
  const issues = [...checkFigureKinds(draft, evidence), ...checkConsistency(draft, evidence)];
  if (issues.length > 0) {
    const mended = withoutRepeats(draft, issues);
    return mended ? validate(mended, evidence) : { ok: false, issues };
  }
  const added = [youngPoolSentence(evidence), candleCoverageSentence(evidence)].flatMap(
    (sentence) => (sentence ? [sentence] : []),
  );
  return { ok: true, draft: { ...draft, sentences: [...added, ...draft.sentences] } };
}

const REJECTION_CHARS = 160;
const rejections = new Map<string, string>();

/** Why the last draft for a token failed the checks, in one line: what the run log says of a note not written. */
export const draftRejection = (mint: string): string | undefined => rejections.get(mint);

/** Returns a grounded draft, or null when the model fails the check on every attempt. */
export async function writeDraft(
  move: Move,
  evidence: readonly Evidence[],
  model: NoteModel,
): Promise<NoteDraft | null> {
  let feedback: Feedback | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const raw = await model.draft(move, evidence, feedback);
    const outcome = validate(raw, evidence);
    if (outcome.ok) return outcome.draft;
    feedback = { previous: raw, issues: outcome.issues };
  }
  const [first] = feedback?.issues ?? [];
  if (first) {
    rejections.set(move.token.mint, `${first.where}: ${first.problem}`.slice(0, REJECTION_CHARS));
  }
  return null;
}

type Source = { move: Move; evidence: readonly Evidence[]; model: NoteModel };

/** Demo mode shows the recorded move, evidence and draft together, so the note agrees with itself. */
async function demoSource(config: Config, move: Move): Promise<Source> {
  const fixture = await loadDemoFixture(config, move);
  return {
    move: fixture.move,
    evidence: fixture.evidence,
    model: { draft: async () => fixture.draft },
  };
}

/**
 * A note, or null when no grounded draft exists: an ungrounded note is never returned.
 * In demo mode the move and evidence arguments give way to the recorded ones (the move only picks the token).
 * `coingecko` reads the candles the three calls are computed from; without it the note states no call.
 */
export async function writeNote(
  config: Config,
  move: Move,
  evidence: readonly Evidence[],
  model?: NoteModel,
  coingecko?: Parameters<typeof expectCalls>[3],
): Promise<Note | null> {
  const source: Source = model
    ? { move, evidence, model }
    : config.demoMode
      ? await demoSource(config, move)
      : { move, evidence, model: createNoteModel(config.llm) };
  const draft = await writeDraft(source.move, source.evidence, source.model);
  if (!draft) return null;
  const calls: Calls | undefined =
    coingecko && (await expectCalls(source.evidence, source.move, config, coingecko));
  const sections = [
    silentSection(source.evidence, { demo: config.demoMode }) ?? unreadSection(source.evidence),
    leftOutSection(source.evidence),
    splitSection(source.evidence),
    callSection(
      calls?.expectation,
      calls?.record,
      calls?.crash,
      source.move.changePct <= -config.backtest.crashPct,
    ),
  ].filter((section) => section !== undefined);
  const note: Note = {
    id: randomUUID(),
    move: source.move,
    draft,
    ...(sections.length > 0 && { sections }),
    evidence: [...source.evidence, ...(calls?.evidence ?? [])],
    ...(calls && { expectation: calls.expectation }),
    format: NOTE_FORMATS.move,
    createdAt: new Date().toISOString(),
    demo: config.demoMode,
  };
  assertGrounded(note);
  return note;
}
