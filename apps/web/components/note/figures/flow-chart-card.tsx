import type { WhoKnewNote } from '@angler-movers/core';
import { FlowChart } from '@/components/note/figures/flow-chart.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { Card } from '@/components/ui/card.tsx';
import { formatUsd } from '@/src/core.ts';
import type { Attribution } from '@/src/notes/view/attribution.ts';
import { flowChartData, noChartText } from '@/src/who-knew/flow-chart-data.ts';

/** The text of the chart for a reader who does not see it: what it draws, with no figure that is not in the note. */
const CHART_LABEL =
  'Chart of the USD bought and sold in each minute and the pool price, from before the publication of the news to after it. The figures of the note give the same data.';

export function FlowChartCard({
  note,
  attribution,
}: {
  note: Pick<WhoKnewNote, 'chart' | 'news' | 'summary' | 'evidence'>;
  /** The trades and the candles of the chart are CoinGecko data. */
  attribution: Attribution;
}) {
  const data = note.chart && flowChartData(note.chart, Date.parse(note.news.publishedAt));
  if (!data) {
    return (
      <Card title="Flow around the news">
        {/* The card is never hidden without a reason. */}
        <p className="text-body text-app-muted">{noChartText(note)}</p>
      </Card>
    );
  }
  const tallest = Math.max(0, ...[...data.buys, ...data.sells].map(({ value }) => Math.abs(value)));
  return (
    <Card title="Flow around the news">
      <FlowChart
        data={data}
        label={CHART_LABEL}
        tallest={tallest > 0 ? formatUsd(tallest) : undefined}
      />
      <AttributionLine text={attribution.text} url={attribution.url} className="mt-2" />
    </Card>
  );
}
