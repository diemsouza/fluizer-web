import type { Message } from "@/src/components/chat/types";
import {
  buildPracticeQuestionMessage,
  buildPracticeTurnMessages,
} from "@/src/components/chat/practice-turn";
import { DOMAINS, type DomainId } from "@/src/lib/constants";
import type { QuestionFormat } from "@/src/lib/prisma";
import type { PentagonChartInput } from "@/src/core/pentagon-chart";

export type SimulatorConfirmation = {
  time: string;
  domainLabel: string;
  focus: string;
};

export type DomainRoteiro = {
  domainId: DomainId;
  activityTitle: string;
  confirmation: SimulatorConfirmation;
  messages: Message[];
  summaryText: string;
  summaryTime: string;
  pentagon: PentagonChartInput;
};

export type SimulatorAudioItem = {
  domainId: DomainId;
  turn: number;
  text: string;
};

export type SimulatorImageItem = {
  domainId: DomainId;
  turn: number;
  description: string;
};

const SIMULATOR_IMAGE_VERSION = 3;
const SIMULATOR_IMAGE_WIDTH = 840;
const SIMULATOR_IMAGE_HEIGHT = 630;

export function simulatorAudioUrl(domainId: DomainId, turn: number): string {
  return `/audio/simulator/${domainId}-${turn}.ogg`;
}

export function simulatorImageFileName(domainId: DomainId): string {
  return `${domainId}-${SIMULATOR_IMAGE_VERSION}.webp`;
}

export function simulatorImageUrl(domainId: DomainId): string {
  return `/images/simulator/${simulatorImageFileName(domainId)}`;
}

const IMAGE_QUESTION_PROMPT =
  "Escolha, entre as opções abaixo, a que melhor representa o que aparece na imagem.";

const SAMPLE_SCORE = 8.4;

function samplePentagon(score: number): PentagonChartInput {
  return {
    current: {
      points: {
        respondidas: { fraction: 0.8, display: "20" },
        acerto: { fraction: 0.85, display: "85%" },
        revisadas: { fraction: 0.4, display: "8" },
        escuta: { fraction: 0.6, display: "6" },
        consistencia: { fraction: 0.9, display: "3" },
      },
      score,
    },
  };
}

// Mesmo texto de formatPreviousActivitySummary para 85% de acerto.
function summaryFor(title: string, score: number): string {
  return `📊 Resumo da atividade: *${title}*\n\nEm 3 dias, você respondeu 20 de 25 perguntas, 85% de acerto entre as respondidas (17 certas e 3 erradas), sendo 2 delas revisadas mais de uma vez antes de fixar. Ficaram 5 perguntas sem resposta.\n\nPoucas respostas saíram erradas. Você fixou a maior parte desse conteúdo antes de trocar de atividade. Score: ${score.toFixed(1)}`;
}

const DEFAULT_FOCUS = "Vocabulário geral";

type TurnSpec = {
  domainId: DomainId;
  turn: number;
  baseTime: string;
  format: QuestionFormat;
  question: string;
  options?: string[];
  imageDescription?: string;
  imageAlt?: string;
  userAnswer: string;
  userTime: string;
  status: "right" | "partial" | "wrong";
  emoji: "✅" | "⚠️" | "❌";
  opening: string;
  rightAnswer?: string;
  feedbackSentence: string;
  translation: string;
  tip?: string;
};

function buildQuestionMessage(spec: TurnSpec): Message {
  return buildPracticeQuestionMessage({
    id: `${spec.domainId}-q${spec.turn}`,
    time: spec.baseTime,
    text: spec.question,
    format: spec.format,
    options: spec.options,
    selectedOption: spec.userAnswer,
    image: spec.imageDescription
      ? {
          url: simulatorImageUrl(spec.domainId),
          alt: spec.imageAlt ?? "",
          width: SIMULATOR_IMAGE_WIDTH,
          height: SIMULATOR_IMAGE_HEIGHT,
        }
      : undefined,
  });
}

function buildTurn(spec: TurnSpec): { messages: Message[]; audio: SimulatorAudioItem } {
  const { domainId, turn } = spec;
  const turnMessages = buildPracticeTurnMessages({
    idPrefix: `${domainId}-t${turn}`,
    time: spec.userTime,
    userAnswer: spec.userAnswer,
    status: spec.status,
    emoji: spec.emoji,
    opening: spec.opening,
    rightAnswer: spec.rightAnswer,
    feedbackSentence: spec.feedbackSentence,
    translation: spec.translation,
    tip: spec.tip,
    audioUrl: simulatorAudioUrl(domainId, turn),
  });

  return {
    messages: [buildQuestionMessage(spec), ...turnMessages],
    audio: { domainId, turn, text: spec.feedbackSentence },
  };
}

function buildRoteiro(
  domainId: DomainId,
  activityTitle: string,
  focus: string,
  summaryTime: string,
  turns: TurnSpec[],
): {
  roteiro: DomainRoteiro;
  audioItems: SimulatorAudioItem[];
  imageItems: SimulatorImageItem[];
} {
  const domainLabel = DOMAINS.find((d) => d.id === domainId)?.label ?? domainId;
  const built = turns.map(buildTurn);

  return {
    roteiro: {
      domainId,
      activityTitle,
      confirmation: { time: turns[0].baseTime, domainLabel, focus },
      summaryTime,
      summaryText: summaryFor(activityTitle, SAMPLE_SCORE),
      pentagon: samplePentagon(SAMPLE_SCORE),
      messages: built.flatMap((b) => b.messages),
    },
    audioItems: built.map((b) => b.audio),
    imageItems: turns.flatMap((t) =>
      t.imageDescription
        ? [{ domainId, turn: t.turn, description: t.imageDescription }]
        : [],
    ),
  };
}

const workResult = buildRoteiro(
  "work",
  "Reuniões e E-mails Profissionais",
  DEFAULT_FOCUS,
  "18:20",
  [
    {
      domainId: "work",
      turn: 1,
      baseTime: "08:05",
      format: "gap_fill",
      question: '"Let\'s ______ the meeting to next week." (remarcar)',
      userAnswer: "reschedule",
      userTime: "08:07",
      status: "right",
      emoji: "✅",
      opening: "Exato!",
      feedbackSentence: "Let's reschedule the meeting to next week.",
      translation: "Vamos remarcar a reunião pra semana que vem.",
    },
    {
      domainId: "work",
      turn: 2,
      baseTime: "09:10",
      format: "image_recognition",
      question: IMAGE_QUESTION_PROMPT,
      options: ["paycheck", "stapler", "handshake", "elevator"],
      imageDescription:
        "Two business people shaking hands in a bright modern office, seen from the side at waist height, both smiling.",
      imageAlt:
        "Duas pessoas em um escritório moderno apertando as mãos e sorrindo.",
      userAnswer: "handshake",
      userTime: "09:12",
      status: "right",
      emoji: "✅",
      opening: "Perfeito!",
      feedbackSentence: "They closed the deal with a firm handshake.",
      translation: "Eles fecharam o negócio com um aperto de mão firme.",
    },
    {
      domainId: "work",
      turn: 3,
      baseTime: "10:30",
      format: "scenario",
      question:
        "Você promete ao seu chefe que vai (dar retorno) sobre o cliente até amanhã. Como se diz isso em inglês?",
      userAnswer: "give feedback",
      userTime: "10:34",
      status: "partial",
      emoji: "⚠️",
      opening: "Quase!",
      rightAnswer: "Follow up",
      feedbackSentence: "You promise your boss you'll follow up on the client by tomorrow.",
      translation: "Você promete ao seu chefe que vai dar retorno sobre o cliente até amanhã.",
      tip: '"Give feedback" existe, mas não é usado pra "retornar contato" no trabalho. "Follow up" é o termo certo aqui.',
    },
    {
      domainId: "work",
      turn: 4,
      baseTime: "14:15",
      format: "choice",
      question: 'Qual palavra significa "prazo final" em inglês?',
      options: ["delay", "duration", "deadline", "draft"],
      userAnswer: "duration",
      userTime: "14:18",
      status: "wrong",
      emoji: "❌",
      opening: "Ops, errado!",
      rightAnswer: "Deadline",
      feedbackSentence: "We need to finish this before the deadline.",
      translation: "Precisamos terminar isso antes do prazo final.",
      tip: '"Duration" é sobre quanto tempo algo dura, não sobre o prazo final pra entregar algo.',
    },
    {
      domainId: "work",
      turn: 5,
      baseTime: "17:00",
      format: "recall",
      question: 'Como se diz "pauta da reunião" em inglês?',
      userAnswer: "agenda",
      userTime: "17:03",
      status: "right",
      emoji: "✅",
      opening: "Isso!",
      feedbackSentence: "Let's go over the agenda before we start.",
      translation: "Vamos revisar a pauta antes de começar.",
    },
  ],
);

const travelResult = buildRoteiro(
  "travel",
  "Inglês para Viagens Internacionais",
  DEFAULT_FOCUS,
  "19:10",
  [
    {
      domainId: "travel",
      turn: 1,
      baseTime: "09:05",
      format: "gap_fill",
      question: '"I can\'t find my ______." (cartão de embarque)',
      userAnswer: "boarding pass",
      userTime: "09:08",
      status: "right",
      emoji: "✅",
      opening: "Perfeito!",
      feedbackSentence: "I can't find my boarding pass.",
      translation: "Não consigo achar meu cartão de embarque.",
    },
    {
      domainId: "travel",
      turn: 2,
      baseTime: "10:10",
      format: "image_recognition",
      question: IMAGE_QUESTION_PROMPT,
      options: ["boarding gate", "customs desk", "baggage carousel", "taxi stand"],
      imageDescription:
        "Several suitcases moving on a baggage carousel in an airport arrivals hall, no people in focus.",
      imageAlt:
        "Malas passando na esteira de bagagens de um aeroporto.",
      userAnswer: "baggage carousel",
      userTime: "10:13",
      status: "right",
      emoji: "✅",
      opening: "Exato!",
      feedbackSentence: "My suitcase was the last one on the baggage carousel.",
      translation: "Minha mala foi a última na esteira de bagagem.",
    },
    {
      domainId: "travel",
      turn: 3,
      baseTime: "11:20",
      format: "scenario",
      question:
        "Seu (voo de conexão) está atrasado e você corre pra não perdê-lo. Como você diria essa parte em inglês?",
      userAnswer: "connection flight",
      userTime: "11:24",
      status: "partial",
      emoji: "⚠️",
      opening: "Quase lá!",
      rightAnswer: "Connecting flight",
      feedbackSentence: "Your connecting flight is delayed and you're running to catch it.",
      translation: "Seu voo de conexão está atrasado e você está correndo pra pegá-lo.",
      tip: 'O certo é "connecting flight", com -ing. "Connection flight" não é uma expressão usada em inglês.',
    },
    {
      domainId: "travel",
      turn: 4,
      baseTime: "15:40",
      format: "choice",
      question: 'Qual das opções significa "mala perdida" em inglês?',
      options: ["heavy luggage", "hand luggage", "lost luggage", "spare luggage"],
      userAnswer: "hand luggage",
      userTime: "15:43",
      status: "wrong",
      emoji: "❌",
      opening: "Ops, não é isso!",
      rightAnswer: "Lost luggage",
      feedbackSentence: "I need to report my lost luggage.",
      translation: "Preciso comunicar que perdi minha mala.",
      tip: '"Hand luggage" é a bagagem de mão, não tem relação com bagagem perdida.',
    },
    {
      domainId: "travel",
      turn: 5,
      baseTime: "17:50",
      format: "recall",
      question: 'Como se diz "portão de embarque" em inglês?',
      userAnswer: "gate",
      userTime: "17:53",
      status: "right",
      emoji: "✅",
      opening: "Boa!",
      feedbackSentence: "Please proceed to gate twelve for boarding.",
      translation: "Por favor, dirija-se ao portão doze para embarque.",
    },
  ],
);

const educationResult = buildRoteiro(
  "education",
  "Vocabulário de Universidade e Aulas",
  DEFAULT_FOCUS,
  "18:45",
  [
    {
      domainId: "education",
      turn: 1,
      baseTime: "08:35",
      format: "gap_fill",
      question: '"I need to submit my ______ by Monday." (trabalho acadêmico)',
      userAnswer: "assignment",
      userTime: "08:38",
      status: "right",
      emoji: "✅",
      opening: "Correto!",
      feedbackSentence: "I need to submit my assignment by Monday.",
      translation: "Preciso entregar meu trabalho até segunda-feira.",
    },
    {
      domainId: "education",
      turn: 2,
      baseTime: "10:05",
      format: "image_recognition",
      question: IMAGE_QUESTION_PROMPT,
      options: ["enrollment", "internship", "graduation", "tuition"],
      imageDescription:
        "A group of university graduates in black caps and gowns throwing their caps in the air outdoors on a sunny day.",
      imageAlt:
        "Formandos de beca jogando os capelos para o alto ao ar livre.",
      userAnswer: "graduation",
      userTime: "10:07",
      status: "right",
      emoji: "✅",
      opening: "Isso!",
      feedbackSentence: "Her whole family came to her graduation.",
      translation: "A família toda dela veio pra formatura.",
    },
    {
      domainId: "education",
      turn: 3,
      baseTime: "12:00",
      format: "scenario",
      question:
        "Você recebe um aviso de que a (mensalidade) vence na próxima semana. Como se diz isso em inglês?",
      userAnswer: "monthly fee",
      userTime: "12:04",
      status: "partial",
      emoji: "⚠️",
      opening: "Por pouco!",
      rightAnswer: "Tuition",
      feedbackSentence: "You get a notice that the tuition is due next week.",
      translation: "Você recebe um aviso de que a mensalidade vence na próxima semana.",
      tip: '"Monthly fee" existe, mas o termo específico pra mensalidade de faculdade é "tuition".',
    },
    {
      domainId: "education",
      turn: 4,
      baseTime: "16:10",
      format: "choice",
      question: 'Qual palavra significa "bolsa de estudos" em inglês?',
      options: ["sponsorship", "fellowship", "scholarship", "internship"],
      userAnswer: "fellowship",
      userTime: "16:14",
      status: "wrong",
      emoji: "❌",
      opening: "Hmm, errou!",
      rightAnswer: "Scholarship",
      feedbackSentence: "She applied for a scholarship to study abroad.",
      translation: "Ela se candidatou a uma bolsa de estudos pra estudar no exterior.",
      tip: '"Fellowship" também é um tipo de apoio financeiro, mas em contexto de pesquisa avançada, não de bolsa de graduação.',
    },
    {
      domainId: "education",
      turn: 5,
      baseTime: "18:00",
      format: "recall",
      question: 'Como se diz "orientador" (de curso) em inglês?',
      userAnswer: "advisor",
      userTime: "18:03",
      status: "right",
      emoji: "✅",
      opening: "Exato!",
      feedbackSentence: "My advisor helped me choose the right courses.",
      translation: "Meu orientador me ajudou a escolher as disciplinas certas.",
    },
  ],
);

const dailyLifeResult = buildRoteiro(
  "daily_life",
  "Séries e filmes",
  "Expressões de séries",
  "20:30",
  [
    {
      domainId: "daily_life",
      turn: 1,
      baseTime: "09:20",
      format: "gap_fill",
      question: '"No ______! I haven\'t watched the last episode yet." (sem spoiler)',
      userAnswer: "spoilers",
      userTime: "09:22",
      status: "right",
      emoji: "✅",
      opening: "Isso!",
      feedbackSentence: "No spoilers! I haven't watched the last episode yet.",
      translation: "Sem spoiler! Ainda não vi o último episódio.",
    },
    {
      domainId: "daily_life",
      turn: 2,
      baseTime: "11:00",
      format: "image_recognition",
      question: IMAGE_QUESTION_PROMPT,
      options: ["subtitles", "trailer", "credits", "episode"],
      imageDescription:
        "A TV in a cozy living room at night, showing a paused TV series scene with one line of white subtitles at the bottom of the screen. Generic scene, no real show, characters, logos or brands.",
      imageAlt:
        "TV numa sala aconchegante à noite, com uma série pausada e legenda na parte de baixo da tela.",
      userAnswer: "subtitles",
      userTime: "11:03",
      status: "right",
      emoji: "✅",
      opening: "Boa!",
      feedbackSentence: "I want to watch it without subtitles.",
      translation: "Quero assistir sem legenda.",
    },
    {
      domainId: "daily_life",
      turn: 3,
      baseTime: "13:05",
      format: "scenario",
      question:
        "Você passou o fim de semana inteiro (maratonando) a série nova. Como se diz isso em inglês?",
      userAnswer: "watching a lot",
      userTime: "13:07",
      status: "partial",
      emoji: "⚠️",
      opening: "Quase!",
      rightAnswer: "Binge-watch",
      feedbackSentence: "You spent the whole weekend binge-watching the new show.",
      translation: "Você passou o fim de semana inteiro maratonando a série nova.",
      tip: '"Watching a lot" funciona, mas "binge-watch" é o termo específico pra maratonar uma série.',
    },
    {
      domainId: "daily_life",
      turn: 4,
      baseTime: "16:45",
      format: "choice",
      question:
        "Qual palavra descreve o episódio que termina no suspense e te deixa ansioso pelo próximo?",
      options: ["cliffhanger", "plot twist", "ending", "spoiler"],
      userAnswer: "plot twist",
      userTime: "16:48",
      status: "wrong",
      emoji: "❌",
      opening: "Errado!",
      rightAnswer: "Cliffhanger",
      feedbackSentence: "The season ended on a cliffhanger.",
      translation: "A temporada terminou no suspense.",
      tip: '"Plot twist" é uma reviravolta no meio da história. Quando o episódio acaba no suspense, o termo é "cliffhanger".',
    },
    {
      domainId: "daily_life",
      turn: 5,
      baseTime: "20:00",
      format: "recall",
      question: 'Como se diz "vale muito a pena assistir" em inglês?',
      userAnswer: "it's worth watching",
      userTime: "20:02",
      status: "right",
      emoji: "✅",
      opening: "Perfeito!",
      feedbackSentence: "Trust me, it's totally worth watching.",
      translation: "Confia, vale muito a pena assistir.",
    },
  ],
);

export const SIMULATOR_ROTEIROS: Record<DomainId, DomainRoteiro> = {
  work: workResult.roteiro,
  travel: travelResult.roteiro,
  education: educationResult.roteiro,
  daily_life: dailyLifeResult.roteiro,
};

export const SIMULATOR_AUDIO_ITEMS: SimulatorAudioItem[] = [
  ...workResult.audioItems,
  ...travelResult.audioItems,
  ...educationResult.audioItems,
  ...dailyLifeResult.audioItems,
];

export const SIMULATOR_IMAGE_ITEMS: SimulatorImageItem[] = [
  ...workResult.imageItems,
  ...travelResult.imageItems,
  ...educationResult.imageItems,
  ...dailyLifeResult.imageItems,
];
