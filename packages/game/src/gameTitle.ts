// The game's name in one place. The name check isn't done (brief §1), so a rename is this one line;
// the Title scene, document.title and the web-app manifest all read it.
export const GAME_TITLE = 'RAILBIRD';

/** "RAILBIRD" → "Railbird", for the tab title and the manifest. */
export function displayTitle(title: string = GAME_TITLE): string {
  return title.charAt(0) + title.slice(1).toLowerCase();
}

/** Every fixed line on the menu screens, for the fit and guardrail tests. */
export const TITLE_LINES = {
  subtitle: "HOLD'EM COACH",
  footer: 'PRACTICE CHIPS ONLY. NOTHING IS SOLD.',
  resetAsk: 'ERASE YOUR PRACTICE CHIPS, BEST STREAK, DRILL SCORES AND CLIMB PROGRESS?',
  resetDone: 'PROGRESS ERASED. FRESH 1000 PRACTICE CHIPS.',
} as const;
