import {
  ArrowDownUp,
  Eye,
  Headphones,
  Image as ImageIcon,
  Languages,
  ListChecks,
  MessagesSquare,
  PenLine,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/src/lib/utils";
import type { QuestionFormat } from "@/src/lib/prisma";

// Rotulo e linha de apoio ficam em app.chat.question_format.<formato>.
// hasHint: so onde a linha diz algo que a pergunta nao diz; nos formatos de
// audio ela e obrigatoria, porque a web nao desenha o enunciado.
const QUESTION_FORMAT_HEADERS: Record<
  QuestionFormat,
  { icon: LucideIcon; hasHint: boolean }
> = {
  choice: { icon: ListChecks, hasHint: false },
  gap_fill: { icon: PenLine, hasHint: false },
  recall: { icon: Languages, hasHint: false },
  recall_inverted: { icon: Languages, hasHint: false },
  scenario: { icon: MessagesSquare, hasHint: false },
  image_recognition: { icon: ImageIcon, hasHint: true },
  image_transcription: { icon: Eye, hasHint: true },
  audio_transcription: { icon: Headphones, hasHint: true },
  audio_translation: { icon: Volume2, hasHint: true },
  word_order: { icon: ArrowDownUp, hasHint: true },
  audio_word_order: { icon: Headphones, hasHint: true },
  audio_choice: { icon: Headphones, hasHint: true },
  open_text: { icon: PenLine, hasHint: false },
  open_question: { icon: PenLine, hasHint: false },
};

export function isQuestionFormat(value: unknown): value is QuestionFormat {
  return typeof value === "string" && value in QUESTION_FORMAT_HEADERS;
}

export function QuestionFormatHeader({ format }: { format: QuestionFormat }) {
  const t = useTranslations("app.chat.question_format");
  const { icon: Icon, hasHint } = QUESTION_FORMAT_HEADERS[format];

  return (
    <div className="flex items-center gap-2.5 pb-2.5 pt-1">
      <span
        aria-hidden
        className="flex h-chat-avatar w-chat-avatar shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary"
      >
        <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span
          className={cn(
            "text-chat-label font-medium",
            hasHint ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {t(`${format}.label`)}
        </span>
        {hasHint && (
          <span className="text-chat-hint text-muted-foreground">
            {t(`${format}.hint`)}
          </span>
        )}
      </div>
    </div>
  );
}
