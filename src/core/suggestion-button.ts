import type { SuggestionPurpose } from "./activity-suggestion";

// O botao carrega a atividade de origem: o toque pode chegar depois de outra
// atividade ja estar ativa.
const SUGGESTION_BUTTON_PREFIX: Record<SuggestionPurpose, string> = {
  advance: "suggestion_advance:",
  reinforce: "suggestion_reinforce:",
};

export function buildSuggestionButtonId(
  purpose: SuggestionPurpose,
  activityId: string,
): string {
  return `${SUGGESTION_BUTTON_PREFIX[purpose]}${activityId}`;
}

export function parseSuggestionButtonId(
  buttonId: string | undefined,
): { purpose: SuggestionPurpose; activityId: string } | null {
  if (!buttonId) return null;
  for (const purpose of ["advance", "reinforce"] as const) {
    const prefix = SUGGESTION_BUTTON_PREFIX[purpose];
    if (!buttonId.startsWith(prefix)) continue;
    const activityId = buttonId.slice(prefix.length);
    return activityId ? { purpose, activityId } : null;
  }
  return null;
}

export function isSuggestionButtonId(buttonId: string): boolean {
  return parseSuggestionButtonId(buttonId) !== null;
}
