"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { getJson } from "@/src/lib/api-client";
import { cn } from "@/src/lib/utils";
import {
  isSuggestionReasonKey,
  type SuggestionReasonKey,
} from "@/src/core/suggestion-reason";

// A sugestao pode passar por dois modelos (diagnostico e sugestao): passou
// disso, a opcao some e fica a lista normal.
const RECOMMENDATION_TIMEOUT_MS = 30_000;

export type NewActivityRecommendationData = {
  activityId: string;
  title: string;
  reasonKey: SuggestionReasonKey | null;
};

export type RecommendationState =
  | { status: "loading" }
  | { status: "ready"; recommendation: NewActivityRecommendationData }
  | { status: "hidden" };

type RecommendationBody = {
  recommendation?: {
    activityId?: unknown;
    title?: unknown;
    reasonKey?: unknown;
  } | null;
};

function parseRecommendation(body: RecommendationBody): NewActivityRecommendationData | null {
  const rec = body.recommendation;
  if (!rec || typeof rec.activityId !== "string" || typeof rec.title !== "string") {
    return null;
  }
  if (rec.title.trim() === "") return null;
  return {
    activityId: rec.activityId,
    title: rec.title,
    reasonKey: isSuggestionReasonKey(rec.reasonKey) ? rec.reasonKey : null,
  };
}

// Pede uma vez por abertura, na primeira vez que a entrada Objetivo aparece. A
// tela nunca espera: qualquer falha ou demora esconde a opcao.
export function useActivityRecommendation(isActive: boolean): {
  state: RecommendationState;
  hide: () => void;
} {
  const [state, setState] = useState<RecommendationState>({ status: "loading" });
  const [hasStarted, setHasStarted] = useState(false);

  useEffect(() => {
    if (isActive && !hasStarted) setHasStarted(true);
  }, [isActive, hasStarted]);

  useEffect(() => {
    if (!hasStarted) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      if (isCurrent) setState({ status: "hidden" });
      isCurrent = false;
    }, RECOMMENDATION_TIMEOUT_MS);
    void getJson<RecommendationBody>("/api/app/activities/recommendation").then(
      ({ ok, body }) => {
        if (!isCurrent) return;
        isCurrent = false;
        clearTimeout(timer);
        const recommendation = ok ? parseRecommendation(body) : null;
        setState(recommendation ? { status: "ready", recommendation } : { status: "hidden" });
      },
    );
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [hasStarted]);

  return { state, hide: () => setState({ status: "hidden" }) };
}

// Sem seta: nao ha mais nada para ver, tocar so seleciona e o rodape cria.
export function NewActivityRecommendation({
  state,
  isSelected,
  onSelect,
}: {
  state: RecommendationState;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("app.new_activity.recommended");
  const tReason = useTranslations("app.suggestion_reason");
  if (state.status === "hidden") return null;
  if (state.status === "loading") {
    return (
      <div
        role="status"
        aria-label={t("loading")}
        className="flex h-recommendation items-center justify-center rounded-panel border border-dashed border-border"
      >
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const { title, reasonKey } = state.recommendation;
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "flex min-h-recommendation w-full flex-col items-start justify-center gap-0.5 rounded-panel border px-4 py-2.5 text-left transition-colors hover:bg-accent",
        isSelected ? "border-primary ring-1 ring-primary" : "border-border",
      )}
    >
      <span className="rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-muted-foreground">
        {t("pill")}
      </span>
      <span className="block text-base font-semibold">{title}</span>
      {reasonKey && (
        <span className="block text-sm text-muted-foreground">{tReason(reasonKey)}</span>
      )}
    </button>
  );
}
