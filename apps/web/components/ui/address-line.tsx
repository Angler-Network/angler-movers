import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { formatAddress } from '@/src/core.ts';

/**
 * A stored address as its short form in mono type, with a button that copies it and a link to the
 * page that the item came from. `where` names that page for a screen reader ("the explorer").
 */
export function AddressLine({
  id,
  byId,
  where,
}: {
  id: string;
  byId: ReadonlyMap<string, Evidence>;
  where: string;
}) {
  const item = byId.get(id);
  if (!item) return null;
  const address = String(item.value);
  return (
    <span className="inline-flex items-center">
      <span title={address} className="whitespace-nowrap font-mono text-body">
        {formatAddress(address)}
      </span>
      <CopyButton value={address} label={`Copy address ${formatAddress(address)}`} />
      <ExternalAnchor
        href={item.source.url}
        aria-label={`Open ${formatAddress(address)} in ${where}, new tab`}
        className="inline-flex size-11 items-center justify-center rounded-control text-app-muted hover:text-app-ink sm:size-7"
      >
        <ExternalLink className="size-4" aria-hidden />
      </ExternalAnchor>
    </span>
  );
}
