import { MAX_ACTIVITY_QUESTIONS } from "../lib/constants";

// Uma pergunta por item, sem dar a volta na lista.
export function calculatePoolSize(itemCount: number): number {
  return Math.min(itemCount, MAX_ACTIVITY_QUESTIONS);
}
