import { ExternalLink } from 'lucide-react';
import { Fragment } from 'react';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { Card } from '@/components/ui/card.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { plural } from '@/src/core.ts';
import type {
  SourceChip as Chip,
  CutReason,
  SubjectRole,
  WindowKind,
} from '@/src/notes/view/source-chip.ts';

const ROLE_WORDS: Record<SubjectRole, string> = {
  pool: 'Pool',
  token: 'Mint',
  wallet: 'Wallet',
  program: 'Program account',
  burn: 'Burn address',
  tx: 'Transaction',
};

const WINDOW_WORDS: Record<WindowKind, string> = {
  trades: 'Trades',
  candles: 'Candles',
  asked: 'Range asked',
  published: 'Published',
  read: 'Read',
};

const CUT_WORDS: Record<CutReason, string> = {
  'page limit':
    'The read stopped at the page limit of a busy pool: the oldest trades of the range were not read.',
  'index lag': 'The data ends before the range does: the newest trades were not indexed yet.',
};
const NOT_WHOLE = 'A stored figure of this read says its data does not cover the whole window.';

/** One read behind a note's figures: the API call, what it was for, the time its data covers, and whether it was cut. */
export function SourceChip({ chip }: { chip: Chip }) {
  return (
    <li className="min-w-0 max-w-full rounded-control border border-app-hairline-strong bg-app-chip px-2.5 py-1.5 text-label">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ExternalAnchor
          href={chip.href}
          title={`GET ${chip.endpoint}`}
          className="inline-flex min-h-6 min-w-0 items-center gap-1.5 hover:underline"
        >
          <span className="font-medium text-app-ink">{chip.provider}</span>
          <code className="min-w-0 font-mono text-app-muted [overflow-wrap:anywhere]">
            {chip.route.split('/').map((part, index) => (
              // A narrow screen breaks the route after a slash, not inside a word.
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one route keep their order
              <Fragment key={index}>
                {index > 0 && '/'}
                <wbr />
                {part}
              </Fragment>
            ))}
          </code>
          <ExternalLink className="size-3 shrink-0 text-app-faint" aria-hidden />
          <span className="sr-only">, opens in a new tab</span>
        </ExternalAnchor>
        {chip.partial && (
          <Badge
            tone="warn"
            title={chip.partial.reason ? CUT_WORDS[chip.partial.reason] : NOT_WHOLE}
          >
            Partial data{chip.partial.reason && `: ${chip.partial.reason}`}
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 text-app-muted">
        {chip.subject && (
          <span title={chip.subject.address}>
            {ROLE_WORDS[chip.subject.role]}{' '}
            <span className="font-mono text-app-ink">{chip.subject.short}</span>
          </span>
        )}
        <span className="tabular-nums">
          {WINDOW_WORDS[chip.window.kind]} {chip.window.text}
        </span>
        <span className="tabular-nums">
          {chip.figures} {plural(chip.figures, 'figure')}
        </span>
        {chip.page && (
          <ExternalAnchor
            href={chip.page}
            className="inline-flex min-h-6 items-center gap-1 hover:text-app-ink hover:underline"
          >
            Page
            <ExternalLink className="size-3" aria-hidden />
            <span className="sr-only">, opens in a new tab</span>
          </ExternalAnchor>
        )}
      </div>
    </li>
  );
}

/** Every read behind a note's figures, one chip each. */
export function SourceChips({ chips }: { chips: readonly Chip[] }) {
  return (
    <Card title="Data read">
      <p className="mb-2 text-body text-app-muted">
        Each call the figures came from, with the time its data covers. The key is not shown.
      </p>
      <ul className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <SourceChip key={chip.key} chip={chip} />
        ))}
      </ul>
    </Card>
  );
}
