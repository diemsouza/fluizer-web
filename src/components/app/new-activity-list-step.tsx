"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Level } from "@/src/lib/prisma";
import {
  checkListCount,
  countListLines,
  resolveListLimits,
} from "@/src/core/list-input";
import { postJson } from "@/src/lib/api-client";
import { track } from "@/src/lib/analytics";
import type { ListReview as ListReviewData } from "@/src/types/list-terms";
import { ListInput } from "./list-input";
import { ListReview } from "./list-review";
import { requestListReview } from "./list-client";
import { NewActivityFooter } from "./new-activity-footer";
import { NewActivityFeedbackView } from "./new-activity-feedback";
import {
  ActivityOutcomeBody,
  NewActivityFeedback,
  resolveActivityFeedback,
} from "./new-activity-outcome";

const LIST_LIMITS = resolveListLimits();

// Duas fases: digitar e revisar. A revisao so aparece quando algo foi descartado
// ou nao da para criar; com tudo aceito a atividade e criada direto.
export function NewActivityListStep({
  level,
  onLevelChange,
  onCreated,
}: {
  level: Level;
  onLevelChange: (level: Level) => void;
  onCreated: () => void;
}) {
  const t = useTranslations("app.new_activity");
  const [text, setText] = useState("");
  const [review, setReview] = useState<ListReviewData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<NewActivityFeedback | null>(null);

  const isListOk =
    checkListCount(countListLines(text), LIST_LIMITS) === "ok";
  const canSubmit = review ? review.canCreate : isListOk;

  function updateText(next: string): void {
    setText(next);
    setFeedback(null);
  }

  async function handleValidate(): Promise<void> {
    const result = await requestListReview("/api/app/activities/list/validate", text);
    if ("feedback" in result) {
      setFeedback(result.feedback);
      return;
    }
    const isAllAccepted = result.review.canCreate && result.review.discarded.length === 0;
    if (isAllAccepted) await handleCreate(result.review);
    else setReview(result.review);
  }

  async function handleCreate(current: ListReviewData): Promise<void> {
    const { ok, body } = await postJson<ActivityOutcomeBody>(
      "/api/app/activities",
      { source: "list", level, items: current.items },
    );
    if (ok) {
      track("activity_created", { source: "list" });
      onCreated();
      return;
    }
    setFeedback(resolveActivityFeedback(body));
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setFeedback(null);
    if (review) await handleCreate(review);
    else await handleValidate();
    setIsSubmitting(false);
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-4 sm:px-6">
        {review ? (
          <div className="pb-4">
            <ListReview review={review} minItems={LIST_LIMITS.min} />
            <button
              type="button"
              onClick={() => {
                setReview(null);
                setFeedback(null);
              }}
              className="mt-3 flex min-h-touch items-center text-sm font-medium underline underline-offset-4 hover:text-primary"
            >
              {t("list.review_edit")}
            </button>
          </div>
        ) : (
          <ListInput
            value={text}
            onChange={updateText}
            limits={LIST_LIMITS}
            showMin
            placeholder={t("list.placeholder")}
            disabled={isSubmitting}
            className="flex-1 pb-4"
          />
        )}
        {feedback && (
          <div className="pb-3">
            <NewActivityFeedbackView feedback={feedback} />
          </div>
        )}
      </div>

      <NewActivityFooter
        level={level}
        onLevelChange={onLevelChange}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
        onSubmit={() => void handleSubmit()}
      />
    </>
  );
}
