import { EvidenceTable } from '@/components/note/figures/evidence-table.tsx';
import { formatAddress, formatTime, PROVIDER_NAMES, plural } from '@/src/core.ts';
import { utcSeconds } from '@/src/notes/view/note-lead.ts';
import type { CallInput, ToolCall } from '@/src/run/recorded-run.ts';

const inputText = ({ kind, value }: CallInput) =>
  kind === 'address' ? formatAddress(value) : kind === 'time' ? formatTime(value) : value;

function Inputs({ inputs }: { inputs: CallInput[] }) {
  if (inputs.length === 0) {
    return <p className="text-label text-app-muted">The stored route names no input.</p>;
  }
  return (
    <ul aria-label="Inputs" className="flex flex-wrap gap-1.5">
      {inputs.map((input) => (
        <li
          key={`${input.name}=${input.value}`}
          title={input.value}
          className="max-w-full rounded-chip bg-app-chip px-1.5 py-0.5 text-label [overflow-wrap:anywhere]"
        >
          <span className="text-app-muted">{input.name}</span>{' '}
          <span className={input.kind === 'address' ? 'font-mono' : ''}>{inputText(input)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The reads the agent made for the note, one per route and read time: the route as stored (with no
 * key), its inputs, when it was read and the figures stored from it, each linked to its page.
 */
export function ToolCalls({ calls }: { calls: readonly ToolCall[] }) {
  return (
    <ol className="divide-y divide-app-hairline">
      {calls.map((call) => (
        <li
          key={`${call.endpoint} ${call.fetchedAt}`}
          className="space-y-2 py-3 first:pt-0 last:pb-0"
        >
          <div>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{PROVIDER_NAMES[call.provider]}</span>
              <code className="min-w-0 font-mono text-label text-app-ink [overflow-wrap:anywhere]">
                {call.path}
              </code>
            </p>
            <p className="text-label text-app-muted">
              Read {utcSeconds(call.fetchedAt)}, {call.figures.length}{' '}
              {plural(call.figures.length, 'figure')} stored from it
            </p>
          </div>
          <Inputs inputs={call.inputs} />
          <EvidenceTable evidence={call.figures} />
        </li>
      ))}
    </ol>
  );
}
