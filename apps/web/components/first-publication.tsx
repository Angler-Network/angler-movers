import type { Evidence, FirstPublication, WhoKnewNote } from '@angler-movers/core';
import { AddressLine } from '@/components/address-line';
import { Badge, type BadgeTone } from '@/components/badge';
import { ExternalAnchor } from '@/components/external-link';
import { FIGURE_CLASS, FigureLink } from '@/components/figure-link';
import { PUBLICATION_OUTCOME_TEXT } from '@/src/core';
import { utcSeconds } from '@/src/note-lead';

type ById = ReadonlyMap<string, Evidence>;
type Outcome = FirstPublication['checks'][number]['outcome'];

const TONE: Record<Outcome, BadgeTone> = {
  'after-earlier-coverage': 'warn',
  inconclusive: 'muted',
  'no-earlier-coverage': 'neutral',
};

/** A stored time to the second: a buy and an article can be seconds apart. */
function TimeLink({ id, byId }: { id: string | undefined; byId: ById }) {
  const item = id ? byId.get(id) : undefined;
  if (!item) return <span className="text-app-faint">-</span>;
  return (
    <ExternalAnchor
      href={item.source.url}
      title={item.label}
      data-figure={item.id}
      className={FIGURE_CLASS}
    >
      {utcSeconds(String(item.value))}
    </ExternalAnchor>
  );
}

function Coverage({ check, byId }: { check: FirstPublication; byId: ById }) {
  if (!check.related) {
    return (
      <p className="text-body text-app-muted">
        The items Angler groups with this news could not be read, so each check is inconclusive.
      </p>
    );
  }
  const none = Number(byId.get(check.related)?.value) === 0;
  return (
    <p className="text-body text-app-muted">
      Other items Angler groups with this news as the same story:{' '}
      <FigureLink id={check.related} byId={byId} />.{' '}
      {none ? null : check.earliest ? (
        <>
          The earliest one that came out before it: <TimeLink id={check.earliest} byId={byId} />
          {check.earliestTitle && (
            <>
              , <FigureLink id={check.earliestTitle} byId={byId} />
            </>
          )}
          .
        </>
      ) : (
        'None of them came out before it.'
      )}
    </p>
  );
}

/**
 * Whether each buy of the lead pool came after an earlier item of the same story: the earliest
 * coverage found, the transaction and the selected news, each time a stored figure with its link.
 */
export function FirstPublicationCheck({
  check,
  pool,
  byId,
}: {
  check: NonNullable<WhoKnewNote['firstPublication']>;
  pool: string | undefined;
  byId: ById;
}) {
  const rows = check.checks.filter((row) => pool === undefined || row.pool === pool);
  return (
    <div className="grid gap-3">
      <Coverage check={check} byId={byId} />
      <p className="text-body">
        <span className="text-app-muted">Selected news published: </span>
        <TimeLink id={check.published} byId={byId} />
      </p>
      {rows.length > 0 && (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li
              key={row.tx}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-app-hairline pt-2"
            >
              <AddressLine id={row.wallet} byId={byId} where="the explorer" />
              <span className="text-body">
                <span className="text-app-muted">largest buy at </span>
                <TimeLink id={row.at} byId={byId} />
              </span>
              <Badge tone={TONE[row.outcome]}>{PUBLICATION_OUTCOME_TEXT[row.outcome]}</Badge>
            </li>
          ))}
        </ul>
      )}
      <p className="text-label text-app-muted">
        After earlier coverage means: the earliest item found &lt; the transaction &lt; the selected
        news. The same second is inconclusive. The times show an order only, not when anyone learned
        of the story. Angler groups items by its own match: open the earlier item to see if it is
        the same story. Only items Angler collected are checked.
      </p>
    </div>
  );
}
