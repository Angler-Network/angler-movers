import { Bell } from 'lucide-react';
import type { Metadata } from 'next';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { Card } from '@/components/ui/card.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { ALERT_COMMANDS, ALERT_RULES, loadConfig, START_TEXT } from '@/src/core.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Telegram alerts' };

export default function Alerts() {
  const { username } = loadConfig().alerts;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-section font-semibold">Telegram alerts</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        Send the bot a message to get only the notes that match your list: the tokens you watch and
        the wallets you follow. Each alert is short and links to the full note.
      </p>
      {username ? (
        <p className="mb-4">
          <ExternalAnchor
            href={`https://t.me/${username}`}
            className="text-body font-medium underline"
          >
            Open @{username} in Telegram
          </ExternalAnchor>
        </p>
      ) : (
        <StateFrame icon={Bell} title="No bot on this instance" className="mb-4">
          The operator has not set up the alerts bot.
        </StateFrame>
      )}
      <div className="grid gap-4">
        <Card title="What you get">
          <ul className="list-disc space-y-2 pl-5 text-body">
            {ALERT_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Card>
        <Card title="Commands">
          <dl className="space-y-3 text-body">
            {ALERT_COMMANDS.map(({ command, text }) => (
              <div key={command}>
                <dt className="font-mono text-label font-semibold">{command}</dt>
                <dd className="text-app-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="What the bot answers to /start">
          <pre className="whitespace-pre-wrap font-mono text-label">{START_TEXT}</pre>
        </Card>
      </div>
    </div>
  );
}
