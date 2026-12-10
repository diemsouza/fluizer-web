"use client";

import { useTranslations } from "next-intl";
import type { Level } from "@/src/lib/prisma";
import { Button } from "@/src/components/ui/button";
import { Spinner } from "@/src/components/ui/spinner";
import { NewActivityLevelSelect } from "./new-activity-level-select";

export function NewActivityFooter({
  level,
  onLevelChange,
  canSubmit,
  isSubmitting,
  onSubmit,
}: {
  level: Level;
  onLevelChange: (level: Level) => void;
  canSubmit: boolean;
  isSubmitting: boolean;
  onSubmit: () => void;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-border px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      <NewActivityLevelSelect
        value={level}
        onChange={onLevelChange}
        disabled={isSubmitting}
      />
      <Button
        type="button"
        size="lg"
        className="ml-auto max-sm:px-5"
        disabled={!canSubmit}
        onClick={onSubmit}
      >
        {isSubmitting && (
          <Spinner size="sm" className="mr-2 border-primary-foreground" />
        )}
        {isSubmitting ? t("creating") : t("continue")}
      </Button>
    </div>
  );
}
