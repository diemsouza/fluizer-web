import { describe, expect, it, vi } from "vitest";
import { Level, QuestionFormat } from "../lib/prisma";
import {
  formatActivitySuggestion,
  formatCreateActivityPrompt,
  formatDocProcessed,
  formatFeedback,
  formatPracticeWaiting,
  formatQuestion,
  formatReviewUpToDate,
} from "./formatters";
import { resolveCommand } from "../lib/commands";
import { evaluateWordOrder } from "./word-order";
import { evaluateAudioChoice } from "./audio-choice";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

describe("formatCreateActivityPrompt", () => {
  it("botão com rótulo que é alias do comando de nova atividade", () => {
    const message = formatCreateActivityPrompt(true);
    expect(message.text).toContain("primeira atividade");
    const [button] = message.interactive?.buttons ?? [];
    expect(resolveCommand(`/${button.label}`)).toBe("new_activity");
  });
});

describe("formatDocProcessed", () => {
  it("mostra frase, objetivo, assunto e foco, com a imagem do objetivo", () => {
    const message = formatDocProcessed(false, 3, Level.advanced, {
      domainKey: "work",
      domain: "Mercado de Trabalho",
      topic: "Pedir mais prazo",
      subtopics: [],
      subtopic: "",
      focusKeys: ["modals", "future"],
      focus: ["Verbos modais", "Futuro"],
    });
    expect(message.text).toBe(
      "*Tudo pronto!* Pratique o inglês que abre portas na sua carreira.\n\n*Objetivo:* Mercado de Trabalho\n*Assunto:* Pedir mais prazo\n*Foco:* Verbos modais, Futuro",
    );
    expect(message.activityReadyDomain).toBe("work");
  });

  it("mantém o aviso de limite no fim da legenda", () => {
    const message = formatDocProcessed(false, 0, Level.basic);
    expect(message.text).toContain("_Essa é sua última atividade do dia._");
  });

  it("material sem metadata mostra só o nível, sem imagem", () => {
    const message = formatDocProcessed(false, 3, Level.basic);
    expect(message.text).toBe("*Tudo pronto!*\n\n*Nível:* Básico");
    expect(message.activityReadyDomain).toBeUndefined();
  });
});

describe("formatActivitySuggestion", () => {
  it("sem sugestao convida a escolher, com o Comecar abrindo a modal e sem link", () => {
    const message = formatActivitySuggestion();
    expect(message.interactive?.body).toBe(
      "*Que tal um assunto novo?*\n\nEscolha o que você quer praticar agora.",
    );
    expect(message.text).toContain("`/nova atividade`");
    expect(message.progressMilestone).toBe("activity_suggestion");
    expect(message.interactive?.isCallToAction).toBe(true);
    expect(message.interactive?.buttons).toEqual([
      { id: "new_activity_suggestion", label: "Começar" },
    ]);
  });

  it("dominio com titulo cita a atividade e nunca traz Continuar", () => {
    const message = formatActivitySuggestion({
      variant: "advance",
      activityId: "a1",
      isMastered: true,
      title: "Pedindo comida",
    });
    expect(message.interactive?.body).toBe(
      '*Você já domina boa parte disso 🎉*\n\nComece a praticar "Pedindo comida", uma nova atividade com base no que você praticou.',
    );
    expect(message.interactive?.buttons).toEqual([
      { id: "suggestion_advance:a1", label: "Começar", type: "reply" },
      { id: "new_activity_suggestion", label: "Escolher outra" },
    ]);
  });

  it("dominio sem titulo usa a frase generica", () => {
    const message = formatActivitySuggestion({
      variant: "advance",
      activityId: "a1",
      isMastered: true,
      title: null,
    });
    expect(message.interactive?.body).toContain(
      "Comece uma nova atividade com base no que você praticou.",
    );
  });

  it("reforco nao diz que domina e o Comecar e o de reforcar", () => {
    const titled = formatActivitySuggestion({ variant: "reinforce", activityId: "a1", title: "Viagem" });
    expect(titled.interactive?.body).toBe(
      '*Alguns termos ainda não fixaram 💪*\n\nComece a reforçar com "Viagem", uma nova atividade com base no que você praticou.',
    );
    expect(titled.interactive?.buttons[0]).toEqual({
      id: "suggestion_reinforce:a1",
      label: "Começar",
      type: "reply",
    });
    const untitled = formatActivitySuggestion({ variant: "reinforce", activityId: "a1", title: null });
    expect(untitled.interactive?.body).toContain(
      "Comece uma nova atividade para reforçar o que você praticou.",
    );
  });

  it("avanco abaixo do corte nao diz que domina", () => {
    const message = formatActivitySuggestion({
      variant: "advance",
      activityId: "a1",
      isMastered: false,
      title: null,
    });
    expect(message.text).not.toContain("domina");
    expect(message.text).toContain("Que tal um assunto novo?");
  });
});

describe("formatQuestion image_recognition", () => {
  const question = {
    question: "",
    questionFormat: QuestionFormat.image_recognition,
    questionOptions: ["run", "sleep", "cook", "read"],
    questionImageMediaId: "01JIMAGE",
  };
  const ptPrompts = [
    "Selecione a opção em inglês que melhor descreve a imagem.",
    "Observe a imagem e escolha abaixo a palavra em inglês que combina com ela.",
    "Escolha, entre as opções abaixo, a que melhor representa o que aparece na imagem.",
    "Olhe a imagem com atenção e selecione a opção em inglês que corresponde a ela.",
  ];
  const enPrompts = [
    "Select the option below that best describes the image.",
    "Look at the image and choose the word that matches it best.",
    "Choose the option that best represents what you see in the image.",
    "Take a look at the image and pick the option that fits it.",
  ];

  it("usa o enunciado salvo na pergunta", () => {
    const statement = "Look at the image and choose the word that matches it best.";
    const message = formatQuestion(
      { ...question, question: statement },
      { level: Level.basic },
    );
    expect(message.text).toBe(statement);
    expect(message.interactive?.body).toBe(statement);
  });

  it("básico usa enunciado em PT, sem lista de opções no text", () => {
    const { text } = formatQuestion(question, { level: Level.basic });
    expect(ptPrompts).toContain(text);
  });

  it("intermediário e avançado usam enunciado em EN", () => {
    for (const level of [Level.intermediate, Level.advanced]) {
      const { text } = formatQuestion(question, { level });
      expect(enPrompts).toContain(text);
    }
  });

  it("leva imageMediaId e um botão por opção, body só com o enunciado", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.imageMediaId).toBe("01JIMAGE");
    expect(message.interactive?.body).toBe(message.text);
    expect(message.interactive?.isOptionList).toBe(true);
    expect(message.interactive?.buttons.map((b) => b.label)).toEqual(
      question.questionOptions,
    );
  });

  it("sem imagem, mantém enunciado e botões sem imageMediaId", () => {
    const message = formatQuestion(
      { ...question, questionImageMediaId: null },
      { level: Level.basic },
    );
    expect(message.imageMediaId).toBeUndefined();
    expect(message.interactive?.isOptionList).toBe(true);
  });
});

describe("formatQuestion image_transcription", () => {
  const question = {
    question: "O que essas pessoas estão assistindo?",
    questionFormat: QuestionFormat.image_transcription,
    questionOptions: [],
    questionImageMediaId: "01JIMAGE",
  };

  const ptPrompts = [
    "Veja a imagem e responda em inglês",
    "Observe a imagem e responda em inglês",
    "Olhe a imagem e responda em inglês",
    "Repare na imagem e responda em inglês",
  ];
  const enPrompts = [
    "Look at the picture and answer with a full sentence",
    "Look at the image and answer in a full sentence",
    "Take a look at the picture and answer with a full sentence",
    "Observe the image and answer with a full sentence",
  ];
  const ptTexts = ptPrompts.map(
    (p) => `${p}: o que essas pessoas estão assistindo?`,
  );

  it("básico junta instrução em PT e pergunta guia, com a imagem e sem botões", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(ptTexts).toContain(message.text);
    expect(message.imageMediaId).toBe("01JIMAGE");
    expect(message.interactive).toBeUndefined();
  });

  it("intermediário e avançado usam instrução em EN", () => {
    const enQuestion = { ...question, question: "How is this person feeling?" };
    const enTexts = enPrompts.map((p) => `${p}: how is this person feeling?`);
    for (const level of [Level.intermediate, Level.advanced]) {
      const { text } = formatQuestion(enQuestion, { level });
      expect(enTexts).toContain(text);
    }
  });

  it("sem pergunta guia, manda só a instrução", () => {
    const { text } = formatQuestion(
      { ...question, question: "" },
      { level: Level.basic },
    );
    expect(ptPrompts.map((p) => `${p}.`)).toContain(text);
  });

  it("questionBody leva só a pergunta guia, sem a instrução, e o text segue completo", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.questionBody).toBe("O que essas pessoas estão assistindo?");
    expect(ptTexts).toContain(message.text);
    const empty = formatQuestion({ ...question, question: "" }, { level: Level.basic });
    expect(empty.questionBody).toBe("");
  });

  it("sem imagem, mantém o texto sem imageMediaId", () => {
    const message = formatQuestion(
      { ...question, questionImageMediaId: null },
      { level: Level.basic },
    );
    expect(message.imageMediaId).toBeUndefined();
    expect(ptTexts).toContain(message.text);
  });
});

describe("formatQuestion word_order", () => {
  const question = {
    question: "Estou esperando o ônibus.",
    questionFormat: QuestionFormat.word_order,
    questionOptions: ["bus.", "the", "I", "waiting", "for", "am"],
  };

  it("web desenha a frase em PT e as peças na ordem gravada", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.questionBody).toBe("Estou esperando o ônibus.");
    expect(message.questionFormat).toBe(QuestionFormat.word_order);
    expect(message.interactive?.isWordOrder).toBe(true);
    expect(message.interactive?.isOptionList).toBeUndefined();
    expect(message.interactive?.buttons.map((b) => b.label)).toEqual(
      question.questionOptions,
    );
  });

  it("text leva instrução e peças para WhatsApp e histórico", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.text).toBe(
      "Monte a frase em inglês: Estou esperando o ônibus.\n\nPalavras: bus. / the / I / waiting / for / am",
    );
  });
});

describe("formatQuestion audio_word_order", () => {
  const question = {
    question: "Estou esperando o ônibus.",
    questionFormat: QuestionFormat.audio_word_order,
    questionOptions: ["bus.", "the", "train", "I", "waiting", "for", "am"],
    questionAudioMediaId: "media_1",
  };

  it("enunciado é o áudio: a frase em PT não aparece em lugar nenhum", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.audioMediaId).toBe("media_1");
    expect(message.questionBody).toBe("");
    expect(message.interactive?.body).toBe("");
    expect(JSON.stringify(message)).not.toContain("ônibus");
  });

  it("peças com as distratoras na ordem gravada", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.interactive?.isWordOrder).toBe(true);
    expect(message.interactive?.buttons.map((b) => b.label)).toEqual(
      question.questionOptions,
    );
    expect(message.text).toBe(
      "Ouça o áudio e monte a frase em inglês.\n\nPalavras: bus. / the / train / I / waiting / for / am",
    );
  });
});

describe("formatQuestion choice", () => {
  const question = {
    question: "Which word means happy?",
    questionFormat: QuestionFormat.choice,
    questionOptions: ["glad", "tired", "angry"],
  };

  it("text só com a pergunta e interactive com um botão por opção", () => {
    const message = formatQuestion(question, { level: Level.intermediate });
    expect(message.text).toBe("Which word means happy?");
    expect(message.interactive).toEqual({
      body: "Which word means happy?",
      buttons: [
        { id: "choice_option_1", label: "glad" },
        { id: "choice_option_2", label: "tired" },
        { id: "choice_option_3", label: "angry" },
      ],
      isOptionList: true,
    });
  });

  it("sem opções, cai para texto puro", () => {
    const message = formatQuestion(
      { ...question, questionOptions: [] },
      { level: Level.intermediate },
    );
    expect(message.interactive).toBeUndefined();
  });

  it("sem questionBody: o enunciado é a pergunta", () => {
    const message = formatQuestion(question, { level: Level.intermediate });
    expect(message.questionBody).toBeUndefined();
  });
});

describe("formatQuestion gap_fill", () => {
  it("text com o prefixo Complete: e questionBody sem ele", () => {
    const message = formatQuestion(
      {
        question: '"Let\'s ______ the meeting." (remarcar)',
        questionFormat: QuestionFormat.gap_fill,
        questionOptions: [],
      },
      { level: Level.basic },
    );
    expect(message.text).toBe('Complete: "Let\'s ______ the meeting." (remarcar)');
    expect(message.questionBody).toBe("Let's ______ the meeting. (remarcar)");
    expect(message.questionFormat).toBe(QuestionFormat.gap_fill);
  });

  it("questionBody sem aspas curvas e sem mudar frase fora do formato", () => {
    const curly = formatQuestion(
      {
        question: "“I felt ______.” (cansado)",
        questionFormat: QuestionFormat.gap_fill,
        questionOptions: [],
      },
      { level: Level.basic },
    );
    expect(curly.questionBody).toBe("I felt ______. (cansado)");

    const plain = formatQuestion(
      {
        question: "I felt ______. (cansado)",
        questionFormat: QuestionFormat.gap_fill,
        questionOptions: [],
      },
      { level: Level.basic },
    );
    expect(plain.questionBody).toBe("I felt ______. (cansado)");
  });
});

describe("formatPracticeWaiting", () => {
  it("oferece o botão Praticar para receber a próxima pergunta agora", () => {
    const message = formatPracticeWaiting();
    expect(message.interactive?.buttons).toEqual([
      { id: "practice_now", label: "Praticar", type: "reply" },
    ]);
  });
});

describe("formatReviewUpToDate", () => {
  it("devolve o texto fixo de revisão em dia", () => {
    expect(formatReviewUpToDate().text).toBe(
      "✅ Revisão em dia. Continue praticando.",
    );
  });
});

describe("formatQuestion audio_transcription", () => {
  const sentence = "I need a warm blanket tonight.";
  const question = {
    question: sentence,
    questionFormat: QuestionFormat.audio_transcription,
    questionOptions: [],
    questionAudioMediaId: "media_1",
  };

  it("text leva só a instrução, nunca a frase do áudio", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.text).not.toContain(sentence);
    expect(message.text.length).toBeGreaterThan(0);
    expect(message.audioMediaId).toBe("media_1");
    expect(message.interactive).toBeUndefined();
  });

  it("questionBody vazio: na web a instrução fica no cabeçalho", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.questionBody).toBe("");
  });

  it("instrução em inglês fora do básico", () => {
    const message = formatQuestion(question, { level: Level.advanced });
    expect(message.text).toBe("Transcribe the audio in English.");
  });
});

describe("formatFeedback audio_transcription", () => {
  it("frase EN limpa entre aspas e tradução em itálico entre parênteses", () => {
    const message = formatFeedback(
      {
        status: "partial",
        feedback_text: '"I get up ~erly~ *early* every day."',
        feedback_translation: "Eu levanto cedo todo dia.",
        right_answer: "I get up early every day.",
        user_unknown: false,
        eval_tip_class: "spelling",
        eval_tip: null,
        answer_language: "en",
      },
      Level.basic,
      { format: QuestionFormat.audio_transcription },
    );
    expect(message.text).toMatch(
      / "I get up early every day\." \(_Eu levanto cedo todo dia\._\)$/,
    );
    expect(message.text).not.toContain("\n");
  });
});

describe("formatQuestion audio_choice", () => {
  const question = {
    question: "I am waiting for the bus.",
    questionFormat: QuestionFormat.audio_choice,
    questionOptions: [
      "Eu perdi o ônibus.",
      "Estou esperando o ônibus.",
      "O ônibus está atrasado.",
      "Estou procurando o ônibus.",
    ],
    questionAudioMediaId: "media_1",
  };

  it("enunciado é o áudio: a frase EN não aparece na mensagem", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.audioMediaId).toBe("media_1");
    expect(message.questionBody).toBe("");
    expect(message.interactive?.body).toBe("");
    expect(JSON.stringify(message)).not.toContain("waiting");
  });

  it("opções no card de escolha, na ordem gravada", () => {
    const message = formatQuestion(question, { level: Level.basic });
    expect(message.questionFormat).toBe(QuestionFormat.audio_choice);
    expect(message.interactive?.isOptionList).toBe(true);
    expect(message.interactive?.buttons.map((b) => b.label)).toEqual(
      question.questionOptions,
    );
    expect(message.text).toBe("Ouça o áudio e escolha o sentido da frase.");
  });
});

describe("formatFeedback audio_choice", () => {
  it("mostra a frase do áudio e o sentido certo", () => {
    const message = formatFeedback(
      evaluateAudioChoice({
        buttons: [
          { id: "audio_option_1", label: "Eu perdi o ônibus." },
          { id: "audio_option_2", label: "Estou esperando o ônibus." },
        ],
        buttonId: "audio_option_1",
        answer: "Eu perdi o ônibus.",
        correct: "Estou esperando o ônibus.",
        sentence: "I am waiting for the bus.",
        isUserUnknown: false,
      }),
      Level.basic,
      { format: QuestionFormat.audio_choice },
    );
    expect(message.text).toMatch(
      / "I am waiting for the bus\." \(_Estou esperando o ônibus\._\)$/,
    );
  });
});

describe("formatFeedback audio_word_order", () => {
  it("no erro mostra a frase EN e o sentido em PT", () => {
    const message = formatFeedback(
      evaluateWordOrder({
        answer: "I am waiting for the train.",
        sentence: "I am waiting for the bus.",
        translation: "Estou esperando o ônibus.",
        isUserUnknown: false,
      }),
      Level.basic,
      { format: QuestionFormat.audio_word_order },
    );
    expect(message.text).toMatch(
      / "I am waiting for the bus\." \(_Estou esperando o ônibus\._\)$/,
    );
  });
});

describe("audio_translation", () => {
  const sentence = "I get up early every day.";

  it("text leva só a instrução, nunca a frase do áudio", () => {
    const message = formatQuestion(
      {
        question: sentence,
        questionFormat: QuestionFormat.audio_translation,
        questionOptions: [],
        questionAudioMediaId: "media_2",
      },
      { level: Level.basic },
    );
    expect(message.text).not.toContain(sentence);
    expect(message.text).toMatch(/português/);
    expect(message.audioMediaId).toBe("media_2");
  });

  it("tradução PT entre aspas e frase EN em itálico entre parênteses", () => {
    const message = formatFeedback(
      {
        status: "right",
        feedback_text: sentence,
        feedback_translation: "Eu levanto cedo todo dia.",
        right_answer: "Eu levanto cedo todo dia.",
        user_unknown: false,
        eval_tip_class: "none",
        eval_tip: null,
        answer_language: "en",
      },
      Level.basic,
      { format: QuestionFormat.audio_translation },
    );
    expect(message.text).toMatch(
      / "Eu levanto cedo todo dia\." \(_I get up early every day\._\)$/,
    );
  });
});

describe("formatFeedback image_transcription", () => {
  const evaluation = {
    status: "partial" as const,
    feedback_text: "The scene shows an apartment building.",
    feedback_translation: "A cena mostra um prédio de apartamentos.",
    right_answer: "apartment building",
    user_unknown: false,
    eval_tip_class: "structure" as const,
    eval_tip: null,
    answer_language: "en" as const,
  };

  it("termo solto já escrito pelo usuário não se repete após a abertura", () => {
    const message = formatFeedback(evaluation, Level.intermediate, {
      format: QuestionFormat.image_transcription,
      userAnswer: "Apartment building",
    });
    expect(message.text).not.toContain('"Apartment building".');
    expect(message.text).toContain(
      '"The scene shows an apartment building."',
    );
  });

  it("termo digitado errado continua aparecendo após a abertura", () => {
    const message = formatFeedback(evaluation, Level.intermediate, {
      format: QuestionFormat.image_transcription,
      userAnswer: "Apartmet building",
    });
    expect(message.text).toContain('"Apartment building".');
  });
});
