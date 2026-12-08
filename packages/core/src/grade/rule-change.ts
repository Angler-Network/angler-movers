/**
 * Until this date the rule expected a flat hour when the latest trades disagreed with the move. On the
 * live instance that call was right in 0 of 17 graded notes, so the rule makes no expectation there
 * now. Grades made before the date stay stored and shown.
 */
export const STALL_RULE_CHANGE = { date: '8 December 2026', right: 0, graded: 17 } as const;
