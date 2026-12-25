"use client";

import { ulid } from "ulid";
import { isSuggestionButtonId } from "@/src/core/suggestion-button";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatThread } from "@/src/components/chat/thread";
import type { ComposerHandle } from "@/src/components/chat/composer";
import { isAnyAudioPlaying } from "@/src/components/chat/native-audio-player";
import { mapBroadcastRecord } from "@/src/components/chat/map-messages";
import type {
  FormattedMessageButton,
  Message,
  MessageStatus,
} from "@/src/components/chat/types";
import { resolveCommand } from "@/src/lib/commands";
import { getJson, postForm, postJson } from "@/src/lib/api-client";
import {
  useRealtimeMessages,
  type MessageChangeEvent,
} from "@/src/hooks/use-realtime-messages";
import { useIsMobile } from "@/src/hooks/use-is-mobile";
import { setupAudioUnlock } from "@/src/lib/audio-unlock";
import { findThreadEndIds } from "@/src/core/doubt";
import type { PracticeActions } from "@/src/core/practice-pill";
import { cn, delay, isAppUrl } from "@/src/lib/utils";
import { loadImageSize } from "@/src/lib/image-size";
import { buildVoiceNoteFile } from "@/src/lib/voice-recording";
import { useToast } from "@/src/hooks/use-toast";
import { usePracticePill } from "./practice-pill-provider";
import { useReminderFlow } from "./reminder-flow-provider";
import { useNewActivity } from "./new-activity-provider";
import { useProfileLevel } from "./profile-level-provider";
import { useSupportFlow } from "./support-flow-provider";
import { PracticeActionsRow } from "./practice-actions-row";
import { QuestionRatingBadge } from "@/src/components/chat/question-rating-badge";
import { QuestionRatingControls } from "./question-rating-controls";
import {
  REPLY_WAIT_TIMEOUT_MS,
  RETRY_NEW_ACTIVITY_BUTTON_ID,
} from "@/src/lib/constants";
import {
  consumeSentInSession,
  markSentInSession,
} from "@/src/lib/session-sent-messages";
import { track } from "@/src/lib/analytics";
import type {
  ClientCommand,
  ClientCommandAction,
  ClientCommandPayloads,
} from "@/src/types/client-command";

type MessagesResponse = { messages: Message[]; hasMore: boolean };

// buttonId na lista de opcoes, orderedIds no montar a frase.
type OptimisticSelection = {
  buttonId?: string;
  orderedIds?: string[];
  userExternalId: string;
};
type SentAnswer = { messageId: string; buttonId?: string; orderedIds?: string[] };
type OptimisticSelections = Record<string, OptimisticSelection>;

// Failsafe do "digitando": typing:start perdido ou canal caido. Mesmo limite
// do indicador nativo do WhatsApp.
const TYPING_TTL_MS = 25_000;
// O Realtime pode perder evento sem derrubar o canal (ex: tenant reiniciado):
// durante a vez do usuario, canal quieto por esse tempo busca as mensagens.
const REALTIME_QUIET_REFRESH_MS = 5_000;
const MIN_LOADING_OLDER_MS = 400;
// Limite do pre-carregamento da imagem que chega pelo broadcast; passando
// disso, a bolha entra sem dimensoes.
const IMAGE_SIZE_TIMEOUT_MS = 4_000;
// Conta sem telefone: o cadastro do numero abre sozinho uma vez, nessa pausa
// depois da mensagem-guia da primeira resposta, sem cortar audio tocando.
const PHONE_PROMPT_DELAY_MS = 3_000;
const PHONE_PROMPT_AUDIO_POLL_MS = 500;

function nowTime(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

async function withImageSize(message: Message): Promise<Message> {
  if (message.type !== "image" || !message.imageUrl || message.imageWidth) {
    return message;
  }
  const size = await loadImageSize(message.imageUrl, IMAGE_SIZE_TIMEOUT_MS);
  if (!size) return message;
  return { ...message, imageWidth: size.width, imageHeight: size.height };
}

type ClientCommandHandlers = {
  [A in ClientCommandAction]: (payload: ClientCommandPayloads[A]) => void;
};

function runClientCommand(
  command: ClientCommand,
  handlers: ClientCommandHandlers,
): void {
  const handler = handlers[command.action] as (
    payload: ClientCommand["payload"],
  ) => void;
  handler(command.payload);
}

function sameMessage(a: Message, key: string): boolean {
  return a.id === key || a.externalId === key;
}

// O broadcast nao traz o content-type da midia: o audio enviado pelo usuario
// segue tocando pelo blob local, sem baixar de novo.
function mergeServerMessage(local: Message, server: Message): Message {
  const keepsLocalAudio = local.audioUrl?.startsWith("blob:") ?? false;
  return {
    ...local,
    ...server,
    status: "sent",
    ...(keepsLocalAudio
      ? { audioUrl: local.audioUrl, audioContentType: local.audioContentType }
      : {}),
  };
}

function isSameInteractive(
  a: Message["interactive"],
  b: Message["interactive"],
): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function mergeServerInteractive(prev: Message[], server: Message): Message[] {
  const idx = prev.findIndex((m) => m.id === server.id);
  if (
    idx === -1 ||
    isSameInteractive(prev[idx].interactive, server.interactive)
  ) {
    return prev;
  }
  const next = [...prev];
  next[idx] = { ...next[idx], interactive: server.interactive };
  return next;
}

function mergeServerRating(prev: Message[], server: Message): Message[] {
  if (server.questionRating === undefined) return prev;
  const idx = prev.findIndex((m) => m.id === server.id);
  if (idx === -1 || prev[idx].questionRating === server.questionRating) {
    return prev;
  }
  const next = [...prev];
  next[idx] = { ...next[idx], questionRating: server.questionRating };
  return next;
}

// Servidor vence: a selecao local so vale enquanto a mensagem nao veio
// travada do servidor.
function applyOptimisticSelections(
  messages: Message[],
  selections: OptimisticSelections,
): Message[] {
  if (Object.keys(selections).length === 0) return messages;
  return messages.map((m) => {
    const selection = selections[m.id];
    if (!selection || !m.interactive || m.interactive.disabled) return m;
    return {
      ...m,
      interactive: {
        ...m.interactive,
        disabled: true,
        ...(selection.orderedIds
          ? { orderedIds: selection.orderedIds }
          : { selectedId: selection.buttonId }),
      },
    };
  });
}

function findOpenOptionMessageId(
  messages: Message[],
  buttonId: string,
): string | null {
  const target = [...messages]
    .reverse()
    .find(
      (m) =>
        m.interactive?.isOptionList &&
        !m.interactive.disabled &&
        m.interactive.buttons.some((b) => b.id === buttonId),
    );
  return target?.id ?? null;
}

export function LiveThreadClient({
  userId,
  currentActivityId,
  initialMessages,
  initialHasMoreOlder,
  needsAutoStart,
  pendingReviewCount = 0,
  showPendingReviewBanner = false,
  shouldPromptPhone = false,
}: {
  userId: string;
  currentActivityId: string | null;
  initialMessages: Message[];
  initialHasMoreOlder: boolean;
  needsAutoStart: boolean;
  pendingReviewCount?: number;
  showPendingReviewBanner?: boolean;
  shouldPromptPhone?: boolean;
}) {
  const t = useTranslations("app.onboarding");
  const tChat = useTranslations("app.chat");
  const tErrors = useTranslations("app.errors");
  const { toast } = useToast();
  const router = useRouter();
  const {
    registerSender,
    refresh: refreshPracticePill,
    practiceActions,
    isContinuing,
    finishTurn,
    isDoubtMode,
  } = usePracticePill();
  const { openReminder } = useReminderFlow();
  const { openNewActivity } = useNewActivity();
  const { openLevel } = useProfileLevel();
  const { openSupport } = useSupportFlow();
  const isMobile = useIsMobile();
  const fileLabels = {
    image: tChat("file_type_image"),
    pdf: tChat("file_type_pdf"),
    text: tChat("file_type_text"),
    generic: tChat("file_type_generic"),
  };
  const [messages, setMessages] = useState(initialMessages);
  const [optimisticSelections, setOptimisticSelections] =
    useState<OptimisticSelections>({});
  const [starting, setStarting] = useState(needsAutoStart);
  const [waitTimedOut, setWaitTimedOut] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isTurnActive, setIsTurnActive] = useState(false);
  const lastRealtimeEventAtRef = useRef(0);
  const botInsertQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [hasMoreOlder, setHasMoreOlder] = useState(initialHasMoreOlder);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [showPendingReview, setShowPendingReview] = useState(
    showPendingReviewBanner,
  );
  const autoStartTriggered = useRef(false);
  const composerRef = useRef<ComposerHandle>(null);
  const knownActivityIdRef = useRef(currentActivityId);
  const mountedAtRef = useRef(new Date().toISOString());
  const hasPhonePromptedRef = useRef(!shouldPromptPhone);
  const trackedFirstAnswerIdRef = useRef<string | null>(null);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const pendingFilesRef = useRef<Map<string, File>>(new Map());
  const blobUrlsRef = useRef<string[]>([]);

  const stopTyping = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;
    setIsTyping(false);
  }, []);

  const startTyping = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(stopTyping, TYPING_TTL_MS);
    setIsTyping(true);
  }, [stopTyping]);

  const beginTurn = useCallback(() => {
    lastRealtimeEventAtRef.current = Date.now();
    setIsTurnActive(true);
  }, []);

  // A bandeja encolhe o composer e mexe no chat: some junto da mensagem nova.
  const isHidingReviewOnNextMessageRef = useRef(false);

  const handleContinue = useCallback(() => {
    isHidingReviewOnNextMessageRef.current = true;
    beginTurn();
  }, [beginTurn]);

  // Foco no mesmo toque: no iOS o teclado so abre dentro do gesto do usuario.
  const handleOpenDoubt = useCallback(() => {
    composerRef.current?.focus();
    beginTurn();
  }, [beginTurn]);

  useEffect(() => stopTyping, [stopTyping]);

  useEffect(() => {
    const blobUrls = blobUrlsRef.current;
    return () => blobUrls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const clearSelectionByUserMessage = useCallback((externalId: string) => {
    setOptimisticSelections((prev) => {
      const entry = Object.entries(prev).find(
        ([, s]) => s.userExternalId === externalId,
      );
      if (!entry) return prev;
      const next = { ...prev };
      delete next[entry[0]];
      return next;
    });
  }, []);

  const setMessageStatus = useCallback(
    (externalId: string, status: MessageStatus) => {
      if (status === "sent") pendingFilesRef.current.delete(externalId);
      setMessages((prev) =>
        prev.map((m) => (m.externalId === externalId ? { ...m, status } : m)),
      );
    },
    [],
  );

  const refreshMessages = useCallback(async () => {
    const { ok, body } = await getJson<MessagesResponse>("/api/app/messages");
    if (!ok) return;

    setMessages((prev) => {
      const prevIds = new Set(prev.map((m) => m.id));
      const prevExternalIds = new Set(
        prev.filter((m) => m.externalId).map((m) => m.externalId as string),
      );
      let changed = false;

      const reconciled = prev.map((m) => {
        if (m.from === "bot" && m.interactive) {
          const server = body.messages.find((s) => s.id === m.id);
          if (server && !isSameInteractive(m.interactive, server.interactive)) {
            changed = true;
            return { ...m, interactive: server.interactive };
          }
        }
        if (m.type === "audio" && !m.translation) {
          const server = body.messages.find((s) => s.id === m.id);
          if (server?.translation) {
            changed = true;
            return { ...m, translation: server.translation };
          }
        }
        if (m.from === "bot" && m.questionRating === undefined) {
          const server = body.messages.find((s) => s.id === m.id);
          if (server?.questionRating !== undefined) {
            changed = true;
            return { ...m, questionRating: server.questionRating };
          }
        }
        // Transcricao chega no INSERT do broadcast; se ele se perdeu, a bolha
        // otimista (ja "sent") so e achada pelo externalId.
        if (m.from === "user" && m.type === "audio" && !m.transcription) {
          const server = body.messages.find(
            (s) => !!m.externalId && s.externalId === m.externalId,
          );
          if (server?.transcription) {
            changed = true;
            return { ...m, transcription: server.transcription };
          }
        }
        // O recuo da thread vem do servidor: a bolha otimista nasce sem parentId.
        if (m.from === "user" && !m.parentId && m.externalId) {
          const server = body.messages.find((s) => s.externalId === m.externalId);
          if (server?.parentId) {
            changed = true;
            return { ...m, parentId: server.parentId };
          }
        }
        if (!m.status || m.status === "sent" || !m.externalId) return m;
        const server = body.messages.find((s) => s.externalId === m.externalId);
        if (!server) return m;
        changed = true;
        return mergeServerMessage(m, server);
      });

      const toAppend = body.messages.filter(
        (s) =>
          !prevIds.has(s.id) &&
          !(s.externalId && prevExternalIds.has(s.externalId)),
      );
      if (toAppend.length === 0) return changed ? reconciled : prev;
      return [...reconciled, ...toAppend];
    });

    if (body.messages.length > 0) setStarting(false);
    const known = messagesRef.current;
    const hasNewBotMessage = body.messages.some(
      (s) =>
        s.from === "bot" &&
        !known.some(
          (m) =>
            m.id === s.id || (!!s.externalId && m.externalId === s.externalId),
        ),
    );
    if (hasNewBotMessage) stopTyping();
  }, [stopTyping]);

  // typing:stop sai no fim de cada vez no servidor: busca o que o broadcast
  // possa ter perdido no caminho.
  const handleTyping = (isActive: boolean): void => {
    lastRealtimeEventAtRef.current = Date.now();
    if (isActive) {
      startTyping();
      return;
    }
    stopTyping();
    setIsTurnActive(false);
    void refreshMessages();
    void finishTurn();
  };

  useEffect(() => {
    if (!isTurnActive) return;
    const timer = setInterval(() => {
      const quietMs = Date.now() - lastRealtimeEventAtRef.current;
      if (quietMs >= REPLY_WAIT_TIMEOUT_MS) {
        setIsTurnActive(false);
        return;
      }
      if (quietMs >= REALTIME_QUIET_REFRESH_MS) {
        void refreshMessages();
        void refreshPracticePill();
      }
    }, REALTIME_QUIET_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isTurnActive, refreshMessages, refreshPracticePill]);

  // Imagem do broadcast vem sem dimensoes: pre-carrega para a bolha nascer
  // com a altura final. A fila mantem a ordem das mensagens seguintes.
  const enqueueBotMessage = (message: Message): void => {
    const previous = botInsertQueueRef.current;
    botInsertQueueRef.current = (async () => {
      await previous;
      const sized = await withImageSize(message);
      const key = sized.externalId ?? sized.id;
      stopTyping();
      setMessages((prev) =>
        prev.some((m) => sameMessage(m, key)) ? prev : [...prev, sized],
      );
    })();
  };

  const handleRealtimeEvent = (
    record: Record<string, unknown> | undefined,
    event: MessageChangeEvent,
  ): void => {
    lastRealtimeEventAtRef.current = Date.now();
    if (!record) {
      void refreshMessages();
      return;
    }
    const mapped = mapBroadcastRecord(record, fileLabels);
    const key = mapped.externalId ?? mapped.id;

    if (mapped.from === "user") {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => sameMessage(m, key));
        if (idx !== -1) {
          pendingFilesRef.current.delete(key);
          const next = [...prev];
          next[idx] = mergeServerMessage(next[idx], mapped);
          return next;
        }
        return event === "UPDATE" ? prev : [...prev, mapped];
      });
      // O servidor grava o estado da lista de opcoes antes de salvar a
      // mensagem do usuario: a partir daqui o refresh ja traz o estado final.
      const hasSelection = Object.values(optimisticSelections).some(
        (s) => s.userExternalId === key,
      );
      if (hasSelection) {
        void refreshMessages().then(() => clearSelectionByUserMessage(key));
      }
      return;
    }

    if (messagesRef.current.some((m) => sameMessage(m, key))) {
      setMessages((prev) =>
        mergeServerRating(mergeServerInteractive(prev, mapped), mapped),
      );
      return;
    }
    // UPDATE de mensagem fora da memoria e de outro dia (ex.: reopenQuestion
    // liga o snapshotId ao voto antigo): entra so quando carregar as antigas.
    if (event === "UPDATE") return;

    // Atividade nova e criada de forma assincrona (after() da criacao, onboarding):
    // o sidebar vem do server layout e so atualiza com refresh.
    const activityId =
      typeof record.activity_id === "string" ? record.activity_id : null;
    if (activityId && activityId !== knownActivityIdRef.current) {
      knownActivityIdRef.current = activityId;
      router.refresh();
    }

    void refreshPracticePill();
    enqueueBotMessage(mapped);
    setStarting(false);
    // Mensagem de audio de feedback chega via broadcast sem a traducao
    // (mapBroadcastRecord nao faz join com Question) - a rota /api/app/messages
    // ja tem, entao um refresh logo em seguida preenche via refreshMessages.
    if (mapped.type === "audio") void refreshMessages();
  };

  const loadOlderMessages = useCallback(async () => {
    if (!hasMoreOlder || isLoadingOlder || messages.length === 0) return;
    const startedAt = Date.now();
    setIsLoadingOlder(true);
    const { ok, body } = await getJson<MessagesResponse>(
      `/api/app/messages?before=${messages[0].id}`,
    );
    if (ok) {
      setMessages((prev) => [...body.messages, ...prev]);
      setHasMoreOlder(body.hasMore);
    }
    const wait = Math.max(MIN_LOADING_OLDER_MS - (Date.now() - startedAt), 0);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    setIsLoadingOlder(false);
  }, [messages, hasMoreOlder, isLoadingOlder]);

  const triggerAutoStart = useCallback(() => {
    if (!needsAutoStart || autoStartTriggered.current) return;
    autoStartTriggered.current = true;
    beginTurn();
    void postJson("/api/app/conversation/start", {});
  }, [needsAutoStart, beginTurn]);

  const handleReconnect = useCallback(() => {
    void refreshMessages();
    void refreshPracticePill();
    const pending = messagesRef.current.find(
      (m) => m.from === "user" && m.status === "failed",
    );
    if (pending) void handleRetrySend(pending.externalId ?? pending.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshMessages, refreshPracticePill]);

  useRealtimeMessages(
    userId,
    handleRealtimeEvent,
    handleReconnect,
    triggerAutoStart,
    handleTyping,
  );

  useEffect(() => {
    if (!needsAutoStart) return;
    // Rede lenta ou canal Realtime indisponível: garante que o onboarding
    // ainda dispara em vez de travar esperando o evento "SUBSCRIBED".
    const fallback = setTimeout(triggerAutoStart, 3000);
    return () => clearTimeout(fallback);
  }, [needsAutoStart, triggerAutoStart]);

  const lastMessage = messages[messages.length - 1];
  const lastKey = lastMessage?.externalId ?? lastMessage?.id;
  const isLastFromUser = lastMessage?.from === "user";
  const isSendPending = isLastFromUser && lastMessage?.status === "sending";
  const isWaitingForResponse =
    isLastFromUser && lastMessage?.status !== "failed" && !waitTimedOut;

  useEffect(() => {
    if (!isLastFromUser || lastMessage?.status === "failed") {
      setWaitTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setWaitTimedOut(true), REPLY_WAIT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isLastFromUser, lastKey, lastMessage?.status]);

  useEffect(() => {
    setupAudioUnlock();
  }, []);

  // So a guia que chegou nesta sessao e ainda e a ultima mensagem: se a pessoa
  // ja seguiu (Praticar), a pausa acabou e o pedido fica para a proxima.
  const phonePromptGuideId =
    lastMessage?.isFirstFeedbackGuide &&
    (lastMessage.date ?? "") > mountedAtRef.current
      ? lastMessage.id
      : null;

  useEffect(() => {
    if (!phonePromptGuideId || trackedFirstAnswerIdRef.current === phonePromptGuideId) return;
    trackedFirstAnswerIdRef.current = phonePromptGuideId;
    track("activity_first_answer", {});
  }, [phonePromptGuideId]);

  // Mensagem de comando so executa em resposta a um envio desta aba, uma vez:
  // historico, outra aba, outro dispositivo e reload nunca executam.
  useEffect(() => {
    const handlers: ClientCommandHandlers = {
      open_create_activity: (payload) =>
        openNewActivity({ prefill: payload.prefill }),
      open_support: openSupport,
      open_level: openLevel,
    };
    for (const message of messages) {
      if (!message.command) continue;
      if (!consumeSentInSession(message.command.replyTo)) continue;
      runClientCommand(message.command, handlers);
    }
  }, [messages, openNewActivity, openSupport, openLevel]);

  useEffect(() => {
    if (!phonePromptGuideId || hasPhonePromptedRef.current) return;
    let timer = setTimeout(function openWhenAudioIdle() {
      if (isAnyAudioPlaying()) {
        timer = setTimeout(openWhenAudioIdle, PHONE_PROMPT_AUDIO_POLL_MS);
        return;
      }
      hasPhonePromptedRef.current = true;
      openReminder();
      void postJson("/api/app/account/phone-prompt", {});
    }, PHONE_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [phonePromptGuideId, openReminder]);

  function selectOption(answer: SentAnswer, userExternalId: string): void {
    const { messageId, buttonId, orderedIds } = answer;
    setOptimisticSelections((prev) => ({
      ...prev,
      [messageId]: { buttonId, orderedIds, userExternalId },
    }));
  }

  async function handleSend(text: string, option?: SentAnswer) {
    beginTurn();
    const command = resolveCommand(text);
    if (showPendingReview && (command === "practice_now" || command === "continue")) {
      setShowPendingReview(false);
    }
    const externalId = ulid();
    markSentInSession(externalId);
    setMessages((prev) => [
      ...prev,
      {
        id: externalId,
        externalId,
        from: "user",
        text,
        time: nowTime(),
        date: new Date().toISOString(),
        status: "sending",
        buttonId: option?.buttonId,
      },
    ]);
    if (option) selectOption(option, externalId);
    const { ok } = await postJson("/api/app/messages", {
      text,
      externalId,
      buttonId: option?.buttonId,
      messageId: option?.messageId,
    });
    // No mobile o textarea foi desfocado no envio (Composer.handleSend) pra
    // fechar o teclado - refocar aqui reabriria. So no desktop mantem o foco
    // pro usuario continuar digitando sem precisar clicar de novo.
    if (!isMobile) composerRef.current?.focus();
    if (!ok) clearSelectionByUserMessage(externalId);
    setMessageStatus(externalId, ok ? "sent" : "failed");
  }

  async function uploadVoiceNote(
    externalId: string,
    file: File,
  ): Promise<boolean> {
    const { ok } = await postForm(
      "/api/app/messages/upload",
      buildUploadForm("audio", externalId, file),
    );
    return ok;
  }

  // Gravacao que nao vira arquivo de audio nao entra no chat: nao ha o que
  // reenviar.
  async function prepareVoiceNote(recording: Blob): Promise<File | null> {
    try {
      return await buildVoiceNoteFile(recording);
    } catch (err) {
      console.error("[prepareVoiceNote] failed:", err);
      toast({ description: tErrors("recording_failed") });
      return null;
    }
  }

  async function handleSendAudio(recording: Blob) {
    const file = await prepareVoiceNote(recording);
    if (!file) return;
    beginTurn();
    const externalId = ulid();
    markSentInSession(externalId);
    const audioUrl = URL.createObjectURL(recording);
    blobUrlsRef.current.push(audioUrl);
    pendingFilesRef.current.set(externalId, file);
    setMessages((prev) => [
      ...prev,
      {
        id: externalId,
        externalId,
        from: "user",
        time: nowTime(),
        date: new Date().toISOString(),
        type: "audio",
        audioUrl,
        audioContentType: recording.type,
        status: "sending",
      },
    ]);
    const ok = await uploadVoiceNote(externalId, file);
    setMessageStatus(externalId, ok ? "sent" : "failed");
  }

  async function handleRetrySend(externalId: string) {
    const target = messagesRef.current.find((m) => m.externalId === externalId);
    if (!target || target.status !== "failed") return;
    beginTurn();
    setMessageStatus(externalId, "sending");
    await delay(2);

    if (target.type === "audio") {
      const file = pendingFilesRef.current.get(externalId);
      const ok = file ? await uploadVoiceNote(externalId, file) : false;
      setMessageStatus(externalId, ok ? "sent" : "failed");
      return;
    }

    const optionMessageId = target.buttonId
      ? findOpenOptionMessageId(messagesRef.current, target.buttonId)
      : null;
    if (target.buttonId && optionMessageId) {
      selectOption(
        { messageId: optionMessageId, buttonId: target.buttonId },
        externalId,
      );
    }
    const { ok } = await postJson("/api/app/messages", {
      text: target.text ?? "",
      externalId,
      buttonId: target.buttonId,
      messageId: optionMessageId ?? undefined,
    });
    if (!ok) clearSelectionByUserMessage(externalId);
    setMessageStatus(externalId, ok ? "sent" : "failed");
  }

  function handleAudioPlay(externalId: string) {
    void postJson("/api/app/messages/played", { externalId }).catch(() => {});
  }

  function handleButtonClick(
    button: FormattedMessageButton,
    messageId: string,
  ) {
    if (button.type === "link" && button.url) {
      if (isAppUrl(button.url)) {
        window.location.assign(button.url);
        return;
      }
      window.open(button.url, "_blank", "noopener,noreferrer");
      return;
    }
    const target = messagesRef.current.find((m) => m.id === messageId);
    if (button.id === RETRY_NEW_ACTIVITY_BUTTON_ID || isSuggestionButtonId(button.id)) {
      if (target?.interactive?.disabled || optimisticSelections[messageId]) return;
      void handleSend(button.label, { messageId, buttonId: button.id });
      return;
    }
    if (!target?.interactive?.isOptionList) {
      void handleSend(`/${button.label.toLowerCase()}`);
      return;
    }
    if (target.interactive.disabled || optimisticSelections[messageId]) return;
    void handleSend(button.label, { messageId, buttonId: button.id });
  }

  // A frase vai como texto comum; a montagem so trava o card ate o servidor
  // gravar o estado.
  function handleWordOrderSubmit(orderedIds: string[], messageId: string) {
    const target = messagesRef.current.find((m) => m.id === messageId);
    if (!target?.interactive?.isWordOrder) return;
    if (target.interactive.disabled || optimisticSelections[messageId]) return;
    const labelById = new Map(
      target.interactive.buttons.map((b) => [b.id, b.label]),
    );
    const sentence = orderedIds.map((id) => labelById.get(id) ?? "").join(" ");
    void handleSend(sentence, { messageId, orderedIds });
  }

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;
  useEffect(() => {
    registerSender((text) => handleSendRef.current(text));
    return () => registerSender(null);
  }, [registerSender]);

  const visibleMessages = useMemo(
    () =>
      applyOptimisticSelections(
        messages.filter((m) => m.command === undefined),
        optimisticSelections,
      ),
    [messages, optimisticSelections],
  );
  const tailId = visibleMessages.at(-1)?.id;
  const threadEndIds = useMemo(
    () => findThreadEndIds(visibleMessages),
    [visibleMessages],
  );

  useEffect(() => {
    if (!isHidingReviewOnNextMessageRef.current) return;
    isHidingReviewOnNextMessageRef.current = false;
    setShowPendingReview(false);
  }, [tailId]);

  // Ao tocar em Continuar o estado do servidor zera antes da pergunta chegar:
  // segura o ultimo estado ate entrar mensagem nova, para o chat nao mudar de
  // altura nesse intervalo.
  const lastActionsRef = useRef<{
    actions: PracticeActions;
    tailId: string | undefined;
  } | null>(null);
  if (practiceActions) {
    lastActionsRef.current = { actions: practiceActions, tailId };
  }
  const snapshot = lastActionsRef.current;
  // Duvida em andamento tambem zera o estado: enquanto a janela for o fim do
  // chat, o voto continua sendo da linha de acoes.
  const isThreadAtEnd =
    snapshot !== null &&
    tailId !== undefined &&
    threadEndIds.get(snapshot.actions.messageId) === tailId;
  const isHeld =
    !practiceActions &&
    (isThreadAtEnd ||
      ((isContinuing || isTurnActive) && snapshot?.tailId === tailId));
  const openActions = practiceActions ?? (isHeld ? snapshot?.actions : null);
  // A janela de duvida faz parte do feedback: o voto fica depois dela.
  const ratingAnchorId =
    openActions &&
    (threadEndIds.get(openActions.messageId) ?? openActions.messageId);
  // Com o Continuar no fim do chat, o voto fica sempre ao lado dele, mesmo
  // com mensagens depois do feedback.
  const isRatingBesideContinue = openActions?.canContinue === true;
  const isOpenActionsHidden = isContinuing || isHeld;

  // Enquanto a linha de acoes esta aberta, o voto aparece nela, nao na mensagem.
  // Com janela de duvida, o voto ja dado sai no fim dela (threadRatings).
  const displayedMessages = useMemo(
    () =>
      visibleMessages.map((m) =>
        m.id === openActions?.messageId || threadEndIds.has(m.id)
          ? { ...m, questionRating: undefined }
          : m,
      ),
    [visibleMessages, threadEndIds, openActions?.messageId],
  );
  const threadRatings = useMemo(() => {
    const ratings = new Map<string, boolean>();
    for (const m of visibleMessages) {
      const endId = threadEndIds.get(m.id);
      if (endId && m.questionRating !== undefined) {
        ratings.set(endId, m.questionRating);
      }
    }
    return ratings;
  }, [visibleMessages, threadEndIds]);

  const isRowVisible = Boolean(
    practiceActions?.canContinue && !isContinuing && !isWaitingForResponse,
  );

  // No turno da duvida o estado do servidor zera ate o fim do turno: segura o
  // placeholder para ele nao piscar enquanto a explicacao e gerada.
  const doubtPlaceholderRef = useRef(false);
  if (!isTurnActive) doubtPlaceholderRef.current = isDoubtMode;
  const isDoubtPlaceholder =
    !isContinuing && (isTurnActive ? doubtPlaceholderRef.current : isDoubtMode);

  return (
    <ChatThread
      ref={composerRef}
      messages={displayedMessages}
      onSend={(text) => handleSend(text)}
      onAttachClick={() => openNewActivity({ mode: "doc" })}
      onSendAudio={handleSendAudio}
      onRetry={handleRetrySend}
      onAudioPlay={handleAudioPlay}
      onButtonClick={handleButtonClick}
      onWordOrderSubmit={handleWordOrderSubmit}
      isWaitingForResponse={isWaitingForResponse || isSendPending}
      isTyping={isTyping}
      composerDisabled={starting}
      composerDisabledReason={starting ? t("preparing") : undefined}
      composerPlaceholder={
        isDoubtPlaceholder ? tChat("placeholder_doubt") : undefined
      }
      onLoadOlder={loadOlderMessages}
      hasMoreOlder={hasMoreOlder}
      isLoadingOlder={isLoadingOlder}
      showPendingReviewBanner={showPendingReview}
      pendingReviewCount={pendingReviewCount}
      onPracticeClick={() => handleSend("/praticar")}
      actions={
        isRowVisible ? (
          <PracticeActionsRow
            onContinue={handleContinue}
            onOpenDoubt={handleOpenDoubt}
            isRatingVisible={isRatingBesideContinue}
            isContinueSecondary={Boolean(visibleMessages.at(-1)?.isSuggestionCard)}
          />
        ) : null
      }
      messageFooter={(m) => {
        if (!openActions || m.id !== ratingAnchorId) {
          const threadRating = threadRatings.get(m.id);
          return threadRating === undefined ? null : (
            <QuestionRatingBadge rating={threadRating} />
          );
        }
        if (isRatingBesideContinue) return null;
        if (openActions.rating !== null) {
          return (
            <div className={cn(isOpenActionsHidden && "invisible")}>
              <QuestionRatingBadge rating={openActions.rating} />
            </div>
          );
        }
        return isOpenActionsHidden ? (
          <div className="h-8" aria-hidden />
        ) : (
          <QuestionRatingControls />
        );
      }}
    />
  );
}

function buildUploadForm(
  mediaType: string,
  externalId: string,
  file: File,
): FormData {
  const formData = new FormData();
  formData.append("mediaType", mediaType);
  formData.append("externalId", externalId);
  formData.append("file", file);
  return formData;
}
