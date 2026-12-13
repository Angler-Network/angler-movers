import type { WhoKnewNote } from '@angler-movers/core';
import { type Attribution, AttributionLine } from '@/components/attribution-line';
import { Card } from '@/components/card';
import { FlowChart } from '@/components/flow-chart';
import { formatUsd } from '@/src/core';
import { flowChartData } from '@/src/flow-chart-data';

/** The text of the chart for a reader who does not see it: what it draws, with no figure that is not in the note. */
const CHART_LABEL =
  'Chart of the USD bought and sold in each minute and the pool price, from before the publication of the news to after it. The figures of the note give the same data.';

/** Said where a note keeps no chart: the card is never hidden without a reason. */
const NO_CHART = 'No chart: the trade data for this pool is not stored.';

export function FlowChartCard({
  note,
  attribution,
}: {
  note: Pick<WhoKnewNote, 'chart' | 'news'>;
  /** The trades and the candles of the chart are CoinGecko data. */
  attribution: Attribution;
}) {
  const data = note.chart && flowChartData(note.chart, Date.parse(note.news.publishedAt));
  if (!data) {
    return (
      <Card title="Flow around the news">
        <p className="text-body text-app-muted">{NO_CHART}</p>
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
