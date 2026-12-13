import { Search } from 'lucide-react';

/** One example under the field: what it is, and the query it sends. */
export type AskExample = { label: string; query: string; title: string };

/**
 * "Why did this token move?": one field that takes a symbol or a mint. It is a plain form, so it
 * works before the page has loaded its scripts, and the address of the answer can be shared.
 */
export function AskForm({
  examples = [],
  value = '',
}: {
  examples?: readonly AskExample[];
  value?: string;
}) {
  return (
    <search aria-label="Explain a token">
      <form action="/ask" method="get">
        <label htmlFor="ask-q" className="text-title">
          Why did this token move?
        </label>
        <p id="ask-hint" className="mt-0.5 text-label text-app-muted">
          A symbol or a Solana mint.
          <span className="hidden sm:inline">
            {' '}
            A recent note opens at once; else the agent writes one in about a minute.
          </span>
        </p>
        <div className="mt-2 flex gap-2">
          <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-app-field-border bg-app-field px-3 focus-within:border-app-brand">
            <Search className="size-4 shrink-0 text-app-faint" aria-hidden />
            <input
              id="ask-q"
              name="q"
              defaultValue={value}
              required
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="ask-hint"
              placeholder="BONK or a mint"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-app-ink outline-hidden placeholder:text-app-faint"
            />
          </span>
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-control bg-app-accent px-5 text-[13px] font-semibold text-app-on-accent transition-colors duration-150 hover:bg-app-accent/85 active:translate-y-px"
          >
            Explain
          </button>
        </div>
        {examples.length > 0 && (
          <ul aria-label="Examples" className="mt-2 flex flex-wrap gap-2">
            {examples.map((example) => (
              <li key={example.query}>
                {/* A plain link with nofollow: a crawler must not start a note. */}
                <a
                  href={`/ask?q=${encodeURIComponent(example.query)}`}
                  rel="nofollow"
                  title={example.title}
                  className="inline-flex min-h-11 items-center rounded-lg bg-app-chip px-3 text-[12px] font-medium text-app-muted transition-colors hover:bg-app-selected hover:text-app-ink sm:min-h-8"
                >
                  {example.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </form>
    </search>
  );
}
