import type { Evidence, NoteDraft } from '@angler-movers/core';
import { NoteText } from '@/components/note/note-text.tsx';
import { SourceLinks } from '@/components/note/source-links.tsx';

/** The sentences of a note or of one of its sections, each with the sources it cites. */
export function SentenceList({
  sentences,
  byId,
}: {
  sentences: NoteDraft['sentences'];
  byId: ReadonlyMap<string, Evidence>;
}) {
  return (
    <ul className="divide-y divide-app-hairline">
      {sentences.map((sentence) => (
        <li
          key={`${sentence.evidence.join()}:${sentence.text}`}
          className="py-3 text-setting-title font-normal leading-relaxed [overflow-wrap:anywhere] first:pt-1"
        >
          <NoteText text={sentence.text} byId={byId} />
          <SourceLinks ids={sentence.evidence} byId={byId} />
        </li>
      ))}
    </ul>
  );
}
