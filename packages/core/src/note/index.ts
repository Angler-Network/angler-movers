export {
  checkGrounding,
  describeIssues,
  type Groundable,
  type GroundingIssue,
  type GroundingResult,
  groundedOnly,
  placeholderPattern,
} from './checks/grounding.ts';
export { DemoFixtureError, loadDemoFixture } from './demo.ts';
export {
  llmFixturesDir,
  loadNoteFixtures,
  type NoteFixture,
  noteFixtureSchema,
} from './fixtures.ts';
export {
  createNoteModel,
  LlmConfigError,
  LlmTruncatedError,
  type NoteModel,
} from './llm/provider.ts';
export { recordNoteFixture, saveNoteFixture } from './record.ts';
export { withoutRiskAfterCrash } from './render/call-section.ts';
export {
  ATTRIBUTION_TEXT,
  type CitedSource,
  citedSources,
  PROVIDER_NAMES,
  showsCoingecko,
} from './render/cited.ts';
export type { NoteFormat } from './render/dialects.ts';
export {
  changeDirection,
  type Direction,
  ELLIPSIS,
  formatAddress,
  formatClock,
  formatCount,
  formatPeriod,
  formatPrice,
  formatTime,
  formatUsd,
  formatValue,
  isFlatChange,
  MINUS,
  plural,
  signedUsd,
  usdDirection,
} from './render/format.ts';
export {
  evidenceById,
  type NoteSegment,
  splitPlaceholders,
  toPlainText,
  UngroundedNoteError,
} from './render/placeholders.ts';
export { firstSentences, type PostCard, shownFigure } from './render/post-card.ts';
export {
  DEMO_POST_TEXT,
  plainHeadline,
  renderBrief,
  renderNote,
  SHORT_POST_TEXT,
} from './render/render.ts';
export { allSentences } from './render/sections.ts';
export { terminalMoveNote } from './render/terminal.ts';
export { draftRejection, writeDraft, writeNote } from './write.ts';
