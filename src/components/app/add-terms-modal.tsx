"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { resolveListLimits } from "@/src/core/list-input";
import { LIST_MAX_ITEMS } from "@/src/lib/constants";
import { getJson, postJson } from "@/src/lib/api-client";
import { useToast } from "@/src/hooks/use-toast";
import { useIsMobile } from "@/src/hooks/use-is-mobile";
import { Button } from "@/src/components/ui/button";
import { Spinner } from "@/src/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  skipModalAutoFocus,
} from "@/src/components/ui/dialog";
import type { ListReview as ListReviewData } from "@/src/types/list-terms";
import { ListInput } from "./list-input";
import { ListReview } from "./list-review";
import { requestListReview } from "./list-client";
import { NewActivityFeedbackView } from "./new-activity-feedback";
import type { NewActivityFeedback } from "./new-activity-outcome";

type ExistingTerm = { id: string; term: string; meaning: string };

type AddOutcomeBody = { status?: string };

function toAddFeedback(status: string | undefined): NewActivityFeedback {
  if (status === "full") return { kind: "error", messageKey: "list_full" };
  if (status === "too_many") {
    return { kind: "error", messageKey: "list_too_many" };
  }
  return { kind: "error", messageKey: "generic" };
}

export function AddTermsModal({
  activityId,
  onOpenChange,
  onAdded,
  onCreateNew,
}: {
  activityId: string | null;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
  onCreateNew: () => void;
}) {
  const isOpen = activityId !== null;
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {activityId && (
        <AddTermsContent
          activityId={activityId}
          onAdded={onAdded}
          onCreateNew={onCreateNew}
        />
      )}
    </Dialog>
  );
}

function AddTermsContent({
  activityId,
  onAdded,
  onCreateNew,
}: {
  activityId: string;
  onAdded: () => void;
  onCreateNew: () => void;
}) {
  const t = useTranslations("app.new_activity");
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [existing, setExisting] = useState<ExistingTerm[] | null>(null);
  const [text, setText] = useState("");
  const [review, setReview] = useState<ListReviewData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<NewActivityFeedback | null>(null);

  useEffect(() => {
    let isCurrent = true;
    async function loadExisting(): Promise<void> {
      const { ok, body } = await getJson<{ items?: ExistingTerm[] }>(
        `/api/app/activities/${activityId}/terms`,
      );
      if (!isCurrent) return;
      if (ok && body.items) setExisting(body.items);
      else setFeedback({ kind: "error", messageKey: "generic" });
    }
    void loadExisting();
    return () => {
      isCurrent = false;
    };
  }, [activityId]);

  const limits = resolveListLimits(existing?.length ?? 0);
  const isFull = existing !== null && limits.max === 0;
  const baseUrl = `/api/app/activities/${activityId}/terms`;
  const canSubmit = review
    ? review.canCreate
    : text.trim().length > 0 && existing !== null && !isFull;

  async function handleValidate(): Promise<void> {
    const result = await requestListReview(`${baseUrl}/validate`, text);
    if ("feedback" in result) setFeedback(result.feedback);
    else setReview(result.review);
  }

  async function handleAdd(current: ListReviewData): Promise<void> {
    const { ok, body } = await postJson<AddOutcomeBody>(baseUrl, {
      items: current.items,
    });
    if (ok) {
      toast({ description: t("add_terms.added", { count: current.items.length }) });
      onAdded();
      return;
    }
    setFeedback(toAddFeedback(body.status));
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setFeedback(null);
    if (review) await handleAdd(review);
    else await handleValidate();
    setIsSubmitting(false);
  }

  return (
    <DialogContent
      onOpenAutoFocus={(e) => skipModalAutoFocus(e, isMobile)}
      isFullScreenOnMobile
      className="flex h-[min(720px,var(--modal-max-h))] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
    >
      <div className="shrink-0 px-5 pt-5 sm:px-6 sm:pt-6">
        <DialogTitle className="pr-8">{t("add_terms.title")}</DialogTitle>
        <DialogDescription className="mt-1">
          {t("add_terms.subtitle", { max: LIST_MAX_ITEMS })}
        </DialogDescription>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-4 sm:px-6">
        {existing === null && !feedback && (
          <Spinner size="sm" className="mx-auto my-6" />
        )}

        {existing !== null && existing.length > 0 && (
          <details className="mb-3 shrink-0 rounded-control border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">
              {t("add_terms.existing", { count: existing.length })}
            </summary>
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {existing.map((item) => (
                <li key={item.id}>
                  <span className="font-medium">{item.term}</span>
                  <span className="text-muted-foreground"> · {item.meaning}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {isFull && (
          <div className="space-y-3 pb-4">
            <p className="text-sm text-muted-foreground">
              {t("errors.list_full")}
            </p>
            <Button type="button" variant="outline" onClick={onCreateNew}>
              {t("add_terms.create_new")}
            </Button>
          </div>
        )}

        {existing !== null && !isFull && review && (
          <div className="pb-4">
            <ListReview review={review} minItems={limits.min} />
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
        )}

        {existing !== null && !isFull && !review && (
          <ListInput
            value={text}
            onChange={(next) => {
              setText(next);
              setFeedback(null);
            }}
            limits={limits}
            showMin={false}
            placeholder={t("add_terms.placeholder")}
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

      {!isFull && (
        <div className="flex shrink-0 items-center justify-end border-t border-border px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <Button
            type="button"
            size="lg"
            disabled={!canSubmit || isSubmitting}
            onClick={() => void handleSubmit()}
          >
            {isSubmitting && (
              <Spinner size="sm" className="mr-2 border-primary-foreground" />
            )}
            {isSubmitting ? t("creating") : t("add_terms.submit")}
          </Button>
        </div>
      )}
    </DialogContent>
  );
}
