import type { Note, NoteSection } from '../../data-model.ts';
import type { Driver, ThreeCalls } from '../../grade/index.ts';

export const CALL_SECTION_TITLE = 'Calls for the next hour';

type Sentence = NoteSection['sentences'][number];

function listed(parts: readonly string[]): string {
  const last = parts.at(-1);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${last}` : (last ?? '');
}

/** " It rests on ..." with the phrase and the evidence of each driving feature; empty when none is named. */
function resting(drivers: readonly Driver[], fallback: readonly string[]) {
  if (drivers.length === 0) return { text: '', evidence: [...fallback] };
  return {
    text: ` It rests on ${listed(drivers.map(({ phrase }) => phrase))}.`,
    evidence: [...new Set(drivers.flatMap(({ evidence }) => evidence))],
  };
}

const SIZE = { flat: 'a flat hour', small: 'a small move', large: 'a large move' } as const;
const RISK = { crash: 'a sharp drop', no_crash: 'no sharp drop' } as const;

const RISK_START = 'Risk: the model expects ';

/** The risk sentence of a note on a move that already fell past a sharp drop: the call is left out. */
function riskNotShown(crash: string | undefined): Sentence {
  return {
    text: `Risk: not shown. The token already fell by more than a sharp drop${crash ? ` (a low of {${crash}} or more under the price)` : ''} before this note, so a call on a further drop is left out here. The track record grades it all the same.`,
    evidence: crash ? [crash] : [],
  };
}

/**
 * A stored note on a move that already fell past a sharp drop, with its risk call left out as notes
 * written after that rule have it: a call of "no sharp drop" on a falling token reads as advice to
 * hold. Only the sentence the agent built is changed; the stored expectation is kept for grading.
 */
export function withoutRiskAfterCrash(note: Note, crashPct: number): Note {
  if (note.move.changePct > -crashPct || !note.sections) return note;
  let changed = false;
  const sections = note.sections.map((section) => {
    if (section.title !== CALL_SECTION_TITLE) return section;
    return {
      ...section,
      sentences: section.sentences.map((sentence) => {
        if (!sentence.text.startsWith(RISK_START)) return sentence;
        changed = true;
        const crash = /A sharp drop is a low of \{([^}]+)\}/.exec(sentence.text)?.[1];
        return riskNotShown(crash);
      }),
    };
  });
  return changed ? { ...note, sections } : note;
}

/**
 * The calls of the note, built by the agent from the expectation: size and risk with the signs that
 * drove them, and the direction or that it is unclear. Every figure is a placeholder of the evidence
 * item it comes from. The sizes of a band or a crash are not written as digits: they are the edges
 * the track record page states. The section ends with `record`: how often the calls were right on
 * the moves held out from the fitting, and the limits of the model.
 */
export function callSection(
  calls: ThreeCalls | undefined,
  record: readonly Sentence[] = [],
  crash?: string,
  /** The move itself was a fall at least as deep as a sharp drop: a call of "no sharp drop" would then read as advice to hold. */
  fellPastCrash = false,
): NoteSection | undefined {
  if (!calls) return undefined;
  const { size, risk, direction, moveDirection, evidence } = calls;
  const sentences: Sentence[] = [];
  if (size) {
    const why = resting(size.drivers, evidence);
    sentences.push({
      text: `Size: the model expects ${SIZE[size.predicted]} in the next hour.${why.text}`,
      evidence: why.evidence,
    });
  }
  if (risk && fellPastCrash) {
    sentences.push(riskNotShown(crash));
  } else if (risk) {
    const why = resting(risk.drivers, evidence);
    const edge = crash
      ? ` A sharp drop is a low of {${crash}} or more under the price of the note.`
      : '';
    sentences.push({
      text: `${RISK_START}${RISK[risk.predicted]} in the next hour.${edge}${why.text}`,
      evidence: crash ? [...why.evidence, crash] : why.evidence,
    });
  }
  if (direction) {
    const why = resting(direction.drivers, evidence);
    const way = moveDirection === 'up' ? 'rise' : 'fall';
    const text =
      direction.call === 'unclear'
        ? 'Direction: unclear. The model is not sure enough whether the move goes on or turns.'
        : `Direction: the model expects the ${way} to ${direction.call === 'continued' ? 'go on' : 'turn'}.${why.text}`;
    sentences.push({ text, evidence: why.evidence });
  }
  return { title: CALL_SECTION_TITLE, sentences: [...sentences, ...record] };
}
