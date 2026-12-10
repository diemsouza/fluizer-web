import situationsJson from "../content/activity-situations.json";
import type { DomainId } from "../lib/constants";
import type { Level } from "../lib/prisma";

export type ActivitySituation = {
  domain: DomainId;
  levels: Level[];
  text: string;
};

// O JSON e validado por activity-situations.test.ts (objetivos, niveis e
// cobertura minima), entao o tipo e afirmado aqui.
export const ACTIVITY_SITUATIONS = situationsJson as ActivitySituation[];

// A ordem do arquivo vai da situacao mais facil para a mais dificil.
export function listSituations(domain: DomainId, level: Level): string[] {
  return ACTIVITY_SITUATIONS.filter(
    (situation) =>
      situation.domain === domain && situation.levels.includes(level),
  ).map((situation) => situation.text);
}

export function isSituationText(text: string, domain: DomainId): boolean {
  const trimmed = text.trim();
  return ACTIVITY_SITUATIONS.some(
    (situation) => situation.domain === domain && situation.text === trimmed,
  );
}
