"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Level } from "@/src/lib/prisma";
import type { DomainId } from "@/src/lib/constants";
import type { NewActivityMode } from "@/src/core/domain-param";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  skipModalAutoFocus,
} from "@/src/components/ui/dialog";
import { useIsMobile } from "@/src/hooks/use-is-mobile";
import { cn } from "@/src/lib/utils";
import { NewActivityDomainStep } from "./new-activity-domain-step";
import { NewActivityEntryTabs } from "./new-activity-entry-tabs";
import { NewActivityListStep } from "./new-activity-list-step";
import { NewActivityMaterialStep } from "./new-activity-material-step";

// Altura fixa para o corpo rolar por dentro. O conteudo desmonta ao fechar,
// entao o estado zera; trocar de entrada so esconde as outras, sem perder o
// que foi digitado ou enviado.
export function NewActivityModal({
  open,
  onOpenChange,
  initialMode,
  initialText,
  initialLevel,
  initialDomain,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode: NewActivityMode;
  initialText: string;
  initialLevel: Level;
  initialDomain: DomainId | null;
  onCreated: (level: Level) => void;
}) {
  const t = useTranslations("app.new_activity");
  const [mode, setMode] = useState<NewActivityMode>(initialMode);
  const [level, setLevel] = useState<Level>(initialLevel);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setLevel(initialLevel);
  }, [open, initialMode, initialLevel]);

  function handleCreated(): void {
    onCreated(level);
  }

  function paneClass(pane: NewActivityMode): string {
    return cn("flex min-h-0 flex-1 flex-col", mode !== pane && "hidden");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => skipModalAutoFocus(e, isMobile)}
        isFullScreenOnMobile
        className="flex h-[min(820px,var(--modal-max-h))] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <div className="shrink-0 px-5 pt-5 sm:px-6 sm:pt-6">
          <DialogTitle className="pr-8">{t("title")}</DialogTitle>
          <DialogDescription className="mt-1">
            {t(`entries.${mode}.subtitle`)}
          </DialogDescription>
        </div>
        <NewActivityEntryTabs value={mode} onChange={setMode} />

        <div className={paneClass("domain")}>
          <NewActivityDomainStep
            initialText={initialText}
            initialDomain={initialDomain}
            level={level}
            onLevelChange={setLevel}
            onCreated={handleCreated}
          />
        </div>
        <div className={paneClass("list")}>
          <NewActivityListStep
            level={level}
            onLevelChange={setLevel}
            onCreated={handleCreated}
          />
        </div>
        <div className={paneClass("doc")}>
          <NewActivityMaterialStep
            level={level}
            onLevelChange={setLevel}
            onCreated={handleCreated}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
