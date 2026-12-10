"use client";

import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";

export function NewActivityBackHeader({
  label,
  onBack,
  action,
}: {
  label: string;
  onBack: () => void;
  action?: React.ReactNode;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 px-3 pt-3 sm:px-4">
      <button
        type="button"
        onClick={onBack}
        aria-label={t("back_to_domains")}
        className="flex min-h-touch min-w-0 items-center gap-1 rounded-control px-1 text-base font-semibold hover:text-primary"
      >
        <ChevronLeft className="h-5 w-5 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      {action}
    </div>
  );
}
