import type { Evidence, NoteDraft } from '../data-model.ts';

/** A new regex per call: a shared /g regex would keep `lastIndex` state between uses. */
export const placeholderPattern = (): RegExp => /\{(e\d+)\}/g;

export type GroundingIssue = {
  where: 'headline' | 'output' | `sentence ${number}`;
  problem: string;
  /** The sentence only repeats what the agent states itself: leaving it out mends the note. */
  droppable?: true;
};

export type GroundingResult = { ok: true } | { ok: false; issues: GroundingIssue[] };

export function placeholderIds(text: string): string[] {
  return Array.from(text.matchAll(placeholderPattern()), (match) => match[1] ?? '');
}

/** The text with every well-formed placeholder removed: what is left must carry no figure. */
function withoutPlaceholders(text: string): string {
  return text.replace(placeholderPattern(), '');
}

function checkText(
  where: GroundingIssue['where'],
  text: string,
  known: ReadonlySet<string>,
): GroundingIssue[] {
  const issues: GroundingIssue[] = [];
  const rest = withoutPlaceholders(text);
  const numerals = rest.match(/\p{N}+/gu);
  if (numerals) {
    issues.push({
      where,
      problem: `numerals outside a placeholder: ${numerals.join(', ')}. Write every figure as a {eN} placeholder.`,
    });
  }
  if (/[{}]/.test(rest)) {
    issues.push({ where, problem: 'malformed placeholder: use exactly {eN}, for example {e3}.' });
  }
  for (const id of new Set(placeholderIds(text))) {
    if (!known.has(id))
      issues.push({ where, problem: `placeholder {${id}} is not in the evidence.` });
  }
  return issues;
}

/**
 * Pure grounding check. Takes the draft as plain data, not as parsed output, and reports every
 * violation so one retry can fix them all.
 */
export function checkGrounding(draft: NoteDraft, evidence: readonly Evidence[]): GroundingResult {
  const known = new Set(evidence.map((item) => item.id));
  const issues = checkText('headline', draft.headline, known);

  draft.sentences.forEach((sentence, index) => {
    const where = `sentence ${index + 1}` as const;
    issues.push(...checkText(where, sentence.text, known));
    if (sentence.evidence.length === 0) {
      issues.push({ where, problem: 'cites no evidence.' });
    }
    for (const id of new Set(sentence.evidence)) {
      if (!known.has(id)) issues.push({ where, problem: `cited id ${id} is not in the evidence.` });
    }
    for (const id of new Set(placeholderIds(sentence.text))) {
      if (known.has(id) && !sentence.evidence.includes(id)) {
        issues.push({
          where,
          problem: `shows {${id}} but does not cite ${id} in its evidence list.`,
        });
      }
    }
  });

  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}

export function describeIssues(issues: readonly GroundingIssue[]): string {
  return issues.map((issue) => `- ${issue.where}: ${issue.problem}`).join('\n');
}

/** What a stored note needs to be checked again before it is shown or read. */
export type Groundable = { id: string; draft: NoteDraft; evidence: readonly Evidence[] };

/** The notes that pass the grounding check; `leftOut` hears of each one that does not. */
export function groundedOnly<T extends Groundable>(
  notes: readonly T[],
  leftOut: (note: T, issues: GroundingIssue[]) => void = () => undefined,
): T[] {
  return notes.filter((note) => {
    const result = checkGrounding(note.draft, note.evidence);
    if (!result.ok) leftOut(note, result.issues);
    return result.ok;
  });
}
