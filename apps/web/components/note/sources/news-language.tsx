import { Badge } from '@/components/ui/badge/badge.tsx';
import { shortened } from '@/src/lib/format/format.ts';

type Foreign = { language?: string | undefined; summary?: string | undefined };

/** The language tag of a title that stays in the post's own language, beside the title. */
export function LanguageTag({ language }: Pick<Foreign, 'language'>) {
  if (!language) return null;
  return (
    <Badge title="The headline is in this language; Angler's English summary is below it">
      {language}
    </Badge>
  );
}

/**
 * Angler's English summary of a post whose title is not in English, in smaller type under the title.
 * On a list card (`max` set from the config) it keeps that many characters, with the whole text as the tooltip.
 */
export function EnglishSummary({ summary, max }: Pick<Foreign, 'summary'> & { max?: number }) {
  if (!summary) return null;
  const text = max === undefined ? summary : shortened(summary, max);
  return (
    <p title={text === summary ? undefined : summary} className="mt-0.5 text-body text-app-muted">
      In English, from Angler: {text}
    </p>
  );
}
