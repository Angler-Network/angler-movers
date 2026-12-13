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
        <label htmlFor="ask-q" className="text-title font-semibold">
          Why did this token move?
        </label>
        <p id="ask-hint" className="mt-0.5 text-body text-app-muted">
          Type a symbol or paste a Solana mint. A note younger than its window opens at once; else
          the agent writes one now, in about a minute.
        </p>
        <div className="mt-2 flex gap-2">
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
            className="min-h-11 min-w-0 flex-1 rounded-inset border border-app-field-border bg-app-field px-3 text-body placeholder:text-app-faint"
          />
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-control bg-app-accent px-4 text-body font-semibold text-app-on-accent transition-colors duration-150 hover:bg-app-accent/85 active:translate-y-px"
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
                  className="inline-flex min-h-11 items-center rounded-control border border-app-hairline-strong px-4 text-body text-app-muted hover:text-app-ink"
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
