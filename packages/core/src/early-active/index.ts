export { buildEarlyActive } from './note/build.ts';
export { foldEarlier } from './note/fold.ts';
export { type EarlyActiveNote, earlyActiveNoteSchema } from './note/note-schema.ts';
export {
  EARLY_INTRO,
  EARLY_LIMITS,
  earlyActiveMarkdown,
  earlyActiveTerminal,
  earlyEmpty,
} from './note/text.ts';
export { createDetector, type Detector, watchedWallets } from './scan/detect.ts';
export { type Candidate, watchedBuys } from './scan/signal.ts';
export { createEarlyActive, type EarlyActive } from './service.ts';
export { createEarlyActiveStore, type EarlyActiveStore } from './store.ts';
