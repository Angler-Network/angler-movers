import type { Evidence, WhoKnewNote } from '@angler-movers/core';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';

/** Why the news is linked to the token: the tag, the coin Angler names, and the quoted words that matched the rule. */
export function WhyToken({
  why,
  byId,
}: {
  why: NonNullable<WhoKnewNote['why']>;
  byId: ReadonlyMap<string, Evidence>;
}) {
  const match = byId.get(why.match);
  if (!match) return null;
  return (
    <p className="mt-3 border-t border-app-hairline pt-3 text-body">
      <span className="text-app-muted">Linked to this token: Angler tagged the news with </span>
      <FigureLink id={why.tag} byId={byId} />
      {why.coin && (
        <>
          <span className="text-app-muted"> (coin </span>
          <FigureLink id={why.coin} byId={byId} />
          <span className="text-app-muted">)</span>
        </>
      )}
      <span className="text-app-muted">. {match.label}: </span>
      <q className="font-medium">{String(match.value)}</q>
    </p>
  );
}
