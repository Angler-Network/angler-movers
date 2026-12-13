const UNITS = [
  ['d', 86_400_000],
  ['h', 3_600_000],
  ['m', 60_000],
] as const;

function split(iso: string, now: number) {
  const elapsed = Math.max(0, now - Date.parse(iso));
  for (const [unit, size] of UNITS) {
    if (elapsed >= size) return { count: Math.floor(elapsed / size), unit };
  }
  return undefined;
}

/** How long ago, in the one short form every page uses: "17h ago", "5m ago", "21d ago"; under a minute it is "just now". */
export function ageOf(iso: string, now: number = Date.now()): string {
  const age = split(iso, now);
  return age ? `${age.count}${age.unit} ago` : 'just now';
}

/** How long ago, with no "ago": "6h", "45m". For "3 moves in 6h". */
export function spanOf(iso: string, now: number = Date.now()): string {
  const age = split(iso, now);
  return age ? `${age.count}${age.unit}` : 'under a minute';
}
