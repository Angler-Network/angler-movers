import { ExternalLink } from 'lucide-react';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import type { FigureDetail } from '@/src/notes/view/figure-details.ts';

/** The call that returned a figure, ready to copy, and the link to the page of its source. */
export function FigureApiCall({ figure }: { figure: FigureDetail }) {
  return (
    <>
      <h3 className="mt-5 text-label text-app-muted">API call</h3>
      <div className="mt-1 flex items-start gap-2 rounded-inset bg-app-chip py-1 pl-3 pr-1">
        <code className="min-w-0 flex-1 py-1.5 font-mono text-label text-app-muted [overflow-wrap:anywhere]">
          GET {figure.endpoint}
        </code>
        <CopyButton value={`GET ${figure.endpoint}`} label="Copy the API call" />
      </div>
      <p className="mt-1 text-label text-app-faint">Read {figure.read}. The key is not shown.</p>
      <a
        href={figure.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-body underline"
      >
        Open the source page
        <ExternalLink className="size-4" aria-hidden />
      </a>
    </>
  );
}
