export type Out = (text: string) => void;

/** Where a command prints: the result on `out`, anything the user should know on `warn`. */
export type Log = { out: Out; warn: Out };

/** The streams the process gives `run`: standard output and error. */
export type Io = {
  out: Out;
  err: Out /** Standard output is a terminal: a command may print plain text instead of Markdown. */;
  tty?: boolean;
};

export const logOf = ({ out, err }: Io): Log => ({ out, warn: err });
