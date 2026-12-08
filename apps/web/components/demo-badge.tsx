/** Marks a note that comes from the recorded fixtures, not from live data. */
export function DemoBadge() {
  return (
    <span
      title="Recorded fixture, not live data"
      className="shrink-0 rounded-full border border-app-hairline-strong px-2 py-0.5 text-[11px] font-medium text-app-muted"
    >
      Demo data
    </span>
  );
}
