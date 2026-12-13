import { Radar } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { DemoBadge } from '@/components/demo-badge';
import { DetectToNoteLine } from '@/components/lead-line';
import { MintLine } from '@/components/mint-line';
import { NoteText } from '@/components/note-text';
import { ToolCalls } from '@/components/run-calls';
import { RunGrade } from '@/components/run-grade';
import { Facts, RunStepCard, spanText } from '@/components/run-step';
import { SentenceList } from '@/components/sentence-list';
import { StateFrame } from '@/components/state-frame';
import { Tag } from '@/components/ui/tag';
import { WrittenBy } from '@/components/written-by';
import {
  changeDirection,
  evidenceById,
  loadConfig,
  moveSpan,
  PROVIDER_NAMES,
  plural,
  readRunLog,
  signedPct,
} from '@/src/core';
import { TONE } from '@/src/format';
import { loadGrades } from '@/src/grades';
import { utcSeconds } from '@/src/note-lead';
import { pickNote, recordedRun, runOrigin, storedMarketCap } from '@/src/recorded-run';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Watch the agent work' };

const TRIGGERS = {
  gainers_losers: 'CoinGecko top gainers and losers',
  trending_pool: 'CoinGecko trending pools',
  followed: 'a followed token',
} as const;

type Props = { searchParams: Promise<{ note?: string | string[] }> };

function Intro({ picked }: { picked: boolean }) {
  return (
    <>
      <BackLink href="/">All moves</BackLink>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-section font-semibold">Watch the agent work</h1>
        <Tag title="Read back from stored data">Recorded run</Tag>
      </div>
      <p className="mt-1 text-body text-app-muted">
        One run of the move agent, read back from the stored note, its sources and its grade. It is
        not a live replay.
        {picked &&
          ' Of the notes graded so far, it shows the token with the largest market cap at the note.'}
      </p>
      <p className="mt-1 text-body text-app-muted">
        <Link href="/who-knew" className="underline">
          Who knew?
        </Link>{' '}
        notes are written by fixed rules from the trades, with no model.
      </p>
    </>
  );
}

export default async function RunPage({ searchParams }: Props) {
  const config = loadConfig();
  const raw = (await searchParams).note;
  const id = Array.isArray(raw) ? raw[0] : raw;
  const [{ notes, grades }, log] = await Promise.all([loadGrades(config), readRunLog(config)]);
  const note = pickNote(notes, grades, id);
  if (!note) {
    if (id !== undefined) notFound();
    return (
      <>
        <Intro picked={false} />
        <StateFrame icon={Radar} title="No run yet" className="mt-6">
          The agent has not written a move note yet.
        </StateFrame>
      </>
    );
  }

  const run = recordedRun(note, {
    grade: grades.find((grade) => grade.noteId === note.id),
    run: log.finished.find((past) => past.outcome?.noteId === note.id),
    thresholdPct: config.detector.thresholdPct,
    gradeDelaySec: config.grade.delaySec,
  });
  const { move } = run.trigger;
  const asked = runOrigin(move, run.trigger.thresholdPct) === 'asked';
  const byId = evidenceById(note.evidence);
  const noteHref = `/notes/${note.id}`;

  return (
    <>
      <Intro picked={id === undefined && storedMarketCap(note) !== null} />
      <p className="mt-3 text-body">
        {run.times === 'log'
          ? 'Step times are the ones the watcher logged while it ran.'
          : `The ${asked ? 'agent' : 'watcher'} kept no log of this run, so each step shows the time the note records for it.`}
      </p>
      <DetectToNoteLine note={note} asked={asked} className="mt-1 text-body" />

      <ol className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4">
        <RunStepCard
          index={1}
          title={asked ? 'The agent was asked about a token' : 'The watcher found a move'}
          at={spanText(run.trigger)}
        >
          <Facts
            rows={[
              [
                'Token',
                <>
                  <span className="font-semibold">{move.token.symbol}</span> {move.token.name}
                  {note.demo && (
                    <>
                      {' '}
                      <DemoBadge />
                    </>
                  )}
                  <MintLine mint={move.token.mint} />
                </>,
              ],
              [
                'Change',
                <>
                  <span className={`font-semibold ${TONE[changeDirection(move.changePct)]}`}>
                    {signedPct(move.changePct)}
                  </span>{' '}
                  over {moveSpan(move)}
                </>,
              ],
              asked
                ? ['Asked', 'on demand, by a symbol or mint typed into the ask field or the CLI']
                : ['Found in', TRIGGERS[move.trigger]],
              [asked ? 'Asked at' : 'Detected', utcSeconds(move.detectedAt)],
              asked
                ? [
                    'Threshold',
                    `none: an asked note is written for any change; the watcher needs ${run.trigger.thresholdPct}% or more`,
                  ]
                : [
                    'Threshold',
                    `${run.trigger.thresholdPct}% or more in a window (current detector setting)`,
                  ],
            ]}
          />
        </RunStepCard>

        <RunStepCard
          index={2}
          title={`The agent made ${run.calls.list.length} ${plural(run.calls.list.length, 'call')}`}
          at={spanText(run.calls)}
        >
          <p className="text-app-muted">
            Each call is a read of one route at one time. Its figures are what the agent stored from
            the answer; each links to the page a reader can check it on.
          </p>
          <ToolCalls calls={run.calls.list} />
        </RunStepCard>

        <RunStepCard index={3} title="The evidence was stored" at={utcSeconds(run.evidence.at)}>
          <p>
            {run.evidence.count} stored {plural(run.evidence.count, 'figure')}, each with its
            source:{' '}
            {run.evidence.providers
              .map(({ provider, count }) => `${count} from ${PROVIDER_NAMES[provider]}`)
              .join(', ')}
            .
          </p>
          <p className="text-app-muted">
            The note may state only these figures: a check rejects a draft with a number that is not
            one of them.
          </p>
        </RunStepCard>

        <RunStepCard index={4} title="The language model wrote the note" at={spanText(run.note)}>
          <WrittenBy kind="move" />
          <p className="text-app-muted">
            Stored at {utcSeconds(run.note.writtenAt)}. The note does not store the name of the
            model that wrote it. The model writes placeholders; each figure below is filled in from
            the evidence.
          </p>
          <h3 className="text-setting-title">
            <NoteText text={note.draft.headline} byId={byId} />
          </h3>
          <SentenceList sentences={note.draft.sentences} byId={byId} />
          {(note.sections ?? []).map((section) => (
            <section key={section.title} aria-label={section.title}>
              <h3 className="text-title">{section.title}</h3>
              <p className="text-label text-app-muted">
                Built by the agent from the evidence, not by the model.
              </p>
              <SentenceList sentences={section.sentences} byId={byId} />
            </section>
          ))}
          <p>
            <Link href={noteHref} className="font-medium underline">
              Open the note
            </Link>
          </p>
        </RunStepCard>

        <RunStepCard
          index={5}
          title={run.grade.grade ? 'The note was graded' : 'The note waits for its grade'}
          at={
            run.grade.grade
              ? utcSeconds(run.grade.grade.gradedAt)
              : `due ${utcSeconds(run.grade.dueAt)}`
          }
        >
          <RunGrade step={run.grade} now={Date.now()} demo={config.demoMode && note.demo} />
        </RunStepCard>
      </ol>

      <CoingeckoAttribution notes={[note]} url={config.attribution.coingeckoUrl} />
    </>
  );
}
