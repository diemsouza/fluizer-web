import { WhatsAppText } from "@/src/components/shared/whatsapp-text";
import { cn } from "@/src/lib/utils";

export function TextBubble({
  text,
  isQuestion = false,
}: {
  text: string;
  isQuestion?: boolean;
}) {
  return (
    <p
      className={cn(
        "whitespace-pre-line leading-[1.5] break-words",
        isQuestion && "text-chat-question",
      )}
    >
      <WhatsAppText text={text} />
    </p>
  );
}
