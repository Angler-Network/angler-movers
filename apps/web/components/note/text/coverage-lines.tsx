import type { Evidence, PoolSummary } from '@angler-movers/core';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';

const LIMITS =
  'This shows trades, not who owns a wallet or why. Amounts are those of the wallet that signed the transaction; the receiver is the wallet that got the token.';

type Props = { summary: PoolSummary; byId: ReadonlyMap<string, Evidence> };

/** What the trade data holds of the window, in one line. */
export function CoverageLine({ summary, byId }: Props) {
  const whole = summary.covered !== undefined && byId.get(summary.covered)?.value === 'yes';
  const large = summary.series === 'large';
  return (
    <p className="text-body text-app-muted">
      {whole ? 'Trade data covers the whole window' : 'Trade data does not cover the whole window'}
      {summary.window && (
        <>
          , <FigureLink id={summary.window} byId={byId} />
        </>
      )}
      {!whole && summary.covers && (
        <>
          ; it covers <FigureLink id={summary.covers} byId={byId} />
        </>
      )}
      {large && (
        <>
          , trades above <FigureLink id={summary.minTrade} byId={byId} /> only
        </>
      )}
      .
    </p>
  );
}

/** The one line that says what the page cannot show. */
export function LimitsLine() {
  return <p className="text-body text-app-muted">{LIMITS}</p>;
}
