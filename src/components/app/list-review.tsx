"use client";

import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import type { ListReview as ListReviewData } from "@/src/types/list-terms";

// O que entrou e o que nao entrou, antes de gravar qualquer coisa.
export function ListReview({
  review,
  minItems,
}: {
  review: ListReviewData;
  minItems: number;
}) {
  const t = useTranslations("app.new_activity.list");
  return (
    <div className="space-y-4">
      <section aria-label={t("review_accepted", { count: review.items.length })}>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Check className="h-4 w-4 text-primary" />
          {t("review_accepted", { count: review.items.length })}
        </h3>
        {review.items.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {review.items.map((item) => (
              <li
                key={`${item.term}-${item.raw}`}
                className="rounded-control border border-border px-3 py-2 text-sm"
              >
                <span className="font-medium">{item.term}</span>
                <span className="text-muted-foreground"> · {item.meaning}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {review.discarded.length > 0 && (
        <section
          aria-label={t("review_discarded", { count: review.discarded.length })}
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <X className="h-4 w-4 text-destructive" />
            {t("review_discarded", { count: review.discarded.length })}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {review.discarded.map((line) => (
              <li
                key={line.raw}
                className="rounded-control border border-destructive/40 px-3 py-2 text-sm"
              >
                <span className="break-words font-medium">{line.raw}</span>
                <span className="block text-xs text-muted-foreground">
                  {line.reason}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!review.canCreate && (
        <p role="alert" className="text-sm text-destructive">
          {t("review_too_few", { count: review.items.length, min: minItems })}
        </p>
      )}
    </div>
  );
}
