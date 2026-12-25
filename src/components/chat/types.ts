import type {
  FormattedMessage,
  FormattedMessageButton,
} from "@/src/types/out-message";
import type { ClientCommand } from "@/src/types/client-command";
import type { QuestionFormat } from "@/src/lib/prisma";

export type { FormattedMessageButton };

export type MessageStatus = "sending" | "sent" | "failed";

export interface Message {
  id: string;
  from: "user" | "bot";
  text?: string;
  time: string;
  date?: string;
  status?: MessageStatus;
  type?: "file" | "audio" | "voice" | "image";
  fileName?: string;
  fileSize?: string;
  mediaType?: "image" | "pdf" | "text";
  audioUrl?: string;
  audioContentType?: string;
  // question: audio do enunciado (caption em cima, sem traducao).
  audioKind?: "question" | "feedback";
  imageUrl?: string;
  imageAlt?: string;
  // Dimensoes da imagem: a bolha ja nasce com a altura final.
  imageWidth?: number;
  imageHeight?: number;
  caption?: string;
  textFallback?: string;
  translation?: string;
  // Audio enviado pelo usuario: texto transcrito, ausente ate o servidor
  // salvar a mensagem e em audio sem fala.
  transcription?: string;
  externalId?: string;
  duration?: string;
  interactive?: FormattedMessage["interactive"] | null;
  // Id do botao de opcao clicado, guardado para o reenvio da mensagem.
  buttonId?: string;
  // "Voce respondeu sua primeira pergunta dessa atividade": pausa usada para
  // pedir o numero em conta sem telefone.
  isFirstFeedbackGuide?: boolean;
  // Card de sugestao de nova atividade: enquanto for o ultimo, o Continuar de
  // baixo fica secundario.
  isSuggestionCard?: boolean;
  // Mensagem de comando (null = action desconhecida): nunca vira balao.
  command?: ClientCommand | null;
  // Voto gravado nesta mensagem: true like, false dislike.
  questionRating?: boolean;
  // Pergunta, feedback ou dica (isStudyMessage): decide o auto scroll.
  isStudy?: boolean;
  // Feedback seguido do audio dele: a rolagem reserva o espaco do player.
  hasAudioNext?: boolean;
  // Pergunta de estudo: sempre inicia um bloco no auto scroll.
  isQuestion?: boolean;
  // Formato da pergunta (Message.metadata.questionFormat): cabecalho do card.
  // Ausente em pergunta anterior a essa gravacao.
  questionFormat?: QuestionFormat;
  // Message.metadata.questionBody: pergunta sem o trecho que o cabecalho ja
  // diz. Ausente, o card desenha o text completo.
  questionBody?: string;
  // Message.parentId: mensagem de thread de duvida, desenhada com recuo.
  parentId?: string;
  // Fim da thread de duvida: linha de aviso, sem balao.
  isThreadNotice?: boolean;
}
