"use client";

import { Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  forwardRef,
  KeyboardEvent,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/src/components/ui/button";
import { Textarea } from "@/src/components/ui/textarea";
import { type Command, searchAutoCompleteCommands } from "@/src/lib/commands";
import { capitalizeFirst, cn } from "@/src/lib/utils";
import { VOICE_MAX_SEC, VOICE_WARN_SEC } from "@/src/lib/constants";
import { canRecordVoice } from "@/src/lib/voice-recording";
import { useToast } from "@/src/hooks/use-toast";
import {
  useVoiceRecorder,
  type VoiceCaptureError,
} from "@/src/hooks/use-voice-recorder";
import { RecordingBar } from "@/src/components/chat/recording-bar";
import {
  ComposerActionButton,
  type ComposerActionRole,
} from "@/src/components/chat/composer-action-button";
import { useHoldToRecord } from "@/src/hooks/use-hold-to-record";
import { useBlockPageScroll } from "@/src/hooks/use-block-page-scroll";
import { MicPermissionDialog } from "@/src/components/chat/mic-permission-dialog";

const COMPOSER_MAX_ROWS = 4;

const CAPTURE_ERROR_KEYS: Record<VoiceCaptureError, string> = {
  not_found: "mic_not_found",
  in_use: "mic_in_use",
  empty: "recording_failed",
  generic: "mic_generic",
};

const COMPOSER_BACKDROP_MASK =
  "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.85) 100%)";

// Preenche o espaco abaixo do composer no mobile (margem do teclado e area
// segura), para a conversa nunca aparecer por tras.
const COMPOSER_BELOW_FILL_CLASS =
  "pointer-events-none absolute inset-x-0 top-full -z-10 h-[calc(var(--cz-vv-offset,0px)+env(safe-area-inset-bottom))] md:hidden";

export type ComposerHandle = {
  focus: () => void;
};

type ComposerProps = {
  onSend: (text: string) => void | Promise<void>;
  // O clipe abre a modal de material; o arquivo nao e enviado pelo chat.
  onAttachClick?: () => void;
  onSendAudio?: (recording: Blob) => void | Promise<void>;
  disabled?: boolean;
  disabledReason?: string;
  // Substitui o placeholder padrao (ex: thread de duvida aberta).
  placeholder?: string;
  isWaitingForResponse?: boolean;
  // Linha da bandeja (aviso de revisao); fica montada para animar a saida.
  notice?: ReactNode;
  isNoticeVisible?: boolean;
};

export const Composer = forwardRef<ComposerHandle, ComposerProps>(
  function Composer(
    {
      onSend,
      onAttachClick,
      onSendAudio,
      disabled,
      disabledReason,
      placeholder,
      isWaitingForResponse,
      notice,
      isNoticeVisible = false,
    },
    ref,
  ) {
    const t = useTranslations("app.chat");
    const tErrors = useTranslations("app.errors");
    const { toast } = useToast();
    const [canRecord, setCanRecord] = useState(false);
    const recorder = useVoiceRecorder({
      onRecorded: (recording) => void onSendAudio?.(recording),
      onCaptureError: (error) =>
        toast({ description: tErrors(CAPTURE_ERROR_KEYS[error]) }),
    });
    const isRecording = recorder.status === "recording";
    const hold = useHoldToRecord({
      status: recorder.status,
      start: recorder.start,
      finish: recorder.finish,
      resumeAudio: recorder.resumeAudio,
    });
    const [text, setText] = useState("");
    const [activeIndex, setActiveIndex] = useState(0);
    const [menuDismissed, setMenuDismissed] = useState(false);
    const [hasNavigated, setHasNavigated] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    useBlockPageScroll(rootRef);

    useImperativeHandle(ref, () => ({
      focus: () => textareaRef.current?.focus(),
    }));

    const commandQuery = text !== "" && !/\s/.test(text) ? text : null;
    const isSlashQuery = commandQuery?.startsWith("/") ?? false;
    const commandMatches =
      commandQuery !== null ? searchAutoCompleteCommands(commandQuery) : [];
    const showCommandMenu =
      !disabled && !menuDismissed && commandMatches.length > 0;
    const clampedActiveIndex = Math.min(
      activeIndex,
      Math.max(commandMatches.length - 1, 0),
    );

    useLayoutEffect(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const style = getComputedStyle(textarea);
      const maxHeight =
        parseFloat(style.lineHeight) * COMPOSER_MAX_ROWS +
        parseFloat(style.paddingTop) +
        parseFloat(style.paddingBottom) +
        parseFloat(style.borderTopWidth) +
        parseFloat(style.borderBottomWidth);
      textarea.style.height = "auto";
      const contentHeight =
        textarea.scrollHeight +
        parseFloat(style.borderTopWidth) +
        parseFloat(style.borderBottomWidth);
      textarea.style.height = `${Math.min(contentHeight, maxHeight)}px`;
      textarea.style.overflowY = contentHeight > maxHeight ? "auto" : "hidden";
    }, [text]);

    useEffect(() => {
      setCanRecord(!!onSendAudio && canRecordVoice());
    }, [onSendAudio]);

    useEffect(() => {
      setActiveIndex(0);
      setHasNavigated(false);
      if (commandQuery === null) setMenuDismissed(false);
    }, [commandQuery]);

    useEffect(() => {
      if (!showCommandMenu) return;
      function handlePointerDown(e: PointerEvent) {
        if (!containerRef.current?.contains(e.target as Node)) {
          setMenuDismissed(true);
        }
      }
      document.addEventListener("pointerdown", handlePointerDown);
      return () =>
        document.removeEventListener("pointerdown", handlePointerDown);
    }, [showCommandMenu]);

    // O campo na tela manda: teclado de celular pode mudar o valor sem o
    // onChange chegar, e o botao mostraria mic com texto digitado.
    function syncTextFromField(): string {
      const value = textareaRef.current?.value ?? text;
      if (value !== text) setText(value);
      return value;
    }

    useEffect(() => {
      syncTextFromField();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Todo envio fecha o teclado do celular: a resposta pode abrir uma modal.
    // No desktop, quem envia devolve o foco ao campo.
    async function submitText(value: string) {
      // Blur antes de limpar: o sync do onBlur nao pode devolver o texto enviado.
      textareaRef.current?.blur();
      setText("");
      await onSend(value);
    }

    async function handleSend() {
      const trimmed = syncTextFromField().trim();
      if (!trimmed || disabled || isWaitingForResponse) return;
      await submitText(trimmed);
    }

    const actionRole: ComposerActionRole = hold.isHolding
      ? "hold"
      : isRecording
        ? "locked"
        : canRecord && !text
          ? "mic"
          : "send";

    const isActionDisabled =
      actionRole === "send"
        ? !text.trim() || !!disabled || !!isWaitingForResponse
        : actionRole === "mic" && (!!disabled || !!isWaitingForResponse);

    // No toque em enviar o campo nao pode perder o foco antes do click: o
    // teclado fecharia, o composer desceria e o click cairia fora do botao.
    // O iOS move o foco no mousedown sintetizado, que o preventDefault no
    // pointerdown nao cancela. O handleSend tira o foco depois de enviar.
    function handleActionPointerDown(
      event: ReactPointerEvent<HTMLButtonElement>,
    ) {
      if (actionRole === "send") {
        event.preventDefault();
        return;
      }
      if (actionRole !== "mic" || isActionDisabled) return;
      if (syncTextFromField()) {
        event.preventDefault();
        return;
      }
      hold.handlers.onPointerDown(event);
    }

    function handleActionMouseDown(event: ReactMouseEvent<HTMLButtonElement>) {
      if (actionRole === "send") event.preventDefault();
    }

    // Pelo ponteiro o mic ja comecou no pointerdown; o click sem ponteiro
    // (teclado, detail 0) grava no modo travado.
    function handleActionClick(event: ReactMouseEvent<HTMLButtonElement>) {
      if (hold.shouldIgnoreClick()) return;
      if (actionRole === "mic" && event.detail === 0 && !syncTextFromField()) {
        recorder.start();
      }
      if (actionRole === "locked") recorder.finish();
      if (actionRole === "send") void handleSend();
    }

    function selectCommand(command: Command) {
      setMenuDismissed(true);
      setActiveIndex(0);
      void submitText(`/${command.display.toLocaleLowerCase()}`);
    }

    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
      if (showCommandMenu) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setHasNavigated(true);
          setActiveIndex((i) => Math.min(i + 1, commandMatches.length - 1));
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setHasNavigated(true);
          setActiveIndex((i) => Math.max(i - 1, 0));
          return;
        }
        const isPlainEnter = e.key === "Enter" && !isSlashQuery && !hasNavigated;
        if ((e.key === "Enter" || e.key === "Tab") && !isPlainEnter) {
          e.preventDefault();
          selectCommand(commandMatches[clampedActiveIndex]);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setMenuDismissed(true);
          return;
        }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void handleSend();
      }
    }

    return (
      <div ref={rootRef} className="relative">
        {/* Fundo desfocado do footer, atrás de tudo. Usa a mesma cor do fundo
            do chat (thread.tsx) para o efeito só aparecer sobre as mensagens
            que passam por trás, sem mudar as laterais vazias. Rampa contínua:
            nasce transparente no topo e fica mais opaca até o fim. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[#F5F5F7] backdrop-blur-sm dark:bg-[#1C1C1E]"
          style={{
            maskImage: COMPOSER_BACKDROP_MASK,
            WebkitMaskImage: COMPOSER_BACKDROP_MASK,
          }}
        />
        <div
          aria-hidden
          className={cn(
            COMPOSER_BELOW_FILL_CLASS,
            "bg-[#F5F5F7] dark:bg-[#1C1C1E]",
          )}
        />
        <div
          className={cn(
            "flex flex-col gap-1 pt-2 transition-[padding] duration-200 motion-reduce:transition-none",
            isNoticeVisible
              ? "max-md:px-0 max-md:pb-0 md:px-3 md:pb-3"
              : "px-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)_-_0.75rem))]",
          )}
        >
          <div
            className={cn(
              "pointer-events-auto relative isolate mx-auto w-full max-w-3xl transition-[padding] duration-200 motion-reduce:transition-none",
              isNoticeVisible &&
                "rounded-t-tray px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] group-data-[keyboard-open]/composer:pb-2 md:rounded-tray md:p-2",
            )}
          >
            {notice && (
              <>
                <div
                  aria-hidden
                  className={cn(
                    "absolute inset-0 -z-10 rounded-[inherit] border border-primary/20 bg-primary/15 backdrop-blur-xl backdrop-saturate-150 transition-opacity duration-200 motion-reduce:transition-none max-md:border-b-0 dark:bg-primary/20",
                    isNoticeVisible ? "opacity-100" : "opacity-0",
                  )}
                />
                <div
                  aria-hidden
                  className={cn(
                    COMPOSER_BELOW_FILL_CLASS,
                    "bg-primary/15 backdrop-blur-xl backdrop-saturate-150 transition-opacity duration-200 motion-reduce:transition-none dark:bg-primary/20",
                    isNoticeVisible ? "opacity-100" : "opacity-0",
                  )}
                />
                <div
                  inert={!isNoticeVisible}
                  className={cn(
                    "grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none",
                    isNoticeVisible ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div
                      className={cn(
                        "pb-2 transition-transform duration-200 motion-reduce:transition-none",
                        isNoticeVisible ? "translate-y-0" : "translate-y-full",
                      )}
                    >
                      {notice}
                    </div>
                  </div>
                </div>
              </>
            )}
            <div ref={containerRef} className="relative w-full">
              {showCommandMenu && (
                <div className="pointer-events-auto absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-md">
                  <p className="px-3 pt-2 text-caption font-medium text-muted-foreground">
                    {t("commands_title")}
                  </p>
                  <ul
                    className="overflow-y-auto py-1"
                    style={{ maxHeight: "min(15rem, 40vh)" }}
                  >
                    {commandMatches.map((command, index) => (
                      <li key={command.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectCommand(command);
                          }}
                          onMouseEnter={() => {
                            setActiveIndex(index);
                            setHasNavigated(true);
                          }}
                          className={`flex min-h-touch w-full items-center px-3 py-2 text-left text-base ${
                            (isSlashQuery || hasNavigated) &&
                            index === clampedActiveIndex
                              ? "bg-accent text-accent-foreground"
                              : ""
                          }`}
                        >
                          <span className="font-medium whitespace-nowrap shrink-0">
                            {capitalizeFirst(command.display)}
                          </span>
                          <span className="ml-1.5 min-w-0 truncate text-muted-foreground">
                            - {command.description}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {isRecording && recorder.isWarning && (
                <div className="pointer-events-none absolute inset-x-0 bottom-full z-30 mb-2 flex justify-center">
                  <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-medium text-white shadow-sm">
                    {t("voice.time_warning", {
                      seconds: VOICE_MAX_SEC - VOICE_WARN_SEC,
                    })}
                  </span>
                </div>
              )}
              <div
                className={cn(
                  "pointer-events-auto flex w-full items-end gap-1.5 rounded-composer border border-border bg-background/70 backdrop-blur-xl backdrop-saturate-150 px-1.5 py-1 shadow-sm",
                )}
              >
                {isRecording ? (
                  <RecordingBar
                    mode={hold.isHolding ? "hold" : "locked"}
                    elapsedMs={recorder.elapsedMs}
                    levels={recorder.levels}
                    isWarning={recorder.isWarning}
                    onCancel={recorder.cancel}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={disabled || !onAttachClick}
                      onClick={onAttachClick}
                      aria-label={t("attach_file_aria")}
                      title={t("attach_file_title")}
                      className="touch-target mb-[var(--composer-button-offset)] flex h-composer w-composer shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Paperclip className="h-composer-icon w-composer-icon" />
                    </button>
                    <Textarea
                      id="input_text"
                      ref={textareaRef}
                      rows={1}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onCompositionEnd={syncTextFromField}
                      onBlur={syncTextFromField}
                      onKeyDown={handleKeyDown}
                      disabled={disabled}
                      placeholder={
                        disabled
                          ? (disabledReason ?? t("placeholder_archived"))
                          : (placeholder ?? t("placeholder_default"))
                      }
                      className="min-h-composer-field flex-1 resize-none rounded-none border-0 bg-transparent py-[var(--composer-field-padding)] leading-5 [overscroll-behavior-y:contain] [touch-action:pan-y] focus-visible:ring-0 focus-visible:ring-offset-0"
                    />
                  </>
                )}
                <ComposerActionButton
                  role={actionRole}
                  disabled={isActionDisabled}
                  onClick={handleActionClick}
                  onMouseDown={handleActionMouseDown}
                  onPointerDown={handleActionPointerDown}
                  onPointerUp={hold.handlers.onPointerUp}
                  onPointerCancel={hold.handlers.onPointerCancel}
                  onLostPointerCapture={hold.handlers.onLostPointerCapture}
                  onContextMenu={hold.handlers.onContextMenu}
                />
              </div>
            </div>
          </div>
        </div>
        <MicPermissionDialog
          open={recorder.status === "denied"}
          onConfirm={recorder.dismissDenied}
          onAfterClose={() => textareaRef.current?.focus()}
        />
      </div>
    );
  },
);
