"use client";

import { useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import type { Level } from "@/src/lib/prisma";
import { ACTIVITY_TEXT_MAX_CHARS, DomainId } from "@/src/lib/constants";
import { listSituations } from "@/src/core/activity-situations";
import { postJson } from "@/src/lib/api-client";
import {
  NewActivityFocusPanel,
  formatFocusSummary,
} from "./new-activity-focus-panel";
import { NewActivityFooter } from "./new-activity-footer";
import { NewActivityFeedbackView } from "./new-activity-feedback";
import { NewActivityBackHeader } from "./new-activity-back-header";
import { NewActivityDomainList } from "./new-activity-domain-list";
import { NewActivitySituationList } from "./new-activity-situation-list";
import {
  ActivityOutcomeBody,
  NewActivityFeedback,
  resolveActivityFeedback,
} from "./new-activity-outcome";
import { track } from "@/src/lib/analytics";
import {
  NewActivityRecommendation,
  useActivityRecommendation,
} from "./new-activity-recommendation";

// Ordem na modal; DOMAINS segue outra ordem (simulador da home).
const DOMAIN_ORDER: DomainId[] = ["daily_life", "travel", "education", "work"];

type DomainView = "domains" | "situations" | "custom";

// Texto vindo de um comando (prefill) abre direto no campo livre; objetivo da
// URL abre direto nas situacoes dele.
function resolveInitialView(
  initialText: string,
  initialDomain: DomainId | null,
): DomainView {
  if (initialText.trim().length > 0) return "custom";
  return initialDomain ? "situations" : "domains";
}

// Enter so fecha o teclado: o envio e so pelo botao, para o usuario ainda
// poder mexer no resto da tela.
function closeKeyboardOnEnter(
  event: KeyboardEvent<HTMLTextAreaElement>,
): void {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
    return;
  }
  event.preventDefault();
  event.currentTarget.blur();
}

export function NewActivityDomainStep({
  initialText,
  initialDomain,
  isActive,
  level,
  onLevelChange,
  onCreated,
}: {
  initialText: string;
  initialDomain: DomainId | null;
  isActive: boolean;
  level: Level;
  onLevelChange: (level: Level) => void;
  onCreated: () => void;
}) {
  const t = useTranslations("app.new_activity");
  const [view, setView] = useState<DomainView>(() =>
    resolveInitialView(initialText, initialDomain),
  );
  const [activeDomain, setActiveDomain] = useState<DomainId | null>(
    initialDomain,
  );
  const [selectedSituation, setSelectedSituation] = useState<string | null>(
    null,
  );
  const [text, setText] = useState(() =>
    initialText.slice(0, ACTIVITY_TEXT_MAX_CHARS),
  );
  const [focusKeys, setFocusKeys] = useState<string[]>([]);
  const [isFocusOpen, setIsFocusOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<NewActivityFeedback | null>(null);
  const [isRecommendedSelected, setIsRecommendedSelected] = useState(false);
  const recommendation = useActivityRecommendation(isActive);
  const recommended =
    recommendation.state.status === "ready"
      ? recommendation.state.recommendation
      : null;
  const isRecommendedChoice =
    view === "domains" && isRecommendedSelected && recommended !== null;

  const situations = activeDomain ? listSituations(activeDomain, level) : [];
  // Marca que sai do filtro ao trocar o nivel deixa de valer.
  const situation =
    selectedSituation && situations.includes(selectedSituation)
      ? selectedSituation
      : null;
  const isCustom = view === "custom";
  // Situacao nao editada vai com o texto dela: o servidor pula a extracao do
  // pedido (isUnchangedSuggestion).
  const requestText = isCustom
    ? text.trim()
    : view === "situations"
      ? (situation ?? "")
      : "";
  const canSubmit =
    (requestText.length > 0 || isRecommendedChoice) && !isSubmitting;

  function changeView(next: DomainView): void {
    setView(next);
    setFeedback(null);
  }

  function toggleRecommended(): void {
    setIsRecommendedSelected((current) => !current);
    setFeedback(null);
  }

  // Sugestao que envelheceu ou falhou some sem aviso: fica a lista normal.
  async function submitRecommended(activityId: string): Promise<void> {
    setIsSubmitting(true);
    setFeedback(null);
    const { ok, body } = await postJson<ActivityOutcomeBody>("/api/app/activities", {
      source: "suggestion",
      activityId,
      purpose: "advance",
    });
    setIsSubmitting(false);
    if (ok) {
      track("activity_created", { source: "suggestion" });
      onCreated();
      return;
    }
    if (body.status === "unavailable") {
      setIsRecommendedSelected(false);
      recommendation.hide();
      return;
    }
    setFeedback(resolveActivityFeedback(body));
  }

  function selectDomain(next: DomainId): void {
    if (next !== activeDomain) setSelectedSituation(null);
    setActiveDomain(next);
    changeView("situations");
  }

  function updateText(next: string): void {
    setText(next.slice(0, ACTIVITY_TEXT_MAX_CHARS));
    setFeedback(null);
  }

  function appendExample(example: string): void {
    const base = text.trimEnd();
    updateText(base ? `${base} ${example}` : example);
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit) return;
    if (isRecommendedChoice && recommended) {
      await submitRecommended(recommended.activityId);
      return;
    }
    // Sem objetivo escolhido, o campo livre manda o primeiro como dica; o
    // objetivo extraido do texto prevalece (resolveActivityRequest).
    const domainKey = activeDomain ?? DOMAIN_ORDER[0];
    setIsSubmitting(true);
    setFeedback(null);
    const { ok, body } = await postJson<ActivityOutcomeBody>(
      "/api/app/activities",
      {
        source: "text",
        text: requestText,
        level,
        domainKey,
        focusKeys: isCustom ? focusKeys : [],
      },
    );
    setIsSubmitting(false);
    if (ok) {
      track("activity_created", { source: "text", domain: domainKey });
      onCreated();
      return;
    }
    setFeedback(resolveActivityFeedback(body));
  }

  return (
    <>
      {view === "domains" && (
        <NewActivityDomainList
          domains={DOMAIN_ORDER}
          recommendation={
            <NewActivityRecommendation
              state={recommendation.state}
              isSelected={isRecommendedChoice}
              onSelect={toggleRecommended}
            />
          }
          onSelectDomain={selectDomain}
          onSelectOther={() => changeView("custom")}
        />
      )}

      {view === "situations" && activeDomain && (
        <NewActivitySituationList
          domain={activeDomain}
          situations={situations}
          selected={situation}
          onSelect={(next) => {
            setSelectedSituation(next);
            setFeedback(null);
          }}
          onBack={() => changeView("domains")}
        />
      )}

      {isCustom && (
        <NewActivityBackHeader
          label={t("other_subjects")}
          onBack={() => changeView("domains")}
          action={
            <button
              type="button"
              onClick={() => setIsFocusOpen(true)}
              className="grid h-control min-w-0 grid-cols-[minmax(0,1fr)_auto] content-center gap-x-3 whitespace-nowrap rounded-control border border-input bg-background px-3 py-1 text-base transition-colors hover:bg-accent"
            >
              <span className="col-start-1 text-left text-caption leading-tight text-muted-foreground">
                {t("focus_label")}
              </span>
              <span className="col-start-1 truncate text-left font-semibold leading-tight">
                {formatFocusSummary(focusKeys, t("focus_general"))}
              </span>
              <ChevronDown className="col-start-2 row-span-2 row-start-1 h-4 w-4 opacity-50" />
            </button>
          }
        />
      )}

      {isCustom && (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 sm:px-6">
          <div className="relative">
            <textarea
              value={text}
              onChange={(e) => updateText(e.target.value)}
              maxLength={ACTIVITY_TEXT_MAX_CHARS}
              rows={4}
              enterKeyHint="done"
              onKeyDown={closeKeyboardOnEnter}
              aria-label={t("text_label")}
              placeholder={t("placeholder")}
              className="w-full resize-none rounded-panel border border-input bg-muted/40 px-4 py-3 pb-7 text-base placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            />
            <span className="pointer-events-none absolute bottom-3 right-4 text-xs text-muted-foreground">
              {text.length}/{ACTIVITY_TEXT_MAX_CHARS}
            </span>
          </div>
        </div>
      )}

      {feedback && (
        <div className="shrink-0 px-5 pb-1 sm:px-6">
          <NewActivityFeedbackView
            feedback={feedback}
            onExampleClick={isCustom ? appendExample : undefined}
          />
        </div>
      )}

      <NewActivityFooter
        level={level}
        onLevelChange={onLevelChange}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
        onSubmit={() => void handleSubmit()}
      />

      {isFocusOpen && (
        <NewActivityFocusPanel
          value={focusKeys}
          onDone={(next) => {
            setFocusKeys(next);
            setIsFocusOpen(false);
          }}
        />
      )}
    </>
  );
}
