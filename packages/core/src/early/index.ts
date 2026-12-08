export { buildEarlyActive } from './build.ts';
export { createDetector, type Detector, watchedWallets } from './detect.ts';
export { type EarlyActiveNote, earlyActiveNoteSchema } from './model.ts';
export { createEarlyActive, type EarlyActive } from './service.ts';
export { type Candidate, watchedBuys } from './signal.ts';
export { createEarlyActiveStore, type EarlyActiveStore } from './store.ts';
export {
  EARLY_DEMO_EMPTY,
  EARLY_EMPTY,
  EARLY_INTRO,
  EARLY_LIMITS,
  earlyActiveMarkdown,
} from './text.ts';
