const HALF = 22;

/**
 * A mint on one line when it fits. When it does not, it breaks in the middle, and anywhere if the
 * screen is narrower still: never a single character alone on the second line.
 */
export function MintLine({ mint, className = '' }: { mint: string; className?: string }) {
  return (
    <p className={`wrap-anywhere font-mono text-caption text-app-muted ${className}`.trimEnd()}>
      Mint {mint.slice(0, HALF)}
      <wbr />
      {mint.slice(HALF)}
    </p>
  );
}
