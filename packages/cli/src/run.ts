import {
  assertChannelUrls,
  type Config,
  createFollowUps,
  createGrader,
  createPipeline,
  loadConfig,
  type Pipeline,
  recordRuns,
  recordStatus,
} from '@angler-movers/core';
import { type Command, parseCommand, USAGE } from './args.ts';
import { bot } from './commands/bot.ts';
import { demo } from './commands/demo.ts';
import { explain } from './commands/explain.ts';
import { follow } from './commands/follow.ts';
import { followUpPass, grade, gradingPass } from './commands/grade.ts';
import { mcp } from './commands/mcp.ts';
import { notes } from './commands/notes.ts';
import { post } from './commands/post.ts';
import { watch } from './commands/watch.ts';
import {
  whoknewActive,
  whoknewBackfill,
  whoknewBuyers,
  whoknewShow,
  whoknewVerify,
  whoknewWatch,
} from './commands/whoknew.ts';
import { errorLine, secretsOf } from './errors.ts';
import { type Io, logOf } from './log.ts';

/** The commands that send a note to a channel. */
const POSTING: ReadonlySet<Command['name']> = new Set(['post', 'watch', 'whoknew-watch', 'bot']);

function execute(
  command: Exclude<Command, { name: 'help' }>,
  config: Config,
  pipeline: Pipeline,
  io: Io,
  signal: AbortSignal,
): Promise<void> {
  switch (command.name) {
    case 'demo':
      return demo(config, io.out, io.tty === true && !command.markdown);
    case 'explain':
      return explain(
        config,
        pipeline,
        command.query,
        command.window,
        command.force === true,
        io.out,
        io.tty === true && !command.markdown,
      );
    case 'follow':
      return follow(config, command.wallet, io.out);
    case 'grade':
      return grade(createGrader(config), config, logOf(io), signal);
    case 'notes':
      return notes(pipeline, io.out);
    case 'post':
      return post(config, pipeline, command.noteId, command.to, io.out);
    case 'whoknew-watch':
      return whoknewWatch(config, logOf(io), signal, recordStatus(config, 'whoknew'));
    case 'whoknew-backfill':
      return whoknewBackfill(config, logOf(io), command, io.out);
    case 'whoknew-buyers':
      return whoknewBuyers(config, io.out, io.tty === true && !command.markdown);
    case 'whoknew-verify':
      return whoknewVerify(config, command.query, io.out);
    case 'whoknew-active':
      return whoknewActive(config, io.out, io.tty === true && !command.markdown);
    case 'whoknew':
      return whoknewShow(config, command.query, io.out, io.tty === true && !command.markdown);
    case 'bot':
      return bot(config, logOf(io), signal);
    case 'mcp':
      return mcp(config, pipeline, io.err, signal);
    case 'watch': {
      const log = logOf(io);
      const grader = createGrader(config);
      const followUps = createFollowUps(config);
      return watch(config, pipeline, log, {
        once: command.once,
        signal,
        grade: async (stop) => {
          await gradingPass(grader, log, stop);
          await followUpPass(followUps, log, stop);
        },
        status: recordStatus(config, 'watch'),
        ...(!config.demoMode && { runs: recordRuns(config) }),
      });
    }
  }
}

/** Runs one command and returns the exit code. A failure prints one line and no stack. */
export async function run(argv: string[], io: Io, signal: AbortSignal): Promise<number> {
  let secrets: string[] = [];
  try {
    const command = parseCommand(argv);
    if (command.name === 'help') {
      io.out(USAGE);
      return 0;
    }
    const config = loadConfig(process.env, {
      writesNotes: command.name === 'explain' || command.name === 'watch',
    });
    secrets = secretsOf(config);
    if (POSTING.has(command.name)) assertChannelUrls(config);
    await execute(command, config, createPipeline(config), io, signal);
    return 0;
  } catch (error) {
    io.err(errorLine(error, secrets));
    return 1;
  }
}
