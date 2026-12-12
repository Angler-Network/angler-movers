import { Badge } from '@/components/badge';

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

/** Angler's English summary of a post whose title is not in English, in smaller type under the title. */
export function EnglishSummary({ summary }: Pick<Foreign, 'summary'>) {
  if (!summary) return null;
  return <p className="mt-0.5 text-body text-app-muted">In English, from Angler: {summary}</p>;
}
