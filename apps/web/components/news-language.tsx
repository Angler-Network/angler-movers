import { Badge } from '@/components/badge';
import { shortened } from '@/src/format';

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

/** What a list card keeps of the summary: about one line. The note page holds the whole text. */
export const CARD_SUMMARY_CHARS = 120;

/**
 * Angler's English summary of a post whose title is not in English, in smaller type under the title.
 * On a list card (`short`) it keeps one line, with the whole text as the tooltip.
 */
export function EnglishSummary({
  summary,
  short = false,
}: Pick<Foreign, 'summary'> & { short?: boolean }) {
  if (!summary) return null;
  const text = short ? shortened(summary, CARD_SUMMARY_CHARS) : summary;
  return (
    <p title={text === summary ? undefined : summary} className="mt-0.5 text-body text-app-muted">
      In English, from Angler: {text}
    </p>
  );
}
