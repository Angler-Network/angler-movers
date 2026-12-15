import type { NoteDraft } from '../../data-model.ts';

type Sentence = NoteDraft['sentences'][number];
export type Ids = ReadonlyMap<string, string>;

/** A sentence, and whether a short post keeps it: the coverage and the limits are never dropped. */
export type Tagged = {
  sentence: Sentence;
  brief: boolean;
  /** The pool whose price after the sentence states, so a later read can replace it. */
  after?: string;
};

/** `[[key]]` in a template becomes the placeholder of the evidence item stored under that key. */
const KEY_PATTERN = /\[\[([^\]]+)\]\]/g;

export interface SayOptions {
  /** Evidence the sentence rests on without showing a figure of it. */
  cite?: readonly string[];
  brief?: boolean;
}

/** The sentence, or undefined when one of its figures has no evidence: a missing figure is never filled in. */
export function say(ids: Ids, template: string, { cite = [], brief = false }: SayOptions = {}) {
  const used: string[] = [];
  let missing = false;
  const text = template.replace(KEY_PATTERN, (_, key: string) => {
    const id = ids.get(key);
    if (id === undefined) {
      missing = true;
      return '';
    }
    used.push(id);
    return `{${id}}`;
  });
  const cited = cite.map((key) => ids.get(key)).filter((id) => id !== undefined);
  const evidence = [...new Set([...used, ...cited])];
  if (missing || evidence.length === 0) return undefined;
  return { sentence: { text, evidence }, brief } satisfies Tagged;
}

export const present = (sentences: readonly (Tagged | undefined)[]): Tagged[] =>
  sentences.filter((sentence) => sentence !== undefined);
