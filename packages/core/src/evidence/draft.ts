import { type Evidence, evidenceSchema, type Source } from '../model.ts';

/** Evidence before it gets an id. The id depends on what the other sources returned. */
export type EvidenceDraft = Omit<Evidence, 'id'>;

const draftSchema = evidenceSchema.omit({ id: true });

/** Builds one draft, or none when the source has no value: a missing figure is never filled in. */
export function entry(
  kind: Evidence['kind'],
  label: string,
  value: number | string | null,
  unit: Evidence['unit'],
  source: Source,
): EvidenceDraft[] {
  return value === null ? [] : [{ kind, label, value, unit, source }];
}

/**
 * Numbers the drafts e1..eN in order. A draft that fails the evidence schema (no valid source
 * URL, a value that is not finite) is dropped and reported by kind: no value without a source.
 */
export function numberEvidence(
  drafts: readonly EvidenceDraft[],
  warn: (message: string) => void,
): Evidence[] {
  return drafts
    .filter((draft) => {
      const valid = draftSchema.safeParse(draft).success;
      if (!valid) warn(`Evidence item dropped: invalid ${draft.kind} item`);
      return valid;
    })
    .map((draft, index) => ({ ...draft, id: `e${index + 1}` }));
}
