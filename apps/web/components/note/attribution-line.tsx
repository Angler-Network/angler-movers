import { ExternalAnchor } from '@/components/ui/external-link.tsx';

/** The attribution line itself. It takes its text, so a client component can use it too. */
export function AttributionLine({
  text,
  url,
  className,
}: {
  text: string;
  url: string;
  /** The place of the line on the page. */
  className: string;
}) {
  return (
    <p className={`${className} text-label text-app-muted`}>
      <ExternalAnchor href={url} className="underline">
        {text}
      </ExternalAnchor>
    </p>
  );
}
