/** The weight of a news item as a small uppercase tag: only breaking and important get one. */
const VARIANTS = {
  breaking: { label: 'Breaking', className: 'bg-[#fde4e1] text-[#b02a22]' },
  important: { label: 'Important', className: 'bg-[#fbefd6] text-[#87500a]' },
} as const;

export type Severity = keyof typeof VARIANTS;

export function SeverityBadge({
  severity,
  label,
}: {
  severity: Severity;
  label?: string | undefined;
}) {
  const variant = VARIANTS[severity];
  return (
    <span
      className={`rounded-sm px-1.5 py-[3px] text-[10px] font-semibold uppercase leading-none tracking-[0.08em] ${variant.className}`}
    >
      {label ?? variant.label}
    </span>
  );
}
