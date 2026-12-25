import type { DomainId } from "../lib/constants";
import type { QuestionFormat } from "../lib/prisma";
import type { ProgressImageMilestone } from "../core/activity-progress";

export type FormattedMessageButton = {
  id: string;
  label: string;
  type?: "reply" | "link";
  url?: string;
};

// text é obrigatório: usado sempre para persistência (Message.content) e por
// canais sem suporte a áudio/interativo/template. audioMediaId, imageMediaId,
// templateName e interactive são camadas opcionais de apresentação, decididas
// por cada canal. imageMediaId: envia a imagem com o text como caption, na mesma
// mensagem (diferente do audioMediaId, que vai como mensagem separada).
export type FormattedMessage = {
  text: string;
  audioMediaId?: string;
  imageMediaId?: string;
  // Imagem fixa do objetivo: asset estatico, sem Media. So a web mostra.
  activityReadyDomain?: DomainId;
  // Imagem fixa do marco de progresso: asset estatico, sem Media. So a web mostra.
  progressMilestone?: ProgressImageMilestone;
  // Formato da pergunta: so a web le, para o cabecalho do card.
  questionFormat?: QuestionFormat;
  // Pergunta sem o trecho deterministico que o cabecalho ja diz (enunciado
  // sorteado, prefixo "Complete:"). So a web le; o text segue completo.
  questionBody?: string;
  // Feedback seguido do audio dele: so a web le, para ja reservar o espaco.
  hasAudioNext?: boolean;
  templateName?: string | null;
  templateBodyParams?: string[];
  templateButtonUrlParam?: string;
  interactive?: {
    body: string;
    buttons: FormattedMessageButton[];
    // Botoes sao opcoes de resposta; cada canal decide como renderizar.
    // WhatsApp limita reply buttons a 3 e o titulo a 20 chars, entao la
    // o canal anexa a lista numerada ao text em vez de mandar botoes.
    isOptionList?: boolean;
    // Estado da selecao de uma lista de opcoes, escrito pela avaliacao da
    // resposta. Ausentes = pendente.
    disabled?: boolean;
    selectedId?: string;
    // Pecas de montar a frase: a ordem dos botoes e a ordem embaralhada
    // gravada na pergunta. orderedIds e a montagem enviada, escrita pela
    // avaliacao junto com disabled.
    isWordOrder?: boolean;
    orderedIds?: string[];
    // Primeiro botao em destaque e os demais como link discreto. So a web le;
    // o WhatsApp manda os botoes de resposta de sempre.
    isCallToAction?: boolean;
  };
};
