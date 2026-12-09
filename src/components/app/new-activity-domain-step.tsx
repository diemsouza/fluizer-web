"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import type { Level } from "@/src/lib/prisma";
import {
  ACTIVITY_TEXT_MAX_CHARS,
  DOMAINS,
  DomainId,
  TOPIC_SUGGESTIONS,
} from "@/src/lib/constants";
import { postJson } from "@/src/lib/api-client";
import { cn } from "@/src/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/components/ui/select";
import {
  NewActivityFocusPanel,
  formatFocusSummary,
} from "./new-activity-focus-panel";
import { NewActivityFooter } from "./new-activity-footer";
import { NewActivityFeedbackView } from "./new-activity-feedback";
import {
  ActivityOutcomeBody,
  NewActivityFeedback,
  resolveActivityFeedback,
} from "./new-activity-outcome";
import { track } from "@/src/lib/analytics";

// Ordem na modal; DOMAINS segue outra ordem (simulador da home).
const DOMAIN_ORDER: DomainId[] = ["daily_life", "travel", "education", "work"];

export function NewActivityDomainStep({
  initialText,
  initialDomain,
  level,
  onLevelChange,
  onCreated,
}: {
  initialText: string;
  initialDomain: DomainId | null;
  level: Level;
  onLevelChange: (level: Level) => void;
  onCreated: () => void;
}) {
  const t = useTranslations("app.new_activity");
  const [activeDomain, setActiveDomain] = useState<DomainId>(
    initialDomain ?? DOMAIN_ORDER[0],
  );
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  // Texto vindo de um comando (prefill) abre direto no campo livre.
  const [isCustom, setIsCustom] = useState(initialText.trim().length > 0);
  const [text, setText] = useState(() =>
    initialText.slice(0, ACTIVITY_TEXT_MAX_CHARS),
  );
  const [focusKeys, setFocusKeys] = useState<string[]>([]);
  const [isFocusOpen, setIsFocusOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<NewActivityFeedback | null>(null);

  // Sugestao nao editada vai com o texto da sugestao: o servidor pula a
  // extracao do pedido (isUnchangedSuggestion).
  const requestText = isCustom ? text.trim() : (selectedLabel ?? "");
  const canSubmit = requestText.length > 0 && !isSubmitting;

  function updateText(next: string): void {
    setText(next.slice(0, ACTIVITY_TEXT_MAX_CHARS));
    setFeedback(null);
  }

  function changeDomain(next: DomainId): void {
    setActiveDomain(next);
    setSelectedLabel(null);
    setFeedback(null);
  }

  function appendExample(example: string): void {
    const base = text.trimEnd();
    updateText(base ? `${base} ${example}` : example);
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setFeedback(null);
    const { ok, body } = await postJson<ActivityOutcomeBody>(
      "/api/app/activities",
      {
        source: "text",
        text: requestText,
        level,
        domainKey: activeDomain,
        focusKeys,
      },
    );
    setIsSubmitting(false);
    if (ok) {
      track("activity_created", { source: "text", domain: activeDomain });
      onCreated();
      return;
    }
    setFeedback(resolveActivityFeedback(body));
  }

  return (
    <>
      <div className="shrink-0 px-5 pt-4 sm:px-6">
        <Select
          value={activeDomain}
          onValueChange={(next) => changeDomain(next as DomainId)}
        >
          <SelectTrigger
            aria-label={t("domain_label")}
            className="h-control w-full rounded-control text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DOMAIN_ORDER.map((domainKey) => (
              <SelectItem key={domainKey} value={domainKey}>
                {DOMAINS.find((domain) => domain.id === domainKey)?.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isCustom ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 sm:px-6">
          <div className="relative">
            <textarea
              value={text}
              onChange={(e) => updateText(e.target.value)}
              maxLength={ACTIVITY_TEXT_MAX_CHARS}
              rows={4}
              aria-label={t("text_label")}
              placeholder={t("placeholder")}
              className="w-full resize-none rounded-panel border border-input bg-muted/40 px-4 py-3 pb-7 text-base placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            />
            <span className="pointer-events-none absolute bottom-3 right-4 text-xs text-muted-foreground">
              {text.length}/{ACTIVITY_TEXT_MAX_CHARS}
            </span>
          </div>
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-label={t("suggestions_label")}
          className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-2 sm:px-4"
        >
          {TOPIC_SUGGESTIONS[activeDomain].map((label) => {
            const isSelected = selectedLabel === label;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  setSelectedLabel(label);
                  setFeedback(null);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-control px-2 py-2.5 text-left text-base transition-colors",
                  isSelected
                    ? "bg-primary/10 font-medium text-primary"
                    : "hover:bg-accent",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                    isSelected ? "border-primary" : "border-muted-foreground/60",
                  )}
                >
                  {isSelected && (
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                  )}
                </span>
                {label}
              </button>
            );
          })}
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

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-2 sm:px-6">
        <button
          type="button"
          onClick={() => {
            setIsCustom((prev) => !prev);
            setFeedback(null);
          }}
          className="flex min-h-touch items-center text-sm font-medium underline underline-offset-4 hover:text-primary"
        >
          {isCustom ? t("back_to_suggestions") : t("other_topic")}
        </button>
        <button
          type="button"
          onClick={() => setIsFocusOpen(true)}
          className="flex h-touch min-w-0 items-center gap-2 whitespace-nowrap rounded-control border border-input bg-background px-3 text-sm"
        >
          <span className="text-muted-foreground">{t("focus_label")}</span>
          <span className="truncate font-semibold">
            {formatFocusSummary(focusKeys, t("focus_general"))}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </div>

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
