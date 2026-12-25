import {
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { AlertCircle, Check, Clock3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/src/lib/utils";
import { exportBubbleAsPng } from "@/src/lib/export-bubble";
import { CustomAudioPlayer } from "./custom-audio-player";
import { FileCard } from "./file-card";
import { ImageBubble } from "./image-bubble";
import { InteractiveButtonList } from "./interactive-buttons";
import { QuestionFormatHeader } from "./question-format-header";
import { QuestionRatingBadge } from "./question-rating-badge";
import { TextBubble } from "./text-bubble";
import type { FormattedMessageButton, Message } from "./types";
import { VoiceNoteCard } from "./voice-note-card";
import { WordOrderBoard } from "./word-order-board";

// Largura do card de audio, acompanha a coluna. Abaixo de md a bolha do sistema
// usa a mesma; o teto evita que o card encolha ao cruzar o md.
const AUDIO_BUBBLE_WIDTH = "w-[clamp(284px,85%,344px)] max-w-full";

export function MessageBubble({
  message,
  isNew,
  onRetry,
  onAudioPlay,
  onButtonClick,
  onWordOrderSubmit,
  zoomDisabled,
  wide,
  footer,
  isThreadContinuation,
}: {
  message: Message;
  isNew?: boolean;
  onRetry?: (externalId: string) => void;
  onAudioPlay?: (externalId: string) => void;
  onButtonClick?: (button: FormattedMessageButton, messageId: string) => void;
  onWordOrderSubmit?: (orderedIds: string[], messageId: string) => void;
  zoomDisabled?: boolean;
  wide?: boolean;
  footer?: ReactNode;
  // Mensagem de thread logo apos outra da mesma thread: a linha cobre o gap.
  isThreadContinuation?: boolean;
}) {
  const isUser = message.from === "user";
  const [shouldAnimate] = useState(isNew);
  const t = useTranslations("app.chat");
  const tErrors = useTranslations("app.errors");
  const maxWidth = wide
    ? "max-w-[97%] md:max-w-[95%]"
    : "max-w-[85%] md:max-w-[70%]";
  const imageWidth = wide ? "w-[97%] md:w-[420px]" : "w-[85%] md:w-[420px]";
  const isAudio = message.type === "audio";
  const isUserAudio = isUser && isAudio;
  const hasAudioWidth = !isUser && !isAudio && !wide;
  const bubbleRef = useRef<HTMLDivElement>(null);
  const wrapperClass = cn(
    "relative z-10",
    shouldAnimate && "animate-message-in",
    message.parentId && "ml-3 border-l-2 border-border pl-3",
    isThreadContinuation && "-mt-3 pt-3",
  );

  if (message.isThreadNotice) {
    return (
      <div data-message-bubble className={wrapperClass}>
        <p
          data-message-id={message.id}
          className="px-1 text-caption text-muted-foreground"
        >
          {message.text}
        </p>
      </div>
    );
  }

  const formatHeader = message.questionFormat ? (
    <QuestionFormatHeader format={message.questionFormat} />
  ) : null;

  const audioInstruction = message.questionBody ?? message.caption ?? "";
  // Lista de opcoes ou chamada para acao encerram a mensagem: horario depois.
  const isTimeAfterOptions = Boolean(
    message.interactive?.isOptionList || message.interactive?.isCallToAction,
  );
  // Montar a frase: o horario fica no rodape do card, ao lado do Responder.
  const isWordOrder = Boolean(message.interactive?.isWordOrder);
  // Ouvir e montar sobra distratora: Responder com qualquer peca no campo.
  const wordOrderMinPieces =
    message.questionFormat === "audio_word_order"
      ? 1
      : (message.interactive?.buttons.length ?? 1);

  async function exportBubble(event: SyntheticEvent): Promise<void> {
    event.preventDefault();
    if (!bubbleRef.current) return;
    await exportBubbleAsPng(bubbleRef.current, message.id);
  }

  const timeRow = (
    <div
      className={cn(
        "flex items-center justify-end gap-1",
        isTimeAfterOptions ? "mt-1" : "mt-0.5",
      )}
    >
      <p
        className={cn(
          "select-none text-chat-meta text-right",
          isUser ? "opacity-55" : "text-muted-foreground",
        )}
        onDoubleClick={exportBubble}
        onContextMenu={exportBubble}
      >
        {message.time}
      </p>
      {isUser && message.status === "sending" && (
        <Clock3 className="h-3 w-3 opacity-55" aria-label={t("sending_aria")} />
      )}
      {isUser && message.status === "failed" && (
        <button
          type="button"
          onClick={() => onRetry?.(message.externalId ?? message.id)}
          aria-label={tErrors("resend_aria")}
          className="touch-target flex items-center text-red-200 transition-opacity hover:opacity-80"
        >
          <AlertCircle className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div
      data-message-bubble
      className={cn(
        wrapperClass,
        isUser ? "flex flex-col items-end" : "flex flex-col items-start",
      )}
    >
      <div
        ref={bubbleRef}
        data-message-id={message.id}
        className={cn(
          isUser
            ? "bg-primary text-primary-foreground rounded-[10px_10px_2px_10px]"
            : "bg-white text-foreground dark:bg-[#252529] rounded-[10px_10px_10px_2px]",
          "px-3 pt-2 pb-1.5 text-chat",
          isAudio && (wide ? cn("w-full", maxWidth) : AUDIO_BUBBLE_WIDTH),
          !isAudio && cn("min-w-[80px]", maxWidth),
          message.type === "image" &&
            cn(imageWidth, maxWidth, "overflow-hidden"),
          hasAudioWidth && AUDIO_BUBBLE_WIDTH,
          hasAudioWidth && message.type !== "image" && "md:w-auto",
          isWordOrder && !isAudio && cn("w-full md:w-full", maxWidth),
        )}
      >
        {message.type === "file" ? (
          <FileCard
            fileName={message.fileName!}
            fileSize={message.fileSize!}
            mediaType={message.mediaType}
          />
        ) : message.type === "image" ? (
          <ImageBubble
            imageUrl={message.imageUrl!}
            alt={message.imageAlt}
            width={message.imageWidth}
            height={message.imageHeight}
            caption={
              message.interactive?.body ?? message.questionBody ?? message.caption
            }
            zoomDisabled={zoomDisabled}
            header={formatHeader}
            isQuestion={message.isQuestion}
          />
        ) : message.type === "audio" && message.audioKind === "question" ? (
          <div className="flex flex-col">
            {formatHeader}
            {/* Com questionBody vazio a instrucao mora no cabecalho: so o player.
                Divider e espacamentos espelham o bloco "Ver traducao" do player;
                w-0 min-w-full: a instrucao quebra na largura do player */}
            {audioInstruction && (
              <>
                <div className="w-0 min-w-full px-1 pb-2.5 pt-0.5">
                  <TextBubble text={audioInstruction} />
                </div>
                <div className="mb-1 h-px bg-foreground/10" />
              </>
            )}
            <CustomAudioPlayer
              audioUrl={message.audioUrl!}
              audioContentType={message.audioContentType}
              externalId={message.externalId}
              onPlay={onAudioPlay}
              translation={undefined}
              time={message.time}
              onExport={exportBubble}
            />
          </div>
        ) : message.type === "audio" ? (
          <CustomAudioPlayer
            audioUrl={message.audioUrl!}
            audioContentType={message.audioContentType}
            externalId={message.externalId}
            onPlay={onAudioPlay}
            textFallback={message.textFallback}
            translation={isUser ? message.transcription : message.translation}
            revealLabel={isUser ? t("transcription_label") : undefined}
            time={message.time}
            isUserBubble={isUser}
            onExport={exportBubble}
          />
        ) : message.type === "voice" ? (
          <VoiceNoteCard duration={message.duration ?? ""} />
        ) : (
          <>
            {formatHeader}
            <TextBubble
              text={
                message.interactive?.body ??
                message.questionBody ??
                message.text ??
                ""
              }
              isQuestion={message.isQuestion}
            />
          </>
        )}
        {message.type !== "audio" &&
          !isTimeAfterOptions &&
          !isWordOrder &&
          timeRow}
        {message.interactive && isWordOrder && (
          <WordOrderBoard
            interactive={message.interactive}
            time={isAudio ? null : timeRow}
            minPieces={wordOrderMinPieces}
            onSubmit={(orderedIds) =>
              onWordOrderSubmit?.(orderedIds, message.id)
            }
          />
        )}
        {message.interactive && !isWordOrder && (
          <InteractiveButtonList
            interactive={message.interactive}
            onButtonClick={(button) => onButtonClick?.(button, message.id)}
          />
        )}
        {isTimeAfterOptions && !isAudio && timeRow}
      </div>
      {isUserAudio && message.status === "sending" && (
        <div className="mt-1 flex items-center gap-1 px-1 text-xs text-muted-foreground">
          <Clock3 className="h-3 w-3" aria-hidden />
          <span>{t("voice.sending")}</span>
        </div>
      )}
      {isUserAudio && message.status === "failed" && (
        <div className="mt-1 flex items-center gap-1.5 px-1 text-sm text-destructive">
          <span>{tErrors("voice_failed")}</span>
          <button
            type="button"
            onClick={() => onRetry?.(message.externalId ?? message.id)}
            className="font-medium underline underline-offset-2 transition-opacity hover:opacity-80"
          >
            {tErrors("voice_retry")}
          </button>
        </div>
      )}
      {!isUserAudio && isUser && message.status === "failed" && (
        <div className="mt-1 flex items-center gap-1.5 px-1 text-sm text-muted-foreground">
          <span>{tErrors("message_failed")}</span>
          <button
            type="button"
            onClick={() => onRetry?.(message.externalId ?? message.id)}
            className="font-medium text-primary underline underline-offset-2 transition-opacity hover:opacity-80"
          >
            {tErrors("resend")}
          </button>
        </div>
      )}
      {message.questionRating !== undefined && (
        <QuestionRatingBadge rating={message.questionRating} />
      )}
      {footer}
    </div>
  );
}
