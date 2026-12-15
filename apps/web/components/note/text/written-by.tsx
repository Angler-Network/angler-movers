/**
 * Who writes each kind of note, said wherever the note appears: a Who knew note comes from fixed
 * rules over the trades, a move note from a language model whose figures are checked.
 */
export const WRITTEN_BY = {
  whoknew: 'Written by fixed rules from the trades, no model',
  move: 'Written by a model (LLM), grounded: every figure is checked against its stored source before it is shown',
} as const;

export function WrittenBy({
  kind,
  className = '',
}: {
  kind: keyof typeof WRITTEN_BY;
  className?: string;
}) {
  return <p className={`text-label text-app-muted ${className}`.trimEnd()}>{WRITTEN_BY[kind]}.</p>;
}
