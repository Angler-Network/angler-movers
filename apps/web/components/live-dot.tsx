/** The state of the data in the header: live, or the recorded fixtures of demo mode. */
export function LiveDot({ demo }: { demo: boolean }) {
  const label = demo ? 'Demo data' : 'Live data';
  return (
    <span
      title={demo ? 'Recorded fixtures, not live data' : 'Notes come from live CoinGecko data'}
      className={`inline-flex items-center gap-1.5 text-label ${demo ? 'text-app-warn' : 'text-app-up'}`}
    >
      <span aria-hidden className="size-2 rounded-full bg-current" />
      {label}
    </span>
  );
}
