import { ActivityStatus, Level, PlanCode, QuestionFormat } from "../lib/prisma";
import {
  ACTIVITY_SUGGESTION_EMOJI,
  ANSWER_EMOJI,
  AUDIO_QUESTION_FORMATS,
  CREATE_ACTIVITY_BUTTON_ID,
  INTENSIVE_UNTIL_MIN,
  LEVEL_OPTIONS,
  RETRY_NEW_ACTIVITY_BUTTON_ID,
  SUBSCRIPTION_INTERVAL,
  SubscriptionInterval,
  TRIAL_DAYS,
} from "../lib/constants";
import { formatDateInTimeZone } from "../lib/datetime-utils";
import {
  capitalizeFirst,
  formatScore,
  sanitizeText,
  sanitizeWhatsappContent,
} from "../lib/utils";
import { AnswerEvaluationResult } from "../lib/llm-schemas";
import { COMMANDS, formatCommand, isAutoCompletable } from "../lib/commands";
import { shuffle } from "lodash";
import type {
  FormattedMessage,
  FormattedMessageButton,
} from "../types/out-message";
import type { GeneratedDocMetadata } from "../types/domain";
import type { EngagementReminder } from "./engagement-reminder";
import { buildActivityReadyText } from "./activity-ready";
import type { ProgressImageMilestone } from "./activity-progress";
import type { AnswerLanguage } from "./answer-language";
import { isDomainId } from "./activity-request";
import { isTermInAnswer } from "./eval-tip";
import { ACTIVITY_ELIGIBLE_SCORE } from "../lib/activity-score";
import { createTranslator } from "next-intl";
import { buildSuggestionButtonId } from "./suggestion-button";
import type { SuggestionReasonKey } from "./suggestion-reason";
import ptMessages from "../locales/pt.json";

// Envio roda fora do contexto de request (after, fila), sem next-intl.
const ACTIVITY_READY_COPY = ptMessages.app.activity_ready;
const tProgressMilestone = createTranslator({
  locale: "pt",
  messages: ptMessages,
  namespace: "app.progress_milestone",
});
const ACTIVITY_UNTITLED = ptMessages.app.common.activity_untitled;

export function formatOnboardingMsg1(): FormattedMessage {
  return {
    text: "Olá 👋 Boas-vindas ao *Fluizer*.\n\nPratique inglês com IA, no seu ritmo, sobre o que você quiser.",
  };
}

export function formatOnboardingMsg2(): FormattedMessage {
  return {
    text: "Escolha um tema ou envie seu material de aula (imagem, PDF ou texto).\n\nSua prática fica pronta pra você responder no seu ritmo.",
  };
}

export function formatOnboardingMsg3(): FormattedMessage {
  return {
    text: `Você tem ${TRIAL_DAYS} ${TRIAL_DAYS > 1 ? "dias" : "dia"} pra praticar sem custo. Use ${formatCommand("help")} pra ver os comandos disponíveis.`,
  };
}

// Convite iniciado pelo sistema (onboarding, conversa sem atividade). O
// rotulo "Criar atividade" e alias do comando nova atividade: o clique envia
// o comando pelo chat e a resposta (mensagem de comando) abre a modal.
export function formatCreateActivityPrompt(
  isFirstActivity: boolean,
): FormattedMessage {
  const text = isFirstActivity
    ? "Crie sua primeira atividade para começar a praticar sobre o que você quiser."
    : "Crie uma atividade para praticar sobre o que você quiser.";
  return {
    text,
    interactive: {
      body: text,
      buttons: [
        {
          id: CREATE_ACTIVITY_BUTTON_ID,
          label: "Criar atividade",
          type: "reply",
        },
      ],
    },
  };
}

// Sem botao de repetir: o retry reaproveita o ultimo pedido de texto, que nao
// existe numa lista.
export function formatListCreationFailed(): FormattedMessage {
  return {
    text: "Não foi possível criar a atividade com a lista. Abra Nova atividade e envie a lista de novo.",
  };
}

export function formatActivityCreationFailed(): FormattedMessage {
  const text = "Não foi possível criar a atividade.";
  return {
    text,
    interactive: {
      body: text,
      buttons: [
        {
          id: RETRY_NEW_ACTIVITY_BUTTON_ID,
          label: "Tentar de novo",
          type: "reply",
        },
      ],
    },
  };
}

export function formatActivityCreationInProgress(): FormattedMessage {
  return { text: "A atividade já está sendo criada." };
}

export function formatActivityCreating(): FormattedMessage {
  return { text: "Criando nova atividade..." };
}

export function formatDailyActivityLimitReached(): FormattedMessage {
  return { text: "⚠️ Você atingiu o limite de atividades de hoje." };
}

export function formatMaterialGuidance(): string {
  return `Use ${formatCommand("new_activity")} para praticar um tema à sua escolha.\n\nOu envie um material em inglês: foto de página de livro, captura de tela de conversa, letra de música, post nas redes sociais, material de aula ou PDF.`;
}

export function formatNoActivity(): FormattedMessage {
  const text = [
    "Você ainda não tem atividade ativa.",
    "",
    formatMaterialGuidance(),
    "",
    `_Use ${formatCommand("help")} para ver os comandos disponíveis._`,
  ].join("\n");
  return {
    text,
    interactive: {
      body: text,
      buttons: [
        {
          id: CREATE_ACTIVITY_BUTTON_ID,
          label: "Criar atividade",
          type: "reply",
        },
      ],
    },
  };
}

export function formatPlanExpired(
  planCode: PlanCode,
  paymentUrl: string,
): FormattedMessage {
  const title =
    planCode === "trial"
      ? "⏳ *Seu teste grátis terminou.*"
      : "🔒 *Seu acesso terminou.*";

  const lead =
    planCode === "trial"
      ? "Escolha um plano para continuar praticando."
      : "Atualize seu pagamento ou escolha um plano para continuar praticando.";
  const text = `${lead} Acesse o link abaixo ou use ${formatCommand("support")} para qualquer dúvida ou dificuldade.`;
  const body = `${lead} Use ${formatCommand("support")} para qualquer dúvida ou dificuldade.`;

  return {
    text: [title, "", text, "", paymentUrl].join("\n"),
    interactive: {
      body: [title, "", body].join("\n"),
      buttons: [
        {
          id: "checkout",
          label: "Ver planos",
          type: "link",
          url: paymentUrl,
        },
      ],
    },
  };
}

export function formatWhatsAppRedirect(link: string): FormattedMessage {
  const text =
    "Pratique inglês todo dia, no seu ritmo. Acesse pelo link abaixo.";

  return { text: [text, "", link].join("\n") };
}

const SUBSCRIPTION_INTERVAL_LABEL: Record<SubscriptionInterval, string> = {
  [SUBSCRIPTION_INTERVAL.MONTHLY]: "mensal",
  [SUBSCRIPTION_INTERVAL.YEARLY]: "anual",
};

export function formatSubscriptionConfirmed(
  interval: SubscriptionInterval,
  renewsAt: Date,
  timezone: string,
): FormattedMessage {
  return {
    text: [
      "✅ *Assinatura confirmada.*",
      "",
      `Seu plano ${SUBSCRIPTION_INTERVAL_LABEL[interval]} está ativo e renova automaticamente em ${formatDateInTimeZone(renewsAt, timezone)}.`,
      "",
      `Sempre que precisar, use ${formatCommand("help")} para listar os comandos disponíveis e ${formatCommand("support")} para tirar dúvidas.`,
      "",
      "Boa prática.",
    ].join("\n"),
  };
}

const LEVEL_LABEL: Record<Level, string> = {
  [Level.basic]: "básico",
  [Level.intermediate]: "intermediário",
  [Level.advanced]: "avançado",
};

export function formatCommandList(level: Level | null): FormattedMessage {
  const setLevelDescription = level
    ? `Atualiza o nível do seu inglês (atual: ${LEVEL_LABEL[level]})`
    : "Define o nível do seu inglês";
  const commandLines = COMMANDS.filter(isAutoCompletable).map((command) => {
    const description =
      command.id === "set_level" ? setLevelDescription : command.description;
    return `${formatCommand(command.id)} - ${description?.toLowerCase()}`;
  });
  return {
    text: [
      "*Comandos disponíveis:*",
      "",
      ...commandLines,
      "",
      "_Envie imagem, PDF ou texto com conteúdo em inglês suficiente para virar prática._",
    ].join("\n"),
  };
}

export function formatUnknownCommand(
  command: string,
  level: Level | null,
): FormattedMessage {
  const commandList = formatCommandList(level);
  return {
    text: `\`${command}\` não é um comando.\n\n${commandList.text}`,
  };
}

type ActivityListItem = {
  status: ActivityStatus;
  title: string;
  userLevel: Level;
  updatedAt: Date;
};

export function selectArchivedActivities<T extends { status: ActivityStatus }>(
  activities: T[],
): T[] {
  return activities.filter((a) => a.status === "archived").slice(0, 3);
}

export function formatActivitiesList(
  activities: ActivityListItem[],
): FormattedMessage {
  const current = activities.filter((a) =>
    ["active", "paused"].includes(a.status),
  );
  const archived = selectArchivedActivities(activities);

  if (current.length === 0 && archived.length === 0) return formatNoActivity();

  const lines: string[] = [];

  if (current.length > 0) {
    lines.push("*Atividade atual:*\n");
    current.forEach((a) => {
      const label = a.status === "paused" ? "pausada" : "ativa";
      const displayTitle = a.title || ACTIVITY_UNTITLED;
      lines.push(`*${displayTitle}* - ${LEVEL_LABEL[a.userLevel]} - ${label}`);
    });
  }

  if (archived.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("*Arquivadas:*\n");
    archived.forEach((a, index) => {
      const displayTitle = a.title || ACTIVITY_UNTITLED;
      // lines.push(
      //   `${index + 1}. _${format(a.updatedAt, "dd/MM")}_ - *${displayTitle}*`,
      // );
      lines.push(`${index + 1}. *${displayTitle}*`);
    });
  }

  const currentStatus = current.length > 0 ? current[0].status : null;
  let textFooter = "";
  if (currentStatus === "active")
    textFooter = `_Use ${formatCommand("pause")} para interromper._ `;
  else if (currentStatus === "paused")
    textFooter = `_Use ${formatCommand("resume")} para continuar._ `;
  textFooter += `_Para criar uma atividade, use ${formatCommand("new_activity")} ou envie imagem, PDF ou texto com conteúdo em inglês suficiente para virar prática._`;
  if (textFooter) lines.push("", textFooter);

  return { text: lines.join("\n") };
}

export function formatDocReceiving(): FormattedMessage {
  return { text: "✅ Recebido e processando..." };
}

export function formatDocProcessed(
  hasWarning: boolean,
  remaining: number,
  level: Level,
  metadata?: GeneratedDocMetadata | null,
  listItemCount?: number,
): FormattedMessage {
  const domainKey = metadata?.domainKey ?? null;
  const activityReadyDomain = isDomainId(domainKey) ? domainKey : undefined;
  const lines = [
    activityReadyDomain && metadata?.topic && metadata.focus?.length
      ? buildActivityReadyText({
          headline: ACTIVITY_READY_COPY.headline,
          phrase: ACTIVITY_READY_COPY.phrases[activityReadyDomain],
          domain: sanitizeWhatsappContent(metadata.domain),
          topic: sanitizeWhatsappContent(metadata.topic),
          focus: sanitizeWhatsappContent(metadata.focus.join(", ")),
        })
      : buildPlainReadyText(level, listItemCount),
  ];
  if (hasWarning)
    lines.push("\nAlguns termos pareceram inconsistentes e foram ignorados.");
  if (remaining === 1)
    lines.push("\n_Você ainda pode criar mais 1 atividade hoje._");
  if (remaining === 0) lines.push("\n_Essa é sua última atividade do dia._");
  return { text: lines.join(""), activityReadyDomain };
}

function buildPlainReadyText(level: Level, listItemCount?: number): string {
  const intro = listItemCount
    ? `\n\nIniciando com lista de ${listItemCount} ${listItemCount === 1 ? "item" : "itens"}`
    : "";
  return `*${ACTIVITY_READY_COPY.headline}*${intro}\n\n*Nível:* ${findLevelLabel(level)}`;
}

function findLevelLabel(level: Level): string {
  return LEVEL_OPTIONS.find((option) => option.level === level)?.label ?? level;
}

// AUTO_QUESTION_ENABLED true: voltar a citar Praticar, com o botao na mensagem.
export function formatGuideAfterFirstFeedback(): FormattedMessage {
  return {
    text: `Você respondeu sua primeira pergunta dessa atividade. Toque em Continuar ou use ${formatCommand("continue")} para receber a próxima.`,
  };
}

export function formatDocProcessingTimedOut(): FormattedMessage {
  return {
    text: "Não foi possível processar o conteúdo. Tente enviar de novo.",
  };
}

export function formatDocProcessingFailed(): FormattedMessage {
  return { text: "Algo deu errado no processamento. Tente outro material." };
}

export function formatDocNoQuestions(): FormattedMessage {
  return {
    text: "Não foi possível gerar perguntas a partir desse material. Tente outro material.",
  };
}

export function formatIntensiveModeStopped(
  pendingQuestion: boolean,
): FormattedMessage {
  let message = "Prática pausada.";
  if (pendingQuestion) {
    message += "\n\n⚠️ A última pergunta continua em aberto para responder.";
  }
  return { text: message };
}

export function formatDailyPracticeLimitReached(): FormattedMessage {
  return {
    text: "Você usou toda a sua prática disponível de hoje, mas amanhã tem mais.",
  };
}

export function formatReviewUpToDate(): FormattedMessage {
  return { text: "✅ Revisão em dia. Continue praticando." };
}

export function formatProgressMilestone(params: {
  milestone: ProgressImageMilestone;
  answered: number;
  total: number;
}): FormattedMessage {
  const { milestone, answered, total } = params;
  return {
    text: tProgressMilestone(milestone, { x: answered, total }),
    progressMilestone: milestone,
  };
}

export function formatFirstRoundEnd(): FormattedMessage {
  return { text: tProgressMilestone("first_round_end") };
}

export function formatPauseSuccess(title: string): FormattedMessage {
  return {
    text: `Atividade *${title || ACTIVITY_UNTITLED}* pausada. Use ${formatCommand("resume")} para continuar de onde parou.`,
  };
}

export function formatActivityIsPaused(title: string): FormattedMessage {
  return {
    text: `A atividade *${title || ACTIVITY_UNTITLED}* está pausada. Use ${formatCommand("resume")} para continuar de onde parou.`,
  };
}

export function formatNoPausableDocs(): FormattedMessage {
  return { text: "Nenhuma atividade ativa no momento." };
}

export function formatResumeSuccess(title: string): FormattedMessage {
  return { text: `Retomando *${title || ACTIVITY_UNTITLED}* de onde parou...` };
}

// AUTO_QUESTION_ENABLED true: voltar a citar Praticar, com o botao na mensagem.
export function formatResumeInvitation(): FormattedMessage {
  return {
    text: `Atividade retomada. Toque em Continuar ou use ${formatCommand("continue")} para começar.`,
  };
}

export function formatNoPausedDocs(): FormattedMessage {
  return { text: "Nenhuma atividade pausada no momento." };
}

export function getRoundCompletedReadingLine(right: number, responses: number) {
  const rate = responses > 0 ? right / responses : 0;

  let reading: string;

  if (responses < 5) {
    reading =
      "Poucas respostas até aqui, o resultado fica mais preciso com mais prática.";
  } else if (rate === 1) {
    reading = "Todas as respostas saíram certas.";
  } else if (rate >= 0.8) {
    reading = "Poucas respostas saíram erradas.";
  } else if (rate >= 0.5) {
    reading = "Resultado dividido entre certo e errado.";
  } else {
    reading = "A maioria das respostas ainda saiu errada.";
  }

  return { rate, reading };
}

export function formatRoundCompletedFallback(): FormattedMessage {
  return {
    text: "Você concluiu as perguntas dessa atividade. Envie um novo material ou continue revisando no ritmo normal para fixar mais.",
  };
}

export function formatRoundCompletedSummary(data: {
  questionCount: number;
  right: number;
  responses: number;
  score: number;
}): FormattedMessage {
  const { questionCount, right, responses, score } = data;
  const { rate, reading } = getRoundCompletedReadingLine(right, responses);
  const percentual = Math.round(rate * 100);
  const scoreHint =
    score < ACTIVITY_ELIGIBLE_SCORE
      ? " Revisar em outro dia sobe o score, e responder por áudio também ajuda."
      : "";

  return {
    text: [
      `📊 Você concluiu as ${questionCount} perguntas dessa atividade, ${percentual}% de acerto. ${reading} Score: ${formatScore(score)}`,
      "",
      `Continue praticando no seu ritmo.${scoreHint}`,
    ].join("\n"),
  };
}

export function getActivitySummaryReadingLine(
  right: number,
  responses: number,
) {
  const rate = responses > 0 ? right / responses : 0;

  let reading: string;
  let tip: string;

  if (responses < 5) {
    reading = "Ainda no início dessa atividade.";
    tip = "Não deu tempo de fixar esse conteúdo antes da troca de atividade.";
  } else if (rate >= 0.8) {
    reading =
      rate === 1
        ? "Todas as respostas saíram certas."
        : "Poucas respostas saíram erradas.";
    tip =
      "Você fixou a maior parte desse conteúdo antes de trocar de atividade.";
  } else if (rate >= 0.5) {
    reading = "Resultado dividido entre certo e errado.";
    tip = "Parte relevante desse conteúdo ficou sem fixar antes da troca.";
  } else {
    reading = "A maioria das respostas ainda saiu errada.";
    tip = "A maior parte desse conteúdo ficou sem fixar antes da troca.";
  }

  return { rate, reading, tip };
}

function getCoverageClause(responses: number, questionCount: number): string {
  if (responses <= 0 || responses >= questionCount) return "";

  const missing = questionCount - responses;
  const coverage = responses / questionCount;

  const missingClause =
    missing === 1
      ? "Ficou 1 pergunta sem resposta"
      : `Ficaram ${missing} perguntas sem resposta`;

  if (coverage < 0.5) return `${missingClause}, mais da metade do total.`;

  return `${missingClause}.`;
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatAnswerBreakdown(
  right: number,
  partial: number,
  wrong: number,
): string {
  const parts = [pluralize(right, "certa", "certas")];
  if (partial > 0) parts.push(pluralize(partial, "parcial", "parciais"));
  if (wrong > 0) parts.push(pluralize(wrong, "errada", "erradas"));
  const last = parts.pop();
  return parts.length ? `${parts.join(", ")} e ${last}` : (last ?? "");
}

export type ActivitySuggestionCard =
  | { variant: "plain" }
  // reasonKey null: sem linha que o modelo nao possa desmentir.
  | { variant: "advance"; activityId: string; isMastered: boolean; reasonKey: SuggestionReasonKey | null }
  | { variant: "reinforce"; activityId: string };

const SUGGESTION_REASON_COPY = ptMessages.app.suggestion_reason;
const SUGGESTION_CARD_COPY = ptMessages.app.suggestion_card;
const SUGGESTION_TITLE = `${ACTIVITY_SUGGESTION_EMOJI} *Sugestão de nova atividade*`;

function buildSuggestionLead(card: ActivitySuggestionCard): string {
  if (card.variant === "reinforce") return SUGGESTION_CARD_COPY.reinforce_lead;
  if (card.variant === "plain" || card.isMastered) {
    const mastered = SUGGESTION_CARD_COPY.mastered_lead;
    if (card.variant === "plain" || !card.reasonKey) return mastered;
    return `${mastered}\n\n${SUGGESTION_REASON_COPY[card.reasonKey]}`;
  }
  return card.reasonKey
    ? SUGGESTION_REASON_COPY[card.reasonKey]
    : SUGGESTION_CARD_COPY.advance_lead;
}

function buildSuggestionButtons(
  card: ActivitySuggestionCard,
  isIntensiveMode: boolean,
): FormattedMessageButton[] {
  const buttons: FormattedMessageButton[] = [];
  if (card.variant !== "plain") {
    buttons.push({
      id: buildSuggestionButtonId(card.variant, card.activityId),
      label: SUGGESTION_CARD_COPY.buttons[card.variant],
      type: "reply",
    });
  }
  buttons.push({ id: "new_activity_suggestion", label: "Nova atividade" });
  if (!isIntensiveMode)
    buttons.push({ id: "practice_now", label: "Continuar", type: "reply" });
  return buttons;
}

// Saida ao lado sempre: o botao da sugestao nunca e o unico caminho.
function buildSuggestionClosing(
  card: ActivitySuggestionCard,
  isIntensiveMode: boolean,
  newActivity: string,
): string {
  const closing = isIntensiveMode
    ? "ou apenas aguarde a próxima pergunta."
    : "ou continue praticando.";
  if (card.variant === "plain") {
    return `Use ${newActivity}, envie um material novo, ${closing}`;
  }
  const label = SUGGESTION_CARD_COPY.buttons[card.variant];
  return `Toque em *${label}*, em ${newActivity} para escolher outra, ${closing}`;
}

export function formatActivitySuggestion({
  isIntensiveMode,
  card = { variant: "plain" },
}: {
  isIntensiveMode: boolean;
  card?: ActivitySuggestionCard;
}): FormattedMessage {
  const lead = buildSuggestionLead(card);
  const textClosing = buildSuggestionClosing(card, isIntensiveMode, formatCommand("new_activity"));
  const bodyClosing = buildSuggestionClosing(card, isIntensiveMode, "*Nova atividade*");
  const join = (closing: string): string =>
    card.variant === "plain" ? `${lead} ${closing}` : `${lead}\n\n${closing}`;
  return {
    text: [SUGGESTION_TITLE, "", join(textClosing)].join("\n"),
    interactive: {
      body: [SUGGESTION_TITLE, "", join(bodyClosing)].join("\n"),
      buttons: buildSuggestionButtons(card, isIntensiveMode),
    },
  };
}

export function formatPreviousActivitySummary(
  data: PreviousActivitySummaryData,
): FormattedMessage {
  const {
    activityTitle,
    questionCount,
    right,
    partial,
    wrong,
    responses,
    reviews,
    period,
    score,
  } = data;

  const { rate, reading, tip } = getActivitySummaryReadingLine(
    right,
    responses,
  );
  const percentual = Math.round(rate * 100);
  const isFullCoverage = responses > 0 && responses === questionCount;

  const reviewsClause =
    reviews > 0
      ? `, sendo ${reviews} ${reviews === 1 ? "delas revisada" : "delas revisadas"} mais de uma vez antes de fixar`
      : "";

  let rightClause = isFullCoverage
    ? `você respondeu todas as ${questionCount} perguntas, ${percentual}% de acerto`
    : `você respondeu ${responses} de ${questionCount} perguntas, ${percentual}% de acerto entre as respondidas`;

  rightClause +=
    percentual > 0 && percentual < 100
      ? ` (${formatAnswerBreakdown(right, partial, wrong)})`
      : "";
  rightClause += `${reviewsClause}.`;

  const coverageClause = getCoverageClause(responses, questionCount);

  const stats = `Em ${period}, ${rightClause}${coverageClause ? ` ${coverageClause}` : ""}`;

  return {
    text: [
      `📊 Resumo da atividade: *${activityTitle || ACTIVITY_UNTITLED}*`,
      "",
      stats,
      "",
      `${reading} ${tip} Score: ${formatScore(score)}`,
    ].join("\n"),
  };
}

export function formatIntensiveModeActivated({
  isIntensiveMode,
  hasPendingQuestion,
}: {
  isIntensiveMode: boolean;
  hasPendingQuestion?: boolean;
}): FormattedMessage {
  let msg = isIntensiveMode
    ? "As perguntas já estão chegando uma após a outra, no seu ritmo."
    : "Perguntas chegam uma após a outra, no seu ritmo.";
  if (hasPendingQuestion) {
    msg += "\n\n⚠️ Você tem uma pergunta pendente para responder!";
  }
  msg += `\n\n_Para parar, use ${formatCommand("pause")}. Sem resposta por ${INTENSIVE_UNTIL_MIN} minutos, a prática para sozinha._`;
  return { text: msg };
}

const ACTIVITY_START_MESSAGES = [
  "Vamos praticar!",
  "Começando agora!",
  "Hora de praticar!",
];

export function formatActivityStart(title: string): FormattedMessage {
  const prefix =
    ACTIVITY_START_MESSAGES[
      Math.floor(Math.random() * ACTIVITY_START_MESSAGES.length)
    ];
  return { text: `📘 ${prefix} *${sanitizeWhatsappContent(title)}*` };
}

export function formatNumberedOptions(text: string, options: string[]): string {
  if (!options.length) return text;
  return `${text}\n\n${options.map((o, i) => `${i + 1}) ${o}`).join("\n")}`;
}

type PreviousActivitySummaryData = {
  activityTitle: string | null;
  questionCount: number;
  right: number;
  partial: number;
  wrong: number;
  responses: number;
  reviews: number;
  period: string;
  score: number;
};

export function formatCanceled(): FormattedMessage {
  return { text: "Ok, cancelado." };
}

// fonte de verdade do texto real dos templates na Meta - alterar aqui antes de atualizar na Meta
type EngagementReminderParams = {
  eligibleCount: number;
  daysInactive: number;
};

const ENGAGEMENT_REMINDER_TEXT: Record<
  EngagementReminder,
  (params: EngagementReminderParams) => string
> = {
  daily_reminder_revision_v2: ({ eligibleCount }) =>
    `Lembrete: você tem perguntas para revisar.\n\nPendentes: ${eligibleCount}\n\nToque abaixo para acessar sua prática.`,
  daily_reminder_v2: () =>
    "Lembrete: sua atividade de prática em inglês está disponível.\n\nToque abaixo para acessar.",
  nudge_days: ({ daysInactive }) =>
    `Sua prática de inglês está parada há ${daysInactive} dias.`,
};

const ENGAGEMENT_REMINDER_PARAMS: Record<
  EngagementReminder,
  (params: EngagementReminderParams) => string[]
> = {
  daily_reminder_revision_v2: ({ eligibleCount }) => [String(eligibleCount)],
  daily_reminder_v2: () => [],
  nudge_days: ({ daysInactive }) => [String(daysInactive)],
};

export function formatEngagementReminder(
  reminder: EngagementReminder,
  params: EngagementReminderParams,
): FormattedMessage {
  return {
    text: ENGAGEMENT_REMINDER_TEXT[reminder](params),
    templateName: reminder,
    templateBodyParams: ENGAGEMENT_REMINDER_PARAMS[reminder](params),
  };
}

export type EngagementReminderEmail = {
  subject: string;
  title: string;
  message: string;
  buttonLabel: string;
  footer: string;
};

const ENGAGEMENT_REMINDER_EMAIL_SUBJECT =
  "Fluizer: Lembrete de prática de inglês";

const ENGAGEMENT_REMINDER_EMAIL_FOOTER =
  "Prefere receber pelo WhatsApp? Cadastre seu número em Lembrete, no menu da sua conta. Lá também dá pra mudar o horário ou desativar o lembrete.";

const ENGAGEMENT_REMINDER_EMAIL_BODY: Record<
  EngagementReminder,
  (
    params: EngagementReminderParams,
  ) => Pick<EngagementReminderEmail, "title" | "message" | "buttonLabel">
> = {
  daily_reminder_revision_v2: ({ eligibleCount }) => ({
    title: "Você tem perguntas para revisar",
    message: `Você tem perguntas que passaram da data de revisão.\n\nPendentes: ${eligibleCount}\n\nNão deixe a revisão acumular.`,
    buttonLabel: "Revisar agora",
  }),
  daily_reminder_v2: () => ({
    title: "Sua prática de inglês está pendente",
    message: "Alguns minutos hoje já mantêm o seu ritmo.",
    buttonLabel: "Praticar agora",
  }),
  nudge_days: ({ daysInactive }) => ({
    title: `Sua prática de inglês está parada há ${daysInactive} dias`,
    message: "Sua atividade continua salva. Retome de onde parou.",
    buttonLabel: "Retomar prática",
  }),
};

export function formatEngagementReminderEmail(
  reminder: EngagementReminder,
  params: EngagementReminderParams,
): EngagementReminderEmail {
  return {
    subject: ENGAGEMENT_REMINDER_EMAIL_SUBJECT,
    ...ENGAGEMENT_REMINDER_EMAIL_BODY[reminder](params),
    footer: ENGAGEMENT_REMINDER_EMAIL_FOOTER,
  };
}

export function formatInvalidResumeIndex(): FormattedMessage {
  return {
    text: `Número inválido. Use ${formatCommand("list_activities")} para ver as opções.`,
  };
}

export function formatNoActiveActivity(): FormattedMessage {
  return { text: "Nenhuma atividade ativa no momento." };
}

export function formatNoPendingAction(): FormattedMessage {
  return { text: "Nenhuma ação pendente." };
}

export function formatFeedbackFailed(): FormattedMessage {
  return { text: "Não foi possível avaliar essa resposta. Envie de novo." };
}

export function formatFirstQuestionFailed(): FormattedMessage {
  return {
    text: `A primeira pergunta não saiu. Use ${formatCommand("continue")} para tentar de novo.`,
  };
}

export function formatPracticeWaiting(): FormattedMessage {
  return {
    text: `Nenhuma pergunta em aberto. Use ${formatCommand("practice_now")} para continuar.`,
    interactive: {
      body: "Nenhuma pergunta em aberto. Toque em Praticar para continuar.",
      buttons: [{ id: "practice_now", label: "Praticar", type: "reply" }],
    },
  };
}

// So com AUTO_QUESTION_ENABLED false: o Continuar ja esta no fim do chat.
export function formatAwaitingContinue(): FormattedMessage {
  return {
    text: `Nenhuma pergunta em aberto. Toque em Continuar ou use ${formatCommand("continue")} para seguir.`,
  };
}

export function formatDoubtIntro(): FormattedMessage {
  return { text: "Escreva sua dúvida sobre essa pergunta." };
}

export function formatDoubtLastAnswer(): FormattedMessage {
  return {
    text: "Essa foi a última explicação dessa pergunta.",
  };
}

export function formatDoubtLimitReached(): FormattedMessage {
  return {
    text: "O limite de explicações foi atingido.",
  };
}

export function formatDoubtFailed(): FormattedMessage {
  return {
    text: "Não foi possível responder agora. Envie de novo ou toque em Continuar para seguir.",
  };
}

export function formatGenericError(): FormattedMessage {
  return {
    text: "Houve um problema ao processar sua mensagem. Tente novamente em alguns minutos.",
  };
}

export function formatIntensivePendingQuestion(): FormattedMessage {
  return {
    text: `A próxima pergunta não saiu. Use ${formatCommand("continue")} para tentar de novo.`,
  };
}

type EvaluationStatus = "right" | "wrong" | "partial";

const STATUS_OPENINGS: Record<EvaluationStatus, string[]> = {
  right: ["Exato!", "Correto!", "Perfeito!", "Boa!", "Isso!"],
  wrong: [
    "Errado!",
    "Infelizmente não!",
    "Ops, errado!",
    "Ops, não é isso!",
    "Hmm, errou!",
    "Hmm, não!",
  ],
  partial: ["Quase!", "Quase lá!", "Por pouco!"],
};

const STATUS_OPENINGS_EN: Record<EvaluationStatus, string[]> = {
  right: ["Nice!", "Correct!", "Perfect!", "That's it!", "Exactly!"],
  wrong: ["Wrong!", "Nope!", "That's not it!", "Hmm, wrong!"],
  partial: ["Almost!", "So close!", "Not quite there!"],
};

const USER_UNKNOW_OPENINGS: string[] = [
  "Tudo bem!",
  "Acontece!",
  "Sem problema!",
  "Tranquilo!",
  "Não se preocupe!",
];

const USER_UNKNOW_OPENINGS_EN: string[] = [
  "No worries!",
  "It happens!",
  "No problem!",
  "That's okay!",
  "Don't worry!",
];

export function getFeedbackOpening(
  status: EvaluationStatus,
  userUnknown: boolean,
  level?: Level,
): string {
  const isAdvanced = level === Level.advanced;

  const openings = userUnknown
    ? isAdvanced
      ? USER_UNKNOW_OPENINGS_EN
      : USER_UNKNOW_OPENINGS
    : isAdvanced
      ? STATUS_OPENINGS_EN[status]
      : STATUS_OPENINGS[status];

  return shuffle(openings).pop() ?? openings[0];
}

export function formatFeedback(
  feedbackResult: AnswerEvaluationResult,
  level?: Level,
  options: { format?: QuestionFormat | null; userAnswer?: string } = {},
): FormattedMessage {
  const {
    status: evalStatus,
    feedback_text: agentFeedback,
    right_answer: rightAnswer,
    user_unknown: userUnknown,
  } = feedbackResult;

  const feedback = sanitizeText(agentFeedback);
  const emoji = ANSWER_EMOJI[evalStatus];
  const opening = getFeedbackOpening(evalStatus, !!userUnknown, level);
  const { format } = options;

  // audio_word_order: o PT aparece aqui pela primeira vez, junto da frase.
  if (
    format &&
    (AUDIO_QUESTION_FORMATS.includes(format) ||
      format === QuestionFormat.audio_word_order)
  ) {
    return formatAudioFeedback(feedbackResult, format, [emoji, opening]);
  }

  const normalizeRightAnswerAndFeedback = (s: string) =>
    s
      .toLowerCase()
      .replace(/["'.,!?]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const feedbackIsRightAnswer =
    rightAnswer &&
    normalizeRightAnswerAndFeedback(rightAnswer) ===
      normalizeRightAnswerAndFeedback(feedback);

  // image_transcription: termo certo mas solto e partial so pela frase; repetir
  // o termo do usuario na abertura faria parecer que a resposta estava certa.
  const isTermAlreadyWritten =
    format === QuestionFormat.image_transcription &&
    !!rightAnswer &&
    isTermInAnswer(rightAnswer, options.userAnswer ?? "");

  const result = [];
  if (emoji) result.push(emoji);
  if (opening) result.push(opening);
  if (
    evalStatus !== "right" &&
    rightAnswer &&
    !feedbackIsRightAnswer &&
    !isTermAlreadyWritten
  )
    result.push(`"${capitalizeFirst(rightAnswer)}".`);
  if (feedback)
    result.push(feedback.indexOf('"') === -1 ? `"${feedback}"` : feedback);

  return { text: result.join(" ") };
}

function stripWrappingQuotes(text: string): string {
  return text
    .trim()
    .replace(/^["“]+|["”]+$/g, "")
    .trim();
}

// As aspas separavam a frase do prefixo "Complete:"; na web o cabecalho faz
// esse papel. O parentese da traducao fica fora das aspas e e mantido.
function unquoteGapFillSentence(question: string): string {
  return question.replace(/^\s*["“](.+)["”](\s*\(.*\))?\s*$/, "$1$2");
}

// Remove o que o usuario escreveu errado (~...~) e os marcadores restantes,
// caso o modelo ainda marque a correcao.
function cleanAudioFeedbackText(text: string): string {
  const unmarked = sanitizeText(text)
    .replace(/~[^~]*~/g, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+([.,!?])/g, "$1")
    .replace(/\s+/g, " ");
  return stripWrappingQuotes(unmarked);
}

// Formatos de audio: abertura + resposta correta entre aspas + a outra lingua
// em italico entre parenteses, montado aqui para nao depender da formatacao
// do modelo. Na transcricao a resposta e a frase EN; na traducao, a traducao
// PT. No ouvir e escolher, a frase EN com o sentido certo, como na
// transcricao. Todas saem limpas, sem marcacao de diff.
function formatAudioFeedback(
  feedbackResult: AnswerEvaluationResult,
  format: QuestionFormat,
  prefix: string[],
): FormattedMessage {
  const english = cleanAudioFeedbackText(feedbackResult.feedback_text);
  const portuguese = cleanAudioFeedbackText(
    feedbackResult.feedback_translation,
  );
  const [answer, other] =
    format === QuestionFormat.audio_translation
      ? [portuguese, english]
      : [english, portuguese];

  const parts = prefix.filter(Boolean);
  if (answer) parts.push(`"${capitalizeFirst(answer)}"`);
  if (other) parts.push(`(_${capitalizeFirst(other)}_)`);
  return { text: parts.join(" ") };
}

export function formatFeedbackToSpeech(
  feedbackResult: AnswerEvaluationResult,
): FormattedMessage {
  const { feedback_text: agentFeedback } = feedbackResult;

  return { text: sanitizeText(agentFeedback) };
}

export function formatEvalTip(tip: string): FormattedMessage {
  return { text: `💡 ${tip}` };
}

function insertTermHint(
  question: string,
  hint: string | null | undefined,
  format: QuestionFormat | null,
): string {
  if (!hint) return question;

  const formatsWithQuotedTerm: QuestionFormat[] = [
    QuestionFormat.recall_inverted,
  ];
  if (!format || !formatsWithQuotedTerm.includes(format)) return question;

  const quotedTermPattern = /(["“][^"”]+["”])/;
  if (quotedTermPattern.test(question)) {
    return question.replace(quotedTermPattern, `$1 (${hint})`);
  }
  // termo entre aspas não encontrado, evita posicionar errado
  return question;
}

const scenarioEnClosings = [
  "How do you say that in English?",
  "How would you say this in English?",
  "Write that in English.",
  "Say it in English.",
];

const scenarioPtClosings = [
  "Como se diz isso em inglês?",
  "Como você diria essa parte em inglês?",
  "Escreva isso em inglês.",
  "Diga isso em inglês.",
];

function pickScenarioClosing(level: Level): string {
  const pool = level === Level.basic ? scenarioPtClosings : scenarioEnClosings;
  return pool[Math.floor(Math.random() * pool.length)];
}

const imageRecognitionEnPrompts = [
  "Select the option below that best describes the image.",
  "Look at the image and choose the word that matches it best.",
  "Choose the option that best represents what you see in the image.",
  "Take a look at the image and pick the option that fits it.",
];

const imageRecognitionPtPrompts = [
  "Selecione a opção em inglês que melhor descreve a imagem.",
  "Observe a imagem e escolha abaixo a palavra em inglês que combina com ela.",
  "Escolha, entre as opções abaixo, a que melhor representa o que aparece na imagem.",
  "Olhe a imagem com atenção e selecione a opção em inglês que corresponde a ela.",
];

export function pickImageRecognitionPrompt(level: Level): string {
  const pool =
    level === Level.basic
      ? imageRecognitionPtPrompts
      : imageRecognitionEnPrompts;
  return pool[Math.floor(Math.random() * pool.length)];
}

const imageTranscriptionPtPrompts = [
  "Veja a imagem e responda em inglês",
  "Observe a imagem e responda em inglês",
  "Olhe a imagem e responda em inglês",
  "Repare na imagem e responda em inglês",
];

const imageTranscriptionEnPrompts = [
  "Look at the picture and answer with a full sentence",
  "Look at the image and answer in a full sentence",
  "Take a look at the picture and answer with a full sentence",
  "Observe the image and answer with a full sentence",
];

function pickImageTranscriptionPrompt(level: Level): string {
  const pool =
    level === Level.basic
      ? imageTranscriptionPtPrompts
      : imageTranscriptionEnPrompts;
  return pool[Math.floor(Math.random() * pool.length)];
}

const audioTranscriptionPtPrompts = ["Transcreva o áudio em inglês."];

const audioTranscriptionEnPrompts = ["Transcribe the audio in English."];

const audioTranslationPtPrompts = ["Traduza o áudio para o português."];

const audioTranslationEnPrompts = ["Translate the audio into Portuguese."];

function pickAudioQuestionPrompt(format: QuestionFormat, level: Level): string {
  const prompts =
    format === QuestionFormat.audio_translation
      ? { pt: audioTranslationPtPrompts, en: audioTranslationEnPrompts }
      : { pt: audioTranscriptionPtPrompts, en: audioTranscriptionEnPrompts };
  const pool = level === Level.basic ? prompts.pt : prompts.en;
  return pool[Math.floor(Math.random() * pool.length)];
}

// A frase do audio nunca entra no text: a mensagem leva so a instrucao.
// A instrucao continua valendo para o text canonico, o historico e o WhatsApp;
// so a web deixa de desenha-la (questionBody vazio), porque o cabecalho de
// formato ja diz o que fazer.
function formatAudioQuestion(
  format: QuestionFormat,
  audioMediaId: string | null | undefined,
  level: Level,
): FormattedMessage {
  const prompt = pickAudioQuestionPrompt(format, level);
  if (!audioMediaId) return { text: prompt, questionBody: "" };
  return { text: prompt, questionBody: "", audioMediaId };
}

export function formatVoiceNoteInaudible(): FormattedMessage {
  return {
    text: "Não foi possível ouvir o áudio. Grave novamente ou responda digitando.",
  };
}

const ANSWER_LANGUAGE_NAMES: Record<AnswerLanguage, string> = {
  en: "inglês",
  pt: "português",
};

// Sem idioma detectado ou com um idioma fora de en/pt, a mensagem nao diz em
// que idioma a resposta veio.
export function formatAnswerLanguageMismatch(
  expected: AnswerLanguage,
  detected?: string,
): FormattedMessage {
  const wrong = expected === "en" ? "pt" : "en";
  const expectedName = ANSWER_LANGUAGE_NAMES[expected];
  const opening =
    detected === "other"
      ? `Essa resposta não veio em ${expectedName}.`
      : `Essa resposta veio em ${ANSWER_LANGUAGE_NAMES[wrong]}.`;
  return {
    text: `${opening} Responda em ${expectedName} para continuar.`,
  };
}

export function formatWordOrderNeedsText(): FormattedMessage {
  return {
    text: "Nesta pergunta, a resposta precisa ser montada com as palavras ou digitada.",
  };
}

export function formatAudioQuestionNeedsText(): FormattedMessage {
  return {
    text: "Nesta pergunta, a resposta precisa ser digitada. Ouça o áudio de novo e escreva o que entendeu.",
  };
}

function buildOptionsInteractive(
  body: string,
  options: string[],
  idPrefix: string,
): NonNullable<FormattedMessage["interactive"]> {
  return {
    body,
    buttons: options.map((o, i) => ({ id: `${idPrefix}_${i + 1}`, label: o })),
    isOptionList: true,
  };
}

// A frase do audio nunca entra na mensagem: com ela a escolha sairia pela
// leitura, sem ouvir. A web desenha o player no lugar do enunciado e as opcoes
// embaixo; o text leva a instrucao para WhatsApp e historico.
function formatAudioChoiceQuestion(
  options: string[],
  audioMediaId: string | null | undefined,
): FormattedMessage {
  return {
    text: "Ouça o áudio e escolha o sentido da frase.",
    questionBody: "",
    ...(audioMediaId ? { audioMediaId } : {}),
    interactive: buildOptionsInteractive("", options, "audio_option"),
  };
}

function formatImageRecognitionQuestion(
  statement: string,
  options: string[],
  imageMediaId: string | null | undefined,
  level: Level,
): FormattedMessage {
  // Perguntas antigas foram salvas sem enunciado.
  const prompt = statement.trim() || pickImageRecognitionPrompt(level);
  const interactive = buildOptionsInteractive(prompt, options, "image_option");
  if (!imageMediaId) return { text: prompt, interactive };

  return {
    text: prompt,
    imageMediaId,
    interactive,
  };
}

function formatImageTranscriptionQuestion(
  guide: string,
  imageMediaId: string | null | undefined,
  level: Level,
): FormattedMessage {
  // A instrucao sorteada continua valendo para o text canonico, o historico e
  // o WhatsApp; so a web desenha questionBody (a guia), porque o cabecalho de
  // formato ja carrega a instrucao.
  const prompt = pickImageTranscriptionPrompt(level);
  const trimmed = guide.trim();
  const text = trimmed
    ? `${prompt}: ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`
    : `${prompt}.`;
  if (!imageMediaId) return { text, questionBody: trimmed };
  return { text, questionBody: trimmed, imageMediaId };
}

function buildWordOrderInteractive(
  body: string,
  pieces: string[],
): NonNullable<FormattedMessage["interactive"]> {
  return {
    body,
    buttons: pieces.map((piece, i) => ({
      id: `word_piece_${i + 1}`,
      label: piece,
    })),
    isWordOrder: true,
  };
}

function formatWordOrderPieces(pieces: string[]): string {
  return `Palavras: ${pieces.join(" / ")}`;
}

// O text leva instrucao e pecas para WhatsApp e historico, onde nao ha como
// tocar nas palavras; a web desenha so a frase em PT e monta com as pecas.
function formatWordOrderQuestion(
  sentence: string,
  pieces: string[],
): FormattedMessage {
  const body = sentence.trim();
  return {
    text: `Monte a frase em inglês: ${body}\n\n${formatWordOrderPieces(pieces)}`,
    questionBody: body,
    interactive: buildWordOrderInteractive(body, pieces),
  };
}

// A frase em PT (Question.question) nunca entra na mensagem: com ela a pessoa
// montaria pela traducao sem ouvir. O enunciado e o audio; distratoras vao
// misturadas nas pecas, sem marca.
function formatAudioWordOrderQuestion(
  pieces: string[],
  audioMediaId: string | null | undefined,
): FormattedMessage {
  const text = `Ouça o áudio e monte a frase em inglês.\n\n${formatWordOrderPieces(pieces)}`;
  return {
    text,
    questionBody: "",
    ...(audioMediaId ? { audioMediaId } : {}),
    interactive: buildWordOrderInteractive("", pieces),
  };
}

type QuestionToFormat = {
  question: string;
  questionFormat: QuestionFormat | null;
  questionOptions: string[];
  termHint?: string | null;
  questionImageMediaId?: string | null;
  questionAudioMediaId?: string | null;
};

export function formatQuestion(
  question: QuestionToFormat,
  options: { level: Level },
): FormattedMessage {
  const message = buildQuestionMessage(question, options);
  if (!question.questionFormat) return message;
  return { ...message, questionFormat: question.questionFormat };
}

function buildQuestionMessage(
  question: QuestionToFormat,
  options: { level: Level },
): FormattedMessage {
  if (question.questionFormat === QuestionFormat.audio_choice) {
    return formatAudioChoiceQuestion(
      question.questionOptions,
      question.questionAudioMediaId,
    );
  }

  if (
    question.questionFormat &&
    AUDIO_QUESTION_FORMATS.includes(question.questionFormat)
  ) {
    return formatAudioQuestion(
      question.questionFormat,
      question.questionAudioMediaId,
      options.level,
    );
  }

  if (question.questionFormat === QuestionFormat.image_recognition) {
    return formatImageRecognitionQuestion(
      question.question,
      question.questionOptions,
      question.questionImageMediaId,
      options.level,
    );
  }

  if (question.questionFormat === QuestionFormat.image_transcription) {
    return formatImageTranscriptionQuestion(
      question.question,
      question.questionImageMediaId,
      options.level,
    );
  }

  if (question.questionFormat === QuestionFormat.word_order) {
    return formatWordOrderQuestion(question.question, question.questionOptions);
  }

  if (question.questionFormat === QuestionFormat.audio_word_order) {
    return formatAudioWordOrderQuestion(
      question.questionOptions,
      question.questionAudioMediaId,
    );
  }

  const withHint = insertTermHint(
    question.question,
    question.termHint,
    question.questionFormat,
  );

  if (
    question.questionFormat === QuestionFormat.choice &&
    question.questionOptions.length > 0
  ) {
    return {
      text: withHint,
      interactive: buildOptionsInteractive(
        withHint,
        question.questionOptions,
        "choice_option",
      ),
    };
  }

  // O prefixo continua valendo para o text canonico, o historico e o WhatsApp;
  // so a web desenha questionBody, porque o cabecalho de formato ja diz
  // "Complete a frase".
  if (question.questionFormat === QuestionFormat.gap_fill) {
    return {
      text: `Complete: ${withHint}`,
      questionBody: unquoteGapFillSentence(withHint),
    };
  }

  if (question.questionFormat === QuestionFormat.scenario) {
    return {
      text: `${withHint} ${pickScenarioClosing(options.level)}`,
    };
  }

  return { text: withHint };
}
