import type { Evidence, FirstPublication, WhoKnewNote } from '@angler-movers/core';
import { FIGURE_CLASS, FigureLink } from '@/components/note/figure-link.tsx';
import { AddressLine } from '@/components/ui/address-line.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { PUBLICATION_OUTCOME_TEXT } from '@/src/core.ts';
import type { BadgeTone } from '@/src/lib/badge-tone.ts';
import { utcSeconds } from '@/src/notes/note-lead.ts';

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

type Row = FirstPublication['checks'][number];

function CheckRow({ row, byId }: { row: Row; byId: ById }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-app-hairline pt-2">
      <AddressLine id={row.wallet} byId={byId} where="the explorer" />
      <span className="text-body">
        <span className="text-app-muted">largest buy at </span>
        <TimeLink id={row.at} byId={byId} />
      </span>
      <Badge tone={TONE[row.outcome]}>{PUBLICATION_OUTCOME_TEXT[row.outcome]}</Badge>
    </li>
  );
}

/**
 * Whether each listed buy came after an earlier item of the same story: the earliest coverage
 * found, the transaction and the selected news, each time a stored figure with its link. The lead
 * pool comes first; a note with buyers in more than one pool names the pool of each group.
 */
export function FirstPublicationCheck({
  check,
  lead,
  byId,
}: {
  check: NonNullable<WhoKnewNote['firstPublication']>;
  lead: string | undefined;
  byId: ById;
}) {
  const pools = [...new Set(check.checks.map((row) => row.pool))].sort(
    (a, b) => Number(b === lead) - Number(a === lead),
  );
  return (
    <div className="grid gap-3">
      <Coverage check={check} byId={byId} />
      <p className="text-body">
        <span className="text-app-muted">Selected news published: </span>
        <TimeLink id={check.published} byId={byId} />
      </p>
      {pools.map((pool) => (
        <div key={pool} className="grid gap-1">
          {pools.length > 1 && (
            <p className="flex items-center gap-1 text-label text-app-muted">
              Pool <AddressLine id={pool} byId={byId} where="the pool page" />
            </p>
          )}
          <ul className="grid gap-2">
            {check.checks
              .filter((row) => row.pool === pool)
              .map((row) => (
                <CheckRow key={row.tx} row={row} byId={byId} />
              ))}
          </ul>
        </div>
      ))}
      <p className="text-label text-app-muted">
        After earlier coverage means: the earliest item found &lt; the transaction &lt; the selected
        news. The same second is inconclusive. The times show an order only, not when anyone learned
        of the story. Angler groups items by its own match: open the earlier item to see if it is
        the same story. Only items Angler collected are checked.
      </p>
    </div>
  );
}
