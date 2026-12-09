"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Level } from "@/src/lib/prisma";
import type { DomainId } from "@/src/lib/constants";
import {
  DOMAIN_URL_PARAM,
  LEVEL_URL_PARAM,
  MODE_URL_PARAM,
  type NewActivityMode,
  parseDomainParam,
  parseLevelParam,
  parseModeParam,
  stripEntryParams,
} from "@/src/core/domain-param";
import { AddTermsModal } from "./add-terms-modal";
import { NewActivityModal } from "./new-activity-modal";
import { useProfileLevel } from "./profile-level-provider";
import { usePracticePill } from "./practice-pill-provider";

type NewActivityOpenOptions = { mode?: NewActivityMode; prefill?: string };

type NewActivityContextValue = {
  openNewActivity: (options?: NewActivityOpenOptions) => void;
  openAddTerms: (activityId: string) => void;
};

const NewActivityContext = createContext<NewActivityContextValue | null>(null);

export function useNewActivity(): NewActivityContextValue {
  const ctx = useContext(NewActivityContext);
  if (!ctx) throw new Error("useNewActivity fora do NewActivityProvider");
  return ctx;
}

// A criacao de atividade acontece so na modal; o chat recebe o resultado
// (geracao, "Pronto", primeira pergunta) pelo realtime.
export function NewActivityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { level, setLevel } = useProfileLevel();
  const { refresh: refreshPracticePill } = usePracticePill();
  const [open, setOpen] = useState(false);
  const [addTermsActivityId, setAddTermsActivityId] = useState<string | null>(
    null,
  );
  const [openedMode, setOpenedMode] = useState<NewActivityMode | null>(null);
  const [prefill, setPrefill] = useState("");
  const [presetDomain, setPresetDomain] = useState<DomainId | null>(null);
  const [presetMode, setPresetMode] = useState<NewActivityMode | null>(null);
  const [presetLevel, setPresetLevel] = useState<Level | null>(null);
  const urlDomain = parseDomainParam(searchParams.get(DOMAIN_URL_PARAM));
  const urlMode = parseModeParam(searchParams.get(MODE_URL_PARAM));
  const urlLevel = parseLevelParam(searchParams.get(LEVEL_URL_PARAM));
  const hasAutoOpened = useRef(false);

  // Guardados em estado para sobreviver a navegacao interna antes da criacao.
  useEffect(() => {
    if (urlDomain) setPresetDomain(urlDomain);
  }, [urlDomain]);

  useEffect(() => {
    if (urlLevel) setPresetLevel(urlLevel);
  }, [urlLevel]);

  // Com mode na URL a modal abre sozinha, uma vez, na entrada pedida; domain e
  // level sozinhos so pre-selecionam quando a modal abrir.
  useEffect(() => {
    if (!urlMode) return;
    setPresetMode(urlMode);
    if (hasAutoOpened.current) return;
    hasAutoOpened.current = true;
    setOpenedMode(urlMode);
    setOpen(true);
  }, [urlMode]);

  const openNewActivity = useCallback((options?: NewActivityOpenOptions) => {
    setOpenedMode(options?.mode ?? null);
    setPrefill(options?.prefill ?? "");
    setOpen(true);
  }, []);

  // Params da URL sao de uso unico: a primeira criacao descarta. O
  // replaceState do Next sincroniza useSearchParams sem nova navegacao.
  function discardPresets(): void {
    setPresetDomain(null);
    setPresetMode(null);
    setPresetLevel(null);
    const hasParam = [DOMAIN_URL_PARAM, MODE_URL_PARAM, LEVEL_URL_PARAM].some(
      (param) => searchParams.has(param),
    );
    if (!hasParam) return;
    const search = stripEntryParams(window.location.search);
    window.history.replaceState(null, "", `${pathname}${search}`);
  }

  // A criacao grava o nivel escolhido no perfil (new-activity-service).
  function handleCreated(createdLevel: Level): void {
    setLevel(createdLevel);
    setOpen(false);
    discardPresets();
    void refreshPracticePill();
    if (pathname !== "/app") {
      router.push("/app");
      return;
    }
    router.refresh();
  }

  const openAddTerms = useCallback((activityId: string) => {
    setAddTermsActivityId(activityId);
  }, []);

  function handleTermsAdded(): void {
    setAddTermsActivityId(null);
    void refreshPracticePill();
    router.refresh();
  }

  function handleCreateNewFromTerms(): void {
    setAddTermsActivityId(null);
    openNewActivity({ mode: "list" });
  }

  const value = useMemo(
    () => ({ openNewActivity, openAddTerms }),
    [openNewActivity, openAddTerms],
  );

  return (
    <NewActivityContext.Provider value={value}>
      {children}
      <NewActivityModal
        open={open}
        onOpenChange={setOpen}
        initialMode={openedMode ?? presetMode ?? "domain"}
        initialText={prefill}
        initialLevel={presetLevel ?? level ?? "basic"}
        initialDomain={presetDomain}
        onCreated={handleCreated}
      />
      <AddTermsModal
        activityId={addTermsActivityId}
        onOpenChange={(next) => {
          if (!next) setAddTermsActivityId(null);
        }}
        onAdded={handleTermsAdded}
        onCreateNew={handleCreateNewFromTerms}
      />
    </NewActivityContext.Provider>
  );
}
