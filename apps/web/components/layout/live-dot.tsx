/** The state of the data in the header: live, or the recorded fixtures of demo mode. */
export function LiveDot({ demo }: { demo: boolean }) {
  const label = demo ? 'Demo data' : 'Live data';
  return (
    <span
      title={demo ? 'Recorded fixtures, not live data' : 'Notes come from live CoinGecko data'}
      className={`inline-flex items-center gap-1.5 text-label font-medium ${demo ? 'text-app-warn' : 'text-app-muted'}`}
    >
      <span
        aria-hidden
        className={`size-2 rounded-full ${demo ? 'bg-current' : 'animate-live bg-app-brand'}`}
      />
      {label}
    </span>
  );
}
