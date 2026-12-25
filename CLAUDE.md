# CLAUDE.md

## O que e o projeto

**Fluizer** -- agente de pratica continua de ingles via WhatsApp para o mercado brasileiro.
O usuario manda o conteúdo da aula (texto, imagem ou PDF) e recebe perguntas sobre aquele conteudo durante o dia, no WhatsApp.

Fontes de verdade:
- Produto e regras de negocio e do produto: `docs/Product-Brief.md` e `docs/Product-Rules.md`
- Backlog macro: `docs/Product-Backlog.mg`
- Contexto geral: `README.md`

Stack: Next.js 15 App Router, Prisma 7, Supabase/PostgreSQL, TypeScript strict, Vercel.

## Regras de git

- Nunca fazer `git commit` nem `git push`, nem quando a tarefa pedir commits separados. O dev revisa e commita tudo.
- Deixar todas as mudancas no working tree, sem stage, para o dev comparar no VS Code. Arquivo novo fica untracked.
- Quando a tarefa tiver partes independentes, listar no resumo final quais arquivos sao de cada parte, para o dev montar os commits.

## Regras de banco de dados

- Nunca acessar o banco diretamente (psql, db execute, SQL raw)
- Toda mudanca de schema vai em `prisma/schema/*`
- Rodar `npx prisma@7.0.0 migrate dev --name <name>` para aplicar; se for complexo ou arriscado, pedir ao usuario via `!`
- Nunca criar migration SQL manualmente salvo revisao explicita do dev
- Siga o padrão do que já existe, id é ulid, nome camelCase e @map("snake_case")

## Commands

```bash
# Development
npm run dev           # Start dev server (localhost)
npm run dev:open      # Start dev server (all interfaces, 0.0.0.0)

# Build & Production
npm run build         # prisma generate + next build
npm start             # Production server

# Linting
npm run lint          # ESLint via next lint

# Database (use exact prisma version)
npx prisma@7.0.0 migrate dev --name <name>        # Create and apply migration
npx prisma@7.0.0 migrate dev --name <name> --create-only  # Create migration only
npx prisma@7.0.0 migrate deploy                   # Apply migrations in production
npx prisma@7.0.0 migrate reset                    # Reset DB and re-apply all migrations
npx prisma@7.0.0 db seed                          # Seed database
npx prisma@7.0.0 generate                         # Regenerate Prisma client (output: prisma/client/)

# Local queue development
npx @upstash/qstash-cli@latest dev -port=8081
# Set QSTASH_URL=https://127.0.0.1:8081 in local .env
```

```bash
npm test              # Vitest (testes unitarios ao lado do arquivo, *.test.ts)
```

## Estrutura de diretorios

```
src/
  app/            -- Next.js App Router: pages e API routes
    api/
      cron/       -- activity, activity-ttl
      queue/      -- chat-dispatch, chat-compute, process-doc
      webhooks/   -- whatsapp inbound
      users/      -- endpoints de conta
      waitlist/   -- cadastro de lista de espera
      dev/        -- rotas do agente de teste, 404 fora de dev com banco local
  components/     -- ui/ (shadcn), home/ (landing), shared/ (reutilizavel)
  core/           -- logica de dominio pura, zero I/O
  hooks/          -- custom React hooks
  i18n/ + locales/ -- next-intl: pt.json e en.json
  lib/            -- utilitarios puros: prisma.ts (unico ponto de acesso ao Prisma Client e tipos), llm-schemas.ts, prompts.ts, constants.ts
  repo/           -- queries Prisma, sem regra de negocio
  services/       -- orquestracao de negocio
  vendors/        -- clientes de APIs externas (llm, whatsapp, storage)
  content/blog/   -- materias do blog em .mdx (frontmatter validado em src/core/blog.ts)
prisma/schema/    -- schemas por dominio: account.prisma, core.prisma
prisma/client/    -- Prisma Client gerado (gitignored, gerado via prisma generate)
prompts/          -- arquivos .md de prompt por etapa LLM
docs/             -- Product-Brief.md, Product-Rules.md, Product-Backlog.md
```

### Camadas e regras

- `src/core/` nunca importa diretamente de `@prisma/client` ou do client gerado -- tipos Prisma devem vir de `src/lib/prisma.ts`
- `src/core/` nunca importa `prisma` (o singleton client), fetch ou qualquer modulo Next.js
- `src/repo/` nunca contem regra de negocio -- so queries
- Todo acesso ao banco passa por `src/repo/`
- Route handlers sao finos: parse request, chama service, retorna response
- `src/vendors/` encapsula APIs externas; sem logica de negocio

## Padrao de arquitetura

**Inbound WhatsApp (QStash):**
`POST /api/webhooks/whatsapp` -> `POST /api/queue/chat-dispatch` -> `POST /api/queue/chat-compute`
Todas as rotas de fila validam assinatura Upstash.

**Processamento de documento:**
Upload -> `POST /api/queue/process-doc` -> `process-doc-service` -> `llm.vendor.ts` (extracao de vocabulario + geracao de perguntas)

**Nova atividade (modal):** toda atividade nasce em `NewActivityModal` (`src/components/app/new-activity-modal.tsx`, aberta por `useNewActivity().openNewActivity({ mode })` de `NewActivityProvider`), com tres entradas por `NewActivityMode` (`domain` | `list` | `doc`, `src/core/domain-param.ts`) em `NewActivityEntryTabs`; as tres ficam montadas e so a ativa aparece, entao nada se perde ao trocar. O rodape e `NewActivityFooter` (so Nivel; o Foco fica no campo livre de `domain`). O comando `new_activity` (texto, aliases como o botao "Criar atividade") passa pelo chat como qualquer comando; a resposta e uma mensagem de comando (`open_create_activity`), sem balao, que abre a modal (ver "Mensagem de comando" abaixo). O card de `formatCreateActivityPrompt` fica so no convite iniciado pelo sistema. O botao "+ Nova atividade" da sidebar abre a modal direto (`openNewActivity`), sem mensagem; o clipe do composer tambem, em `doc`. **Objetivos** (`new-activity-domain-step.tsx`): dois passos, cards dos 4 objetivos mais "Outros assuntos" com subtitulo (`new-activity-domain-list.tsx`, `app.new_activity.domain_subtitles`), com a opcao Recomendado acima deles (ver "Sugestao no produto") e rolagem se nao couber e as situacoes do objetivo filtradas pelo nivel do rodape (`new-activity-situation-list.tsx`, `listSituations` de `src/core/activity-situations.ts`, seed em `src/content/activity-situations.json`, minimo de 10 por objetivo e nivel garantido em `activity-situations.test.ts`); situacoes e campo livre usam o mesmo voltar no topo (`NewActivityBackHeader`), com o Foco a direita so no campo livre; `?domain=` abre direto nas situacoes. Texto: `POST /api/app/activities` com `source: "text"` -> `prepareTextActivity` (`new-activity-service.ts`: plano, cap, trava, `generateActivityRequest` pulado para situacao pronta nao editada (`isUnchangedSuggestion` -> `isSituationText`), `resolveActivityRequest` de `src/core/activity-request.ts`) e `createTextActivity` em `after()` (subtopicos, `generateFocusContent`, arquiva a anterior so com conteudo pronto, "Tudo pronto!" com imagem e frase do objetivo, primeira pergunta). **Minha lista** (`new-activity-list-step.tsx`, campo `ListInput`): um termo por linha, significado opcional por `" - "` (`parseListLines`, `src/core/list-input.ts`, limites `LIST_*` em `constants.ts`); `POST /api/app/activities/list/validate` -> `validateList` (`list-service.ts`, `generateListValidation`, `prompts/list-validation.md`) devolve aceitos e descartados sem gravar, `ListReview` mostra os dois e a confirmacao faz `POST /api/app/activities` com `source: "list"` -> `prepareListActivity` + `createListActivity` em `after()` (`Doc.source = list`, `raw` por item, `questionLimit` = itens ativos, sem o teto de `MAX_ACTIVITY_QUESTIONS`; falha manda `formatListCreationFailed`, sem botao de repetir porque `lastActivityRequest` e de texto). Item inativo e `ContentItem.isActive === false` (`isContentItemActive`), nao ha exclusao. **Adicionar termos** (so `source: list`): botao na `AppSidebar` (`listActivityIds` do layout) -> `useNewActivity().openAddTerms` -> `AddTermsModal`, `GET`/`POST /api/app/activities/[id]/terms` e `.../terms/validate` -> `addListTerms` (20 por adicao, 50 no total, duplicado descartado, soma ao `questionLimit` e reabre `roundCompleted`). Material: cada arquivo por `POST /api/app/activities/material/extract` (`material-extract-service.ts`, imagem vira `Media` com `messageId` pre-gerado), depois `source: "material"` -> `prepareMaterialActivity` + `mergeDoc` em `after()`. URL: `/app?mode=domain|list|doc&domain=<DomainId>&level=<Level>` (`parseModeParam`, `parseDomainParam`, `parseLevelParam`, `buildAppEntryUrl`, `stripEntryParams`), todos opcionais; `mode` abre a modal sozinha uma vez, `domain` e `level` so pre-selecionam; lidos no `NewActivityProvider`, que descarta os tres (estado + `history.replaceState`) na primeira criacao. Na home, `HomeDomainProvider` guarda a aba do simulador tocada para os `HomeCTA` e para o `SimulatorReplyLink` (link "Responder no app" no lugar do composer do simulador). Mensagem "Tudo pronto!" (`formatDocProcessed`, `src/core/activity-ready.ts`, textos em `app.activity_ready`): a imagem do objetivo e asset estatico em `public/images/activity-ready/<domainId>.webp`, sem `Media`; `FormattedMessage.activityReadyDomain` vira `Message.metadata.activityReadyDomain` e `map-messages.ts` resolve a URL na leitura, servida direto de `public/` em `<img>`, como as demais. Canal WhatsApp manda so o texto. O simulador da home monta a mesma mensagem em `simulator.tsx`. Candidatas: `npx tsx scripts/generate-activity-ready-images.ts`, depois `--pick travel=2 ...`. Falha da geracao manda `formatActivityCreationFailed` com o botao `RETRY_NEW_ACTIVITY_BUTTON_ID`, enviado pelo chat com `buttonId` e tratado por `retryActivityCreation` em `message-service.ts` (pedido em `users.metadata.lastActivityRequest`). Toda modal (Dialog, AlertDialog, Drawer) segue `MODAL_*_CLASS` de `src/components/ui/dialog.tsx` (centralizada, `rounded-modal`); `DialogContent` com `isFullScreenOnMobile` vira tela cheia abaixo de `sm` (hoje `NewActivityModal` e `AddTermsModal`); ver "Escala de UI".

**Mensagem de comando (servidor controla o front):** `sendCommand({ userId, command })` (`message-sender-service.ts`) grava `Message` com `intent: "client_command"`, `content: ""` e `metadata.command = { action, payload, replyTo }` (tipos em `src/types/client-command.ts`, parse em `src/core/client-command.ts`). Nao passa pelo canal; chega pelo trigger do Realtime. No front, `Message.command` nunca vira balao e `LiveThreadClient` executa o handler da action so quando `consumeSentInSession(replyTo)` (`src/lib/session-sent-messages.ts`) confirma um envio desta aba. Nova action: tipo em `ClientCommandPayloads`, schema em `PAYLOAD_SCHEMAS`, handler no mapa do `LiveThreadClient`. Actions hoje: `open_create_activity`, `open_support` e `open_level` (todas enviadas por `sendOpenCommand` em `message-service.ts`). Onboarding termina com `formatCreateActivityPrompt`, sem pergunta de nivel. Ver Product-Rules Secao 15.

**Blog:** `/blog` e `/blog/[slug]` (`src/app/blog/`), MDX via `@next/mdx` + `remark-mdx-frontmatter` (`next.config.ts`, `src/mdx-components.tsx`). Nova materia: arquivo em `src/content/blog/<slug>.mdx` + slug em `BLOG_POST_ORDER` (`src/core/blog.ts`, lista publicada e ordem da "Proxima leitura"). Frontmatter: `domain` opcional (sem ele o `BlogCta` leva ao `/app` normal) e `updated` opcional ("Atualizado em" na pagina, `dateModified` no JSON-LD e `lastModified` no sitemap via `getBlogModifiedDate`). Componentes no MDX: `BlogCta` (`domain={frontmatter.domain}`, `variant` `inline`/`button`), `BlogFaq` (`items={frontmatter.faq}`, mesma fonte do JSON-LD), `BlogFigure` e `BlogPractice` (`slug={frontmatter.slug}`: conversa de exemplo com os baloes reais do chat, dados em `src/content/blog/practice-examples.ts`, montada por `buildPracticeTurnMessages` de `src/components/chat/practice-turn.ts`, o mesmo do simulador da home; audio de feedback em `public/audio/blog/<slug>.ogg` via `npx tsx scripts/generate-blog-practice-audio.ts`, com a velocidade do `level` do exemplo; opcoes ja respondidas e imagem via `buildPracticeQuestionMessage`, a imagem gerada em `public/blog/<slug>/pratica.webp` por `npx tsx scripts/generate-blog-practice-images.ts`). Imagens em `public/blog/<slug>/`. Sitemap e `llms.txt` leem `listBlogPosts`.

**Continuar (`AUTO_QUESTION_ENABLED`, `constants.ts`):** `false` e o modo novo, `true` volta o envio automatico; a constante muda so o gatilho em `message-service.ts`, e o comentario dela lista o que rever. Estado sem gravar nada: `findPracticeActions` (`practice-pill-service.ts`) olha atividade ativa, pergunta pendente e `findLastStudyMessage`, e devolve `{ questionId, rating, canContinue }` dentro do `PracticePillState` (rota `/api/app/practice-state`, atualizada a cada mensagem do bot e no fim do turno; `isTurnInProgress` esconde durante a sequencia). `PracticeActionsRow` fica no fim do `ChatThread`. Toque: `POST /api/app/practice/continue` -> `handleIncomingMessage` com `CONTINUE_PRACTICE_BUTTON_ID` -> `continuePractice` -> `handleIntensiveNextQuestion`, sem bolha do usuario. `/praticar` e `/continuar` (mesmo intent `practice_now`) caem no mesmo `continuePractice`. Ver Product-Rules Secao 8.5.

**Avaliacao da pergunta:** `QuestionRatingModal` -> `POST /api/app/practice/rating` -> `rateQuestion` (`question-rating-service.ts`), que valida com `findPracticeActions` e grava com `saveQuestionRating`, sem tocar em status, score, contadores ou SM-2. O voto tambem vai em `Message.metadata.questionRating` da ultima mensagem do feedback (`PracticeActions.messageId`), na mesma transacao; `reopenQuestion` acrescenta o `snapshotId` na mensagem antiga, e o `UPDATE` do Realtime so mescla mensagem ja carregada no `LiveThreadClient`, nunca insere. `map-messages.ts` le com `readQuestionRating` e `QuestionRatingBadge` mostra embaixo da mensagem depois do Continuar; com janela de duvida, like/dislike e o voto ficam depois dela (`findThreadEndIds`, `src/core/doubt.ts`, usado no `LiveThreadClient`), sem mudar onde o voto e gravado. Motivos em `QuestionRatingKind` e `DISLIKE_KINDS`; `shouldRegenerateQuestion` (`src/core/question-rating.ts`) liga `regenerate` em todos menos `too_easy`/`too_hard`; o voto so liga a marca, nunca grava `false`. Ver Product-Rules Secao 8.6. Nao usar "feedback" nem "report" em nomes desta feature.

**Duvida:** aguardando Continuar (`PracticeActions.canContinue`), texto livre em `handleIncomingMessage` vira duvida (intent `DOUBT_USER_INTENT`), nunca avaliacao; com pergunta pendente, texto e sempre resposta. Thread = `Message.parentId` apontando para `PracticeActions.messageId` (grava via `sendAndSaveMessage`/`saveUserMsg` com `parentId`), recuada no `MessageBubble`. Botao "Tirar duvida" no `PracticeActionsRow` -> `POST /api/app/practice/doubt` -> `OPEN_DOUBT_BUTTON_ID` -> `openDoubtThread` (texto fixo `formatDoubtIntro`, sem LLM); `isDoubtOpen` (`hasThreadMessages`) esconde o botao e liga o placeholder. Resposta: `answerDoubt` (`doubt-service.ts`) -> `generateDoubtAnswer` com contexto de `buildDoubtContext` (`src/core/doubt.ts`). Teto `DOUBT_THREAD_MAX` por thread e `DOUBT_DAILY_MAX` por dia (`DailyUsage.doubtCount`), `resolveDoubtBudget`; so explicacao enviada consome. Atualiza `lastInteractionAt`, nunca SM-2, status ou limite de pratica. Intents em `src/core/doubt.ts`. Ver Product-Rules Secao 8.7.

**Regeneracao:** `reopenForSending` (`activity-cron.service.ts`) roda antes de enviar em `sendIntensiveQuestion` e `sendCadenceQuestion`. Com `needsNewContent` (`src/core/question-regeneration.ts`: `regenerate`, que marca so problema real, ou `status` `right`, que troca o formato), gera fora da transacao por `buildRegeneratedContent` (reusa `buildQuestionData`, mesmo termo, formato diferente) e passa `newContent` para `reopenQuestion`, que arquiva e regrava com `tx` (`rewriteQuestionContent`). Falha nao escreve nada, mantem `regenerate` e segue com outra elegivel ou a mesma, uma tentativa so. Avaliacao tambem liga `regenerate`: `image_mismatch` (imagem) e `question_mismatch` (formatos de texto, `textAnswerEvaluationSchema`, enunciado que aceita parte do termo, gravado por `applyQuestionMismatch`); `clearContentMetadata` limpa as marcas e a escuta (`audioPlayedCount`) na regravacao. Ver Product-Rules Secao 2 e 6.

**Comandos:** todo comando comeca com `/` (`resolveCommand`); sem barra e texto comum e voz nunca e comando. Botoes do chat enviam `/` + rotulo.

**Marcos de progresso:** tres avisos fixos sem LLM (`app.progress_milestone` no pt.json). Metades por `resolveHalfMilestone` (`src/core/activity-progress.ts`): o count chega exatamente a `Math.ceil(questionLimit / 2)` e `questionLimit > PROGRESS_HALF_MIN_TOTAL`, sem flag de envio. Rodada 1 conta `attemptCount > 0` (`countAnsweredQuestions`); revisao conta `Question.reviewedAt`, gravado na primeira resposta do item com `roundCompleted` (`countReviewedQuestions`); `resolveProgressRound` decide se a resposta e base. `resolveAnswerMilestone` (`activity-progress-service.ts`) roda depois do `updateQuestion` da avaliacao, so decide o marco, e `handleAnswerMilestone` envia a mensagem e agenda o agregado com `after()`; sai em `message-service.ts` logo depois do "Revisao em dia", nos quatro ramos. Fim da rodada: `completeRoundZero` manda `formatFirstRoundEnd` depois do resumo so quando `Activity.completedAt` e nulo, e grava ele. Imagem estatica como no "Tudo pronto!": `FormattedMessage.progressMilestone` -> `Message.metadata.progressMilestone` -> `readStaticImage` em `map-messages.ts`, arquivo em `public/images/progress/<marco>.webp` (1280x640); candidatas por `npx tsx scripts/generate-progress-images.ts`, depois `--pick first_round_half=2 review_half=1`. Ver Product-Rules Secao 2.

**Nota da pergunta:** `computeQuestionScore` (`src/lib/activity-score.ts`) usa so o status atual mais os bonus, nunca a soma das tentativas (contadores em `metadata` sao historico). Pesos em `DEFAULT_SCORE_WEIGHTS`, sobrescritos pela env `QUESTION_SCORE_WEIGHTS` (JSON parcial). Ponto de escuta por `recordQuestionAudioPlayed` (`questionAudioMediaId ?? feedbackAudioMediaId`), concedido sem audio. Mudou peso: rodar `scripts/recalculate-question-scores.sql`. Ver Product-Rules Secao 6.3.

**Agregado da atividade:** `Activity.learningData`, com tres chaves: `aggregates` (o que o codigo contou, aqui), `diagnosis` (a leitura do modelo, item seguinte) e `suggestion` (o que fazer a seguir); a coluna `Activity.summary` e outra coisa, o texto do usuario. Fica fora de toda leitura pelo `omit` global de `src/lib/prisma.ts`: ler so com `select` explicito. `aggregateActivity` (`src/core/activity-aggregates.ts`, pura) agrega por tentativa (snapshots + resposta atual), com `partial` separado de `wrong`; mudou a regra, subir `ACTIVITY_AGGREGATES_VERSION`. `closeActivityAggregates` (`activity-summary-service.ts`) grava a nota e depois o agregado, chamado por `tryCloseActivityAggregates` em `completeRoundZero` (no turno do feedback da ultima pergunta da rodada, sem esperar o Continuar) e `archiveOrCancelActivity`; avaliacao negativa da pergunta que fechou a rodada (`answeredAt <= completedAt`) refaz o fechamento em `rateQuestion`. Na metade das rodadas, `trySaveMilestoneAggregates` grava o mesmo `aggregates` (nunca IA) se `coverage.validQuestions` atingir `MIN_VALID_QUESTIONS_FOR_MILESTONE`. `isPartial` = primeira rodada nunca fechou. Todo corte de quantidade desta feature usa pergunta respondida valida (`countValidQuestions`, sobre `isValidAttempt`), nunca tentativa, com as constantes ao lado dela. Duvida sai marcada por defeito em qualquer tentativa da pergunta; `alternative_right` nao marca. Conferir: `GET /api/dev/activity-summary?activityId=` (so le, qualquer conta do banco local) ou `POST` (grava nota, agregado e resumo, tambem em qualquer conta do banco local). Ver Technical-Decisions.

**Resumo da atividade (chamada 1):** `learningData.diagnosis` (gravado por `saveActivitySummary`; os nomes da chamada seguem `summary`), leitura do agregado por modelo barato (`generateActivitySummary`, `MODEL_ACTIVITY_SUMMARY`, stage `activity-summary`, fora do `PROVIDER_STANDARD`). `tryCloseActivityAggregates` grava o agregado e agenda o resumo com `after()`, so nos dois fechamentos, nunca na metade; sem pergunta valida nao chama, e falha mantem o resumo anterior. `src/core/activity-summary.ts` (pura): `buildActivitySummaryInput` monta uma linha por pergunta com as tentativas validas dentro e a resposta literal, sem feedback, traducao nem enunciado; `resolveActivitySummary` troca numero de linha (`reviewLines` na saida crua) por `{ line, contentItemId, term }` (`reviewTerms` no gravado; `line` so para depurar), aplica os tetos `SUMMARY_MAX_*` (repetidos no prompt) e calcula `confidence` em codigo (`MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`). Habilidade vem de `SKILL_BY_FORMAT`: formato novo entra ali. Linha em gap sai de `strengths` (em toda habilidade com `unknown_term`, nas outras so na habilidade da tentativa errada ou parcial), devolvida em `divergences` e logada; cada termo de gap traz `classSource` (`evaluation`, `inferred` ou `null` em `undetermined`), calculado em codigo. Saida so com enums, nunca texto livre. Mudou prompt, entrada ou saida: subir `ACTIVITY_SUMMARY_VERSION`. Calibrar: `POST /api/dev/activity-summary` com `{ activityId, dryRun: true }` (qualquer conta do banco local, nao grava na atividade, mas chama o modelo e registra `LlmLog`/`LlmUsage`). Ver Technical-Decisions.

**Sugestao da proxima atividade (chamada 2):** `learningData.suggestion`, sob demanda, nunca no fechamento: `getActivitySuggestion` (`activity-suggestion-service.ts`) devolve a gravada se `isSuggestionCurrent` (mesma `ACTIVITY_SUGGESTION_VERSION` e `diagnosisGeneratedAt` igual a `diagnosis.generatedAt`), senao gera e grava, marcando `Activity.suggestionReadyAt`; qualquer falha devolve `null` e nada e gravado. Piso: `diagnosis` gravado e `validQuestions >= MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`. Dois tipos por `kind`: `topic` (Doc `generated`: `domainKey`, `topicMode` `continue`/`new_topic`, `topic`, `subtopics`, `subtopic`, `focusKeys`, `model`) e `source` (lista e material: `docId`, sem modelo). Os dois levam `level` (o do usuario, nunca mudado aqui) e `reseedTerms` (`activityId`, `contentItemId`, `term`, `avoidFormats` de `aggregates.lexical`, aplicado na criacao). `src/core/activity-suggestion.ts` (pura): lista do que foi praticado no objetivo sem janela (`buildPracticedTopics`, `normalizeTopic`), `listRemainingSubtopics`, `countTopicStreak` e `isTopicChangeRequired` (subtopicos acabaram ou 2 seguidas no assunto), `findBlockedFocusKeys` (foco em 2 seguidas, menos `vocabulary`), eixos por habilidade e classe com `practiced` explicito (`buildAxes`), candidatos de reforco dos 3 resumos (`buildReseedCandidates`, teto `resolveReseedCap`: minoria e no maximo 5). O modelo (`generateActivitySuggestion`, stage `activity-suggestion`, `prompts/activity-suggestion.md`, timeout proprio) devolve so `topicMode`, `topic`, `focusKeys` e `reseedIndexes`; `resolveTopicSuggestion` aplica as travas e recusa (`SuggestionRejection`) o que nao conserta. Assunto novo passa por `generateTopicValidation` (moderacao + subtopicos gravados). Mudou prompt, entrada, saida ou trava: subir `ACTIVITY_SUGGESTION_VERSION`. Calibrar: `POST /api/dev/activity-suggestion` com `{ activityId, dryRun: true }` (gera sem gravar, ignora a gravada) ou sem `dryRun` (regra do produto, grava). Ver Technical-Decisions.

**Sugestao no produto (Recomendado e card):** `purpose` `advance` (modelo) ou `reinforce` (`buildReinforceSuggestion`, so codigo, teto `SUGGESTION_MAX_REINFORCE_STREAK` por `GeneratedDocMetadata.suggestionPurpose`). Sem `diagnosis` e com `aggregates` (metade da rodada), `ensureDiagnosis` roda a chamada 1 sob demanda. Candidatos de reforco incluem os itens respondidos sem revisao (`findUnreviewedAnsweredQuestions` -> `toUnreviewedItems`). Modal: `GET /api/app/activities/recommendation` -> `getActivityRecommendation` (gera para a mais recente, devolve a mais recente com `suggestionReadyAt` e sem `suggestionUsedAt`, revalida com `revalidateTopicSuggestion`; reprovada marca usada), `NewActivityRecommendation` + `useActivityRecommendation` (`new-activity-recommendation.tsx`, timeout no cliente, some em qualquer falha) acima dos cards; criar e `POST /api/app/activities` com `source: "suggestion"` -> `prepareSuggestedActivity` + `createSuggestedActivity` (`suggested-activity-service.ts`; `unavailable` esconde a opcao). Card: `maybeSendActivitySuggestion` na segunda rodada completa -> `resolveFeedbackOffer` (sem modelo; `title` so da sugestao gravada e atual com o mesmo `purpose`, por `readSuggestionTitle`, o mesmo do Recomendado) -> `formatActivitySuggestion(card)` (`plain`, `advance`, `reinforce`; textos em `app.suggestion_card`), com a imagem fixa `progressMilestone: "activity_suggestion"` (`public/images/progress/activity_suggestion.webp`, gerada por `scripts/generate-progress-images.ts`) e `interactive.isCallToAction` (primeiro botao em destaque, os demais como link, `InteractiveButtonList`); sem Continuar dentro, e o `PracticeActionsRow` fica `secondary` enquanto o card (`isSuggestionCard`) for a ultima mensagem. "Comecar" e o botao `suggestion_advance:<id>`/`suggestion_reinforce:<id>` (`src/core/suggestion-button.ts`) tratado por `startSuggestedActivity` em `message-service.ts`, falha abre `open_create_activity`; "Escolher outra" (e o "Comecar" do `plain`) envia `/` + rotulo, alias de `new_activity`. Linha do porque so no Recomendado: `src/core/suggestion-reason.ts` (`resolveSuggestionReason`), textos em `app.suggestion_reason`. Criacao: `SuggestedCreation` em `generateAndCreateActivity` (pula a moderacao), `mixReseedItems` (texto, espalha e corta em 25) ou `copyItemsWithReseedFirst` (lista e material, Doc novo); `ContentItem.avoidFormats` vira `termFormats` da primeira pergunta; `Activity.sourceActivityId` aponta a origem, que ganha `suggestionUsedAt`. Ver Product-Rules Secoes 2, 6.3 e 15.

**Agente de teste e2e:** `/e2e-practice` aciona `e2e-practice-tester` (`.claude/agents/`), so sob demanda; instrucoes no `README.md`. Rotas `/api/dev/*` (`dev-test-service.ts`) sempre comecam por `assertDevRequest` (`src/lib/dev-guard.ts`: nao producao, banco local, conta alvo na faixa falsa), senao 404. Conta de teste = telefone com `AUTH_FAKE_PHONE_PREFIX` (`src/core/fake-phone.ts`, `isTestPhone`), codigo fixo `123456`, sem envio real pelo WhatsApp e fora do lembrete diario e do relatorio de usuarios. Mudou regra de nota, SM-2 ou limite: atualizar os criterios em `.claude/agents/e2e-practice-tester.md`.

**Cadencia de pratica:**
Vercel Cron bate em `/api/cron/activity` a cada intervalo; `activity-cron.service` envia a proxima pergunta pendente via WhatsApp.

**Auth:** sessao propria em JWT (`fz_session`, `src/core/session-token.ts`), gravada so por `setSessionCookie`/`writeSessionCookies`. Login por codigo no WhatsApp (`/api/auth/otp/*`, `wa_token` em `/api/auth/wa-login`) e com Google (`/api/auth/google/start` e `/callback`, `google-login-service.ts`, `google-oauth.vendor.ts` com `google-auth-library`; conta achada por `users.email`, so e-mail verificado, em minusculas; sem ID do provedor). O callback redireciona para `/login/google`, que dispara `sign_up`/`login` no GTM. Navegador embutido: `src/core/embedded-browser.ts`, checado so no clique do Google. O NextAuth em `src/auth.ts` nao esta em uso. API routes usam validacao por API key.

**Numero em conta sem telefone:** `PhoneConfirmModal` (`src/components/shared/phone-confirm-modal.tsx`, titulo/subtitulo de quem abre, `onConfirmed`) reusa `PhoneStep`/`CodeStep` e `otp-client.ts` do login; o codigo sai por `/api/auth/otp/request` e a confirmacao vai em `POST /api/app/account/phone` (`confirmAccountPhone`, `account-phone-service.ts`), que usa `consumeOtp` (`otp-service.ts`, mesma validacao do `verifyOtp`) e grava o numero na conta logada sem mexer na sessao; numero de outra conta vira `PhoneTakenError`. `ReminderFlowProvider` (`useReminderFlow().openReminder()`) abre o modal de numero antes do `AddToCalendarModal` quando a conta nao tem telefone; o `secondaryAction` "Prefiro receber por e-mail" abre o lembrete com `channel="email"`. Envio do lembrete (`daily-reminder-cron.service.ts`): com telefone, template Meta; sem, e-mail `email-templates/pt/reminder.hbs` (`EmailTemplates.REMINDER`, textos em `formatEngagementReminderEmail`) com link de `getOrCreateWaLoginUrl(userId, { email })`, `Notification.targetChannel = "email"`. O `wa_token` carrega `UserIdentity` (telefone ou e-mail), resolvido por `findUserByIdentity`. Abertura automatica: `LiveThreadClient` 3s depois da mensagem `guide_after_first_feedback`, uma vez, registrada em `users.metadata.phonePromptedAt` (`/api/app/account/phone-prompt`, `hasPhonePrompted`). Ver Product-Rules Secao 11.3.3.

**i18n:** next-intl PT-BR e EN-US. Strings de UI vao em `src/locales/pt.json` e `en.json`.

**Planos:** `User.planCode` (trial/pro) e `User.planStatus` controlam acesso. Trial = mesmas features do Pro com `planExpiresAt`. Ver limites em `src/lib/constants.ts`.

**Forms:** React Hook Form + Zod. Usar `safeCall()` de `src/lib/utils.ts` para chamadas async que retornam `[result, error]`.

## Data models

| Model          | Proposito                                                                             |
| -------------- | --------------------------------------------------------------------------------------|
| `User`         | Conta e identidade; `phone` (unico, formato `normalizePhoneToWaId`), `email` (unico, minusculas), pelo menos um dos dois (CHECK no banco), `planCode`, `planStatus`, `planExpiresAt` |
| `Subscription` | Pagamento (1:N com User, mais recente = atual); nunca lido para liberar acesso, que fica no `User` |
| `Doc`          | Material enviado; `rawContent`, `contentData` (lista de `ContentItem`, `src/core/content-data.ts`; `content` e texto legado sem leitura, sai no proximo deploy), `docType`, `level`, `status` |
| `Question`     | Pergunta gerada, so o estado atual; `contentItemId` (item de `Doc.contentData`, sem FK), `questionFormat`, `answerKeys`, `questionOptions`, `status`, `revisionCount`, `answeredAt`, `reviewedAt` (primeira resposta do item na revisao, marcos de progresso), `ratedAt`, `rating` (true like, false dislike, null sem avaliacao), `ratingKind`, `ratingNote`, `regenerate` |
| `QuestionSnapshot` | Tentativa encerrada de uma `Question`, gravada por `reopenQuestion` no reenvio; `questionId`, `userId`, `activityId`, `answeredAt`, `questionFormat`, `status`, `rating`, `snapshotData` (linha inteira da epoca, com `ratedAt`, `ratingKind` e `ratingNote`) |
| `Activity`     | Sessao de pratica por `[userId, docId, date]`; `nextMessageAt`, cadencia; `completedAt` = primeiro fechamento da primeira rodada; `learningData` = agregado, diagnostico e sugestao (omitido por padrao); `suggestionReadyAt` (sugestao gravada ou regravada), `suggestionUsedAt` (atividade criada dela, ou sugestao reprovada no uso) e `sourceActivityId` (atividade de onde veio a sugestao que criou esta) |
| `WeeklyReport` | Relatorio semanal enviado aos domingos                                                |
| `Message`      | Historico de mensagens WhatsApp; ligado a `Activity`; `parentId` liga mensagem de thread (duvida) a mensagem de origem |
| `LlmUsage`     | Contabilidade de tokens por chamada (provider, model, tipo de uso)                    |
| `LlmLog`       | Payload completo de cada chamada LLM (input, output, durationMs, success, error)      |
| `Waitlist`     | Lista de espera; `email`, `status` (pending/invited/active)                           |

## Sistema de formatos de pergunta

Formatos validos (`QuestionFormat` enum): `gap_fill`, `recall`, `recall_inverted`, `scenario`, `choice`, `image_recognition`, `audio_transcription`, `audio_translation`, `image_transcription`, `word_order`, `audio_word_order`, `audio_choice`, `open_text`, `open_question`.

Cada formato tem um arquivo de exemplo em `prompts/examples/<format>.md` com blocos por nivel (`## BASIC`, `## INTERMEDIATE`, `## ADVANCED`) e secao (`### question`, `### feedback`).

**Formatos por nivel e troca no acerto:** o nivel so tira formatos do sorteio (`EXCLUDED_FORMATS_BY_LEVEL`, `constants.ts`: basico sem `audio_transcription`/`audio_translation`); a dificuldade vem do bloco do nivel no prompt. No acerto (`shouldChangeFormat`, pelo `status`, sem ligar `regenerate`) a volta do termo sai num formato que ele ainda nao teve (`termFormats` = formato atual + `findQuestionSnapshotFormats`, montado por `loadTermFormats` em `activity-cron.service.ts`); erro e parcial reenviam a mesma pergunta sem LLM. Nao existe mais tier (`currentTier` saiu do schema). Ver Product-Rules Secoes 4 e 5.

Selecao de formato ativa hoje: `pickNextFormat()` em `src/core/question-format-picker.ts`, que parte dos formatos do nivel, tira os que o termo ja teve e a familia do formato anterior (cada restricao cede se esvaziar o grupo, `withoutUnlessEmpty`) e depois rotaciona os 12 formatos de vocabulario (`gap_fill`, `recall`, `recall_inverted`, `scenario`, `choice`, `image_recognition`, `image_transcription`, `audio_choice`, `audio_transcription`, `audio_translation`, `word_order`, `audio_word_order`) de forma balanceada: sorteia so entre os formatos permitidos menos usados na atividade (`countQuestionFormatsByActivity` somado a `Activity.metadata.formatFallbacks` via `mergeFormatCounts`). Formato de midia que cai em fallback conta como aparicao (`incrementActivityFormatFallback`), entao nao e empurrado de novo. Na regeneracao, o formato anterior e o da ultima pergunta enviada da atividade (`loadLastFormat`). Os dois formatos de imagem (`IMAGE_QUESTION_FORMATS`) so entram quando o sorteio de `IMAGE_QUESTION_ROLLOUT_FRACTION` permite; `image_recognition` nunca sai logo antes ou logo depois de `choice` (`audio_choice` fica fora dessa familia, na de audio). Formatos de audio (`AUDIO_QUESTION_FORMATS` mais `audio_word_order`, a `AUDIO_FAMILY` do picker) so entram quando o sorteio de `AUDIO_QUESTION_ROLLOUT_FRACTION` permite e nunca saem dois em sequencia. Falha de midia (imagem ou audio) ou de montar a frase (`WORD_ORDER_FORMATS`) re-sorteia com as duas familias e o montar a frase desligados (`canUseWordOrder`). `open_text`/`open_question` existem no enum mas nao tem call site ativo (eram usados por `text`/`exercise`, que nao existem mais como tipo de conteudo, ver Product-Rules.md Secao 3).

Funcoes em `src/core/format-loader.ts`:
- `getQuestionExamples(formats, level)` -- string formatada com exemplos de pergunta por formato
- `getFeedbackExamples(formats, level)` -- string formatada com exemplos de feedback por formato
- `validateGeneratedQuestion(question)` -- filtra perguntas invalidas por sourceItem

O LLM decide o formato de cada pergunta no JSON de saida. O codigo nao faz rotacao manual do texto da pergunta, so decide qual formato pedir (`pickNextFormat`).

**image_recognition:** a geracao devolve `imageable` e `questionImageDescription`; a imagem sai de `src/vendors/image.vendor.ts` (`gpt-image-2.5-flare`) via `src/services/question-image-service.ts`, salva em `question-image/<mediaId>.jpg` (JPEG comprimido, landscape 1536x1024 por padrao ou `square` via parametro `orientation`; largura/altura em `Media.metadata`; Media `image`, removida pela limpeza de imagens apos 90 dias). Falha ou `imageable: false` cai para outro formato em `buildQuestionData` (`activity-cron.service.ts`). `buildImageQuestion` sorteia o enunciado (`pickImageRecognitionPrompt`) e salva em `Question.question`; `formatQuestion` monta `text` + `imageMediaId` + `interactive` (pergunta antiga, salva com `question` vazio, sorteia na hora). O estilo visual fixo (foto realista) fica em `prompts/question-image.md`, anexado a descricao pelo `image.vendor`, seguido do adendo de composicao da orientacao ("Wide landscape composition, subject centered."); a descricao gerada fala so da cena, com o termo no ambiente real onde aparece.

**Feedback das perguntas de imagem:** nos dois formatos, `generateAnswerEvaluation` recebe `imageContext` (`questionImageDescription`, `term` e `meaning`), que entra no prompt do usuario como "Cena da imagem" e "Item de origem". A frase descreve a cena; o resto do item entra so quando couber nela. As regras ficam nos blocos de exemplo de cada formato e em `answer-evaluation-image.md`, nunca em prompt compartilhado.

**Alvo das perguntas de imagem:** nos dois formatos, `answerKeys[0]` e o nucleo visual do item ("I am tired" -> "tired"), nao o item inteiro; `term` segue o item original. A geracao devolve `imageableReason`, que entra no motivo do fallback `not_imageable`.

**image_transcription:** mesma geracao e imagem do `image_recognition` (`buildImageQuestion` em `activity-cron.service.ts`), mas `question` traz a pergunta guia (PT no basico, EN do intermediario para cima), `answerKeys` traz o termo e equivalentes e nao ha opcoes; `formatQuestion` devolve `text` com a instrucao sorteada (`pickImageTranscriptionPrompt`: PT pedindo resposta em ingles no basico, EN pedindo frase completa no resto) + `": "` + a guia com inicial minuscula, mais `imageMediaId`, sem `interactive`. A avaliacao usa `prompts/answer-evaluation-image.md` (regras de dica e traducao compartilhadas em `prompts/answer-evaluation-tip.md`, injetadas por `{tip}`) e recebe a imagem em bytes (`loadQuestionImageForEval`, via `downloadFile`, com `imageDetail: "low"`); URL nao serve porque o provider a baixaria do lado dele e nao alcanca o storage local. A descricao da cena e cotidiana e neutra (regra nos blocos de exemplo), porque o gerador recusa cenas sensiveis com `moderation_blocked`; o fallback loga o codigo do erro e a descricao. Status pelo termo e pelo resto da frase: termo certo com qualquer erro na frase e partial em qualquer nivel, com a frase corrigida no `feedback_text` e a explicacao so no `eval_tip` (sem `feedback_note`, removido); no basico termo solto e right. Salvo imagem ou pergunta ambigua (`image_mismatch` olha as duas juntas, inclusive pergunta que aceita parte do termo): com `image_mismatch` e resposta que nomeia certo o que a imagem mostra, right com dica `alternative` apresentando o termo esperado (por isso o formato esta em `EVAL_TIP_ALTERNATIVE_FORMATS`). Termo que so e deduzido da cena (filme na TV) ou pergunta guia que aceita parte do termo e `imageable: false`. `image_mismatch` grava `imageMismatch`/`imageMismatchReason` em `Question.metadata` via `applyImageMismatch`, que nunca desliga a flag, e liga `regenerate` para a pergunta ser trocada no proximo envio.

**audio_transcription / audio_translation:** a geracao devolve `question: ""` e `questionAudioText` (a frase); `buildAudioQuestion` (`activity-cron.service.ts`) gera o audio via `storeQuestionAudio` (`src/services/question-audio-service.ts`, m4a em `question-audio/<mediaId>.m4a`, frase em `Media.mediaTranscription`), grava a frase em `Question.question`, na transcricao forca `answerKeys = [frase]` (na traducao, `answerKeys` sao as referencias em PT geradas) e preenche `questionAudioMediaId`. `formatQuestion` devolve so a instrucao em `text` + `audioMediaId` (a frase nunca vai na mensagem). Transcricao: status decidido pelo LLM com regra estrita no bloco `prompts/examples/audio_transcription.md`, `feedback_text` sempre limpo, sem diff (`cleanAudioFeedbackText` remove marcacao residual); a dica explica um erro especifico, nunca a frase corrigida. Traducao: avaliacao semantica (`prompts/examples/audio_translation.md`). Feedback montado em codigo por `formatAudioFeedback` numa linha: transcricao `"feedback_text" (_feedback_translation_)`, traducao `"feedback_translation" (_feedback_text_)`. Nos dois: sem audio de feedback. Velocidade da voz por nivel: `getTtsPace` (`src/core/tts-pace.ts`) devolve `slow` no basico e `normal` no resto, cada um com instrucao de ritmo propria em `tts.vendor.ts` (`normal` = calmo e constante, sem ela o modelo oscila); nunca usar o parametro `speed`, que deixa a voz robotica, passado ao `generateSpeech` na pergunta de escuta e no audio de feedback. Na transcricao nota de voz nao avalia (`formatAudioQuestionNeedsText`); na traducao vale responder por voz. Na web, audio de bot com intent `practice_question` vira `audioKind: "question"` (instrucao em cima, sem "Ver tradução"). So o audio com intent `practice_feedback` conta para o eixo Escuta; o ponto de escuta da nota usa o audio da pergunta ou, sem ele, o do feedback.

**Resposta por voz (web):** o composer troca o enviar pelo microfone com o campo vazio (`useVoiceRecorder`, `RecordingBar`, `MicPermissionDialog`); limite em `VOICE_MAX_SEC`/`VOICE_WARN_SEC`/`VOICE_MIN_MS` (`constants.ts`). Formato escolhido por `pickRecorderMimeType` (`src/lib/voice-recording.ts`): Ogg/Opus direto, WebM/Opus remuxado para Ogg no cliente (`remuxWebmToOgg`, `src/lib/webm-to-ogg.ts`, Mediabunny carregado sob demanda) ou AAC salvo como m4a. Upload pela rota `POST /api/app/messages/upload` com `mediaType: "audio"` (`storeVoiceNote`); depois da resposta, `processVoiceNote` (`voice-note-service.ts`) transcreve (Whisper), cria a `Media` com `parentType: message` e chama `handleIncomingMessage` com `isVoiceNote`, `messageId` e `mediaId`. A partir dai e o mesmo caminho da resposta digitada; `linkAnswerAudio` liga a `Media` em `Question.answerAudioMediaId`. Audio abaixo de `VOICE_MIN_MS` (`isVoiceNoteTooShort`) nem vai ao Whisper; transcricao sem letra, com outro alfabeto ou alucinacao conhecida (`isUnusableTranscription`, `src/core/voice-note.ts`) responde `formatVoiceNoteInaudible` sem avaliar. Idioma: `transcribeAudio` devolve `language` (`en`, `pt` ou `other`) e `avgLogprob`; com idioma diferente do esperado, inclusive `other` (`getExpectedAnswerLanguage`, `src/core/answer-language.ts`, mapa `ANSWER_LANGUAGE_BY_FORMAT`), `processVoiceNote` refaz forcando o esperado e `resolveVoiceLanguage` decide (detalhes em `Media.metadata.languageCheck`). **Validacao de idioma:** depois da avaliacao, `shouldBlockAnswerLanguage` junta `input.isVoiceLanguageMismatch` e `answer_language` do LLM (`en`/`pt`/`other`/`unclear`, `isAnswerLanguageMismatch`) e chama `blockAnswerLanguage` (`message-service.ts`); desconhecimento ("nao sei", "sei la", `user_unknown` ou `isUnknownAnswerText`) nunca bloqueia, e avaliado como erro. Bloqueio: `formatAnswerLanguageMismatch`, nada avaliado; teto `ANSWER_LANGUAGE_MAX_BLOCKS` em `Question.metadata.languageBlockCount`, zerado na avaliacao. Barras de onda: `WaveformBars` (players e gravacao). AudioContext unico: `src/lib/shared-audio-context.ts`. Ver Product-Rules Secao 2 (Resposta por voz).

**Cabecalho de formato (web):** `formatQuestion` acrescenta `questionFormat` ao `FormattedMessage`, `sendAndSaveMessage` grava em `Message.metadata.questionFormat` e `map-messages.ts` le so na pergunta. Icone e `hasHint` por formato numa tabela unica em `src/components/chat/question-format-header.tsx` (quadrado de cantos arredondados `rounded-control`, nunca circulo, `h/w-chat-avatar`, sempre do mesmo tamanho); rotulo e linha de apoio em `app.chat.question_format`. `formatQuestion` tambem devolve `questionBody` (gap fill sem "Complete:", guia da transcricao de imagem, `""` nos audios), gravado em `Message.metadata.questionBody`: a web desenha ele no lugar do `text`, que segue completo para WhatsApp e historico (nunca remover o enunciado deterministico, ver Technical-Decisions). Sem `questionBody`, `text` completo. Horario depois das opcoes em `isOptionList`. Pergunta antiga fica sem cabecalho. Simulador e blog passam `format` em `PracticeQuestionSpec`. Ver Product-Rules Secao 19.

**word_order (montar a frase):** A frase sai da geracao que ja roda (`buildWordOrderQuestion` em `activity-cron.service.ts`, bloco `prompts/examples/word_order.md`): `question` e a frase em PT, `answerKeys = [frase EN]`, `questionOptions` sao as pecas embaralhadas uma vez (`shuffleWordOrderPieces`, `src/core/word-order.ts`; pontuacao colada na palavra), e o reenvio depois do erro mostra a mesma ordem. Frase sem o termo (ou `termVariant`), com menos de 3 ou mais de 8 pecas cai em fallback (`findWordOrderIneligibility`). Avaliacao sem LLM: `evaluateWordOrder` compara com `toComparable` (caixa, acento, pontuacao, espacos), so right ou wrong, nunca partial nem dica; `provider`/`model` nao sao gravados. Texto digitado passa pela mesma comparacao; voz e recusada (`TEXT_ONLY_ANSWER_REFUSALS` em `message-service.ts`, `formatWordOrderNeedsText`). Mensagem: `text` com instrucao e pecas (WhatsApp e historico), `questionBody` com a frase em PT e `interactive.isWordOrder` com as pecas em `buttons`; o `WhatsAppChannel` manda so o texto. Web: `WordOrderBoard` (`src/components/chat/word-order-board.tsx`), campo de altura fixa (`h-chat-word-field`, fundo `foreground/7` e borda suave) com as pecas colocadas em `bg-foreground text-background` (claras no escuro) e um espaco vazio de borda pontilhada depois da ultima, ate todas as pecas serem usadas (com distratoras segue ate acabarem); botao Responder e o `Button` padrao `compact`, como o Continuar; envio da frase como texto comum por `handleWordOrderSubmit` (`LiveThreadClient`), estado travado em `interactive.orderedIds` gravado por `markOptionListAnswered` com `resolveWordOrderIds`.

**audio_word_order (ouvir e montar a frase):** mesma mecanica do `word_order` (`WORD_ORDER_FORMATS` em `constants.ts`: avaliacao `evaluateWordOrder`, voz recusada, travamento), mas o enunciado e o audio da frase EN. Fora de `AUDIO_QUESTION_FORMATS` (geracao e avaliacao sao as do montar a frase); no picker entra na `AUDIO_FAMILY`. `buildAudioWordOrderQuestion` (`activity-cron.service.ts`, bloco `prompts/examples/audio_word_order.md`): `question` e a frase PT, que nunca vai na mensagem (so no feedback, `formatAudioFeedback`: `"EN" (_PT_)`), `answerKeys = [frase EN]`, audio por `storeQuestionAudio` em `questionAudioMediaId`, `questionOptions` = pecas + 1 ou 2 distratoras embaralhadas uma vez (`shuffleWordOrderPieces(pecas, distratoras)`). Distratoras por `pickWordOrderDistractors` (`src/core/word-order.ts`): termos de uma palavra dos outros itens do material (`listOtherItemTerms`, passado como `materialTerms` para `buildQuestionData`), depois as 2 candidatas que a geracao devolve em `questionOptions`; nunca palavra da frase nem variacao obvia (`toWordForms`), sempre minuscula e sem pontuacao. Sem distratora cai em fallback (`no_distractors`). Sem audio de feedback. Web: ramo `audioKind: "question"` do `MessageBubble` com `interactive.isWordOrder` desenha o `CustomAudioPlayer` padrao e o `WordOrderBoard` com `minPieces = 1` (sobram distratoras); `resolveWordOrderIds` aceita pecas sobrando.

**audio_choice (ouvir e escolher):** o formato de escuta do iniciante. Entra em `AUDIO_QUESTION_FORMATS`: mesma geracao e audio do `audio_translation` (`buildAudioQuestion`, bloco `prompts/examples/audio_choice.md`), com `question` = frase EN (nunca na mensagem), `answerKeys = [sentido certo em PT]` e `questionOptions` = 4 frases em PT, embaralhadas uma vez por `sanitizeQuestionData` (`FORMATS_WITH_OPTIONS`). Sem 4 opcoes distintas com a certa entre elas (`hasAudioChoiceOptions`, `src/core/audio-choice.ts`) cai em fallback (`invalid_options`) antes do TTS. Mensagem (`formatAudioChoiceQuestion`): `text` com a instrucao, `questionBody: ""`, `audioMediaId` e `interactive.isOptionList` com prefixo `audio_option`. Avaliacao sem LLM: `evaluateAudioChoice` resolve a opcao por `resolveSelectedButtonId` (botao, numero ou texto, a mesma da trava do card) e compara com `answerKeys[0]`; so right ou wrong, sem dica, `provider`/`model` nao gravados. Texto e voz seguem como no choice, sem recusa nem validacao de idioma. Feedback por `formatAudioFeedback`: `"EN" (_PT_)`. Sem audio de feedback. Web: ramo `audioKind: "question"` do `MessageBubble` com o `InteractiveButtonList` embaixo e o horario no rodape. No WhatsApp sai so o audio, sem opcoes (mesma limitacao do `audio_word_order`).

**Choice shuffle:** opcoes sao embaralhadas uma vez antes de salvar no banco (`updateQuestion`). **Opcoes por canal:** choice, image_recognition e audio_choice devolvem so a pergunta em `text` e as opcoes em `interactive.buttons` com `isOptionList: true`. O `WhatsAppChannel` anexa a lista numerada via `formatNumberedOptions` (texto ou legenda); a web salva so a pergunta e o cliente renderiza os botoes. `formatNumberedOptions` nao embaralha.

**Suporte e nivel (modais):** nenhum dos dois passa pelo chat nem deixa `pendingIntent`. Comando `/suporte`/`/nivel` (texto, aliases) grava a mensagem do usuario e responde `open_support`/`open_level`; o menu da conta (`sidebar-footer.tsx`) abre direto. Suporte: `SupportModal` (`useSupportFlow().openSupport()`, `support-flow-provider.tsx`) -> `POST /api/app/support` -> `sendSupportRequest` (`support-service.ts`, e-mail para `EMAIL_SUPPORT`); toast diz o canal da resposta (WhatsApp com telefone, senao e-mail). Nivel: `LevelModal` (`useProfileLevel().openLevel()`, `profile-level-provider.tsx`) -> `POST /api/app/account/level`. `ProfileLevelProvider` e a fonte unica do nivel no cliente: a `NewActivityModal` abre com ele e atualiza ao criar. Card de nivel antigo no historico (`isCaptureStep` no JSON) e renderizado travado por `map-messages.ts`. Ver Product-Rules Secoes 5 e 9.1.

**Estado da selecao:** o `interactive` de lista de opcoes ganha `disabled` e `selectedId`, gravados por `markOptionListSelection` (`message-service.ts`, idempotente): na avaliacao (`markOptionListAnswered`, antes do `saveUserMsg`) na mensagem mais recente e livre da pergunta (`question_id`). A resolucao da opcao e `resolveSelectedButtonId` (`src/core/parser.ts`): id do botao, senao numero, senao texto. A web antecipa a selecao no clique e reconcilia quando a mensagem do usuario chega pelo realtime.

## LLM vendor

`src/vendors/llm.vendor.ts` centraliza todas as chamadas LLM:

| Funcao                    | Stage             | Modelo padrao      |
| ------------------------- | ----------------- | ------------------ |
| `generateDocSections`     | doc-extraction    | gpt-4.1-mini       |
| `generateNextQuestion`    | gen-vocabulary    | PROVIDER_STANDARD  |
| `generateActivityRequest` | activity-request  | PROVIDER_STANDARD  |
| `generateTopicValidation` | topic-validation  | PROVIDER_STANDARD  |
| `generateFocusContent`    | gen-content        | PROVIDER_STANDARD  |
| `generateAnswerEvaluation`| answer-evaluation | PROVIDER_STANDARD  |
| `generateDoubtAnswer`     | doubt-answer      | PROVIDER_STANDARD  |
| `generateActivitySummary` | activity-summary  | gpt-5.6-luna       |
| `generateActivitySuggestion` | activity-suggestion | gpt-5.6-luna    |
| `extractTextFromImage`    | ocr               | gpt-4o-mini        |
| `extractTextFromPdf`      | --                | unpdf (sem LLM)    |

Geracao de imagem: `src/vendors/image.vendor.ts` (OpenAI gpt-image-2.5-flare, stage `question-image` no `LlmLog`).

`PROVIDER_STANDARD` alterna entre `"anthropic"` (claude-haiku-4-5) e `"openai"` (gpt-4.1). Mudar a constante no topo do arquivo para trocar.

Transcricao de audio: `src/vendors/whisper.vendor.ts` (OpenAI whisper-1).

Schemas Zod para saidas estruturadas: `src/lib/llm-schemas.ts`.

**evalTip em right:** o feedback usa a forma que o usuario escreveu (`right_answer`); a dica so e enviada com `eval_tip_class` `alternative`, formato em `EVAL_TIP_ALTERNATIVE_FORMATS` e `hasAlternativeKeyInTip` (`src/core/eval-tip.ts`: a dica cita uma answerKey diferente da resposta); o gate fica em `message-service.ts` (o prompt nao conhece o formato). Classes permitidas por formato: `EVAL_TIP_CLASSES_BY_FORMAT` + `isEvalTipClassAllowed` (transcricao so `homophone`/`connected_speech`; traducao `calque`/`near_synonym`/`literal_idiom`/`register`/`structure`). Ver Product-Rules Secao 6.2.
**SM-2 em acerto com alternativa:** `eval_tip_class` `alternative` + resposta fora das answerKeys (`isAnswerInKeys`) passa `isAlternativeAnswer` ao `calcSm2` (`src/core/sm2.ts`): fator de facilidade fica igual (equivalente ao q=4) em vez de +0.1. Ver Product-Rules Secao 7.
**Origem na avaliacao:** `{content_origin}` recebe `Doc.source` cru (`generated` | `upload`); generated aceita equivalente natural, upload so answerKeys. Ver Product-Rules Secao 6.
Textos dos prompts: `prompts/*.md`, exemplos de formato em `prompts/examples/*.md`.

## LLM logging

`src/services/llm-log-service.ts` registra cada chamada em `LlmLog`:
- `stage`, `provider`, `model`, `input` (system + prompt), `output` (raw text), `parsedOutput`, tokens, `durationMs`, `success`, `error`
- Falha no log nunca afeta o fluxo principal (catch silencioso)
- Desativar com `DISABLE_LLM_LOGS=true` ou `DISABLE_LLM_LOGS=1`

## Prompts

Cada prompt vive em `prompts/<etapa>.md`. Formato e convencoes em `prompts/standard.md`.

Arquivos de prompt ativos:
- `doc-extraction.md` -- extrai vocabulario do material (lista unica, sem seçoes tipadas, ver Product-Rules.md Secao 3); variantes so de grafia, flexao, artigo e contracao, e `raw` com o trecho de origem
- `activity-request.md` -- modera o pedido da modal de nova atividade, checa se ha informacao suficiente e extrai objetivo, assunto, nivel e focos
- `topic-validation.md` -- revalida o assunto e gera os 5 subtopicos
- `gen-content.md` -- gera o conteudo da atividade a partir das chaves de foco ja resolvidas (ate 3); `term` e item lexical ou recorte de estrutura, nunca frase, e `raw` fica null
- `gen-vocabulary.md` -- gera perguntas de vocabulario (unico prompt de geracao de pergunta em uso hoje)
- `answer-evaluation.md` -- avalia resposta do usuario e gera feedback
- `answer-evaluation-image.md` -- avaliacao do `image_transcription`, com a imagem
- `answer-evaluation-tip.md` -- regras de dica e traducao, injetadas nos dois prompts de avaliacao
- `doubt-answer.md` -- explica a duvida do usuario sobre a ultima pergunta respondida, restrita a ela
- `activity-summary.md` -- le a evidencia da atividade fechada e devolve o resumo em enums; todo estatico, os dados vao na mensagem do usuario
- `activity-suggestion.md` -- escolhe a proxima atividade (continuar ou assunto novo, focos, termos a re-semear) comparando por eixo; todo estatico, as travas ficam no codigo
- `voice.md` -- persona e tom de voz (injetado nos prompts acima)

## Infra

- **Database:** PostgreSQL (Supabase em producao, docker-compose local)
- **Queue:** Upstash QStash para jobs assincronos
- **Storage:** Supabase Storage (uploads de arquivo)
- **Email:** Nodemailer + Handlebars templates
- **Deploy:** Vercel (producao); GitHub Actions (`.github/workflows/release.yml`) roda `npm test` em PR e push para `main`, e so cria a release se passar. Antes disso, o hook `.husky/pre-push` roda o mesmo `npm test` na maquina e bloqueia o push se falhar (so teste unitario, nunca e2e)

## Code style

### Geral

- TypeScript strict -- sem `any`, sem non-null assertion (`!`) sem comentario justificando
- Return types explicitos em todas as funcoes exportadas
- Named exports -- sem default exports exceto route handlers do Next.js
- Sem barrel files (index.ts re-exportando tudo) -- importar direto do arquivo
- Aspas duplas e ponto e virgula em todo o codigo

### Error handling

- Usar erros tipados de `src/lib/custom-errors.ts`
- Sem silent catches -- todo catch deve rethrow ou retornar erro significativo (excecao: llm-log-service)
- Route handlers sempre retornam response -- sem unhandled promise rejections

### Async

- Sempre await em chamadas Prisma -- sem floating promises
- async/await -- sem .then() chains

### Nomenclatura

- Arquivos: kebab-case (`docs.repo.ts`, `message-service.ts`)
- Classes/tipos: PascalCase
- Funcoes e variaveis: camelCase
- Constantes de config: UPPER_SNAKE_CASE
- Booleanos e funcoes booleanas: prefixo `can`, `is`, `has`

### Funcoes

- Single responsibility -- se precisa de comentario pra explicar o que faz, divide
- Maximo ~30 linhas por funcao
- Sem side effects em `src/core/` -- mesma entrada sempre produz mesma saida
- Sempre veja se já tem algo pra ser reutilizado antes de criar ou modificar.
- Antes de criar qualquer helper, grep o projeto para ver como a operacao ja e feita e replicar o mesmo padrao. Nao criar wrappers de uma linha para operacoes que ja tem padrao estabelecido.

### Padrao de mensagem WhatsApp

Sempre que enviar uma mensagem ao usuario, usar `sendAndSaveMessage` (`src/services/message-sender-service.ts`):
```typescript
const msg = formatX();
await sendAndSaveMessage({ channel, userId, message: msg, today });
```
`sendAndSaveMessage` passa o `userId` como destino (todo envio por ali vai para a web, que ignora o destino; WhatsApp envia direto pelo telefone, via `sendWhatsAppTemplate`), envia via `channel.sendMessage`/`sendTemplate`, captura o `externalId` (wamid) retornado pela Cloud API e so entao salva a `Message` ja com esse valor -- envio sempre antes do save, nunca depois. Passar `today` quando a mensagem deve contar para `incrementAgentMessageCount`; omitir quando o fluxo nunca contou (ex: `process-doc-service.ts`, `merge-doc-service.ts`).

`MessageChannel.sendMessage`/`sendTemplate` enviam uma mensagem por chamada (sem array, sem `{ delay }`). Para pausas entre mensagens, usar `waitBeforeSend(channel, userId, ms, { replyToMessageId })` de `src/services/message-sender-service.ts` entre chamadas de `sendAndSaveMessage`, nunca `delay` cru: ele acende o "digitando" nos ultimos `TYPING_LEAD_MS` quando a pausa passa de `MIN_DELAY_FOR_TYPING_MS`.

**Digitando:** antes de chamada de duracao incerta (LLM, geracao de pergunta/imagem, TTS), chamar `await channel.notifyTyping(userId, { replyToMessageId })` direto na linha anterior, sem wrapper nem heartbeat. `replyToMessageId` e o `externalId` da mensagem recebida (wamid no WhatsApp; sem ele o WhatsApp nao mostra nada). Em fluxo com varias etapas lentas, passar `TypingTarget` (`{ channel, replyToMessageId }`) para renovar o aviso antes de cada etapa (ex: `generateQuestionIfPoolNotFull`). Duas mensagens de uma mesma sequencia nunca saem coladas: sempre `waitBeforeSend` entre elas. `notifyTypingStop` so existe no `finally` de `handleIncomingMessage` e sai em todo fim de turno: e o sinal para o cliente reconsultar o Continuar. Regra em Product-Rules Secao 19.

### Escala de UI

Valores de tamanho e raio ficam em um lugar so: tokens em `tailwind.config.ts` (registrados no `cn` de `src/lib/utils.ts` para o `twMerge` resolver conflito) e variaveis do chat em `src/app/globals.css`. Nunca escrever altura, raio ou tamanho de titulo solto em botao ou modal.
- `Button` (`src/components/ui/button.tsx`): base com raio de 12px (`rounded-control`), 16px, peso 600. `default`/`lg` = 48px (`h-control`), `compact` = 36px e 15px com toque de 44px (sidebar, aviso de revisao), `mini` = 32px e 14px com toque de 44px (barra do topo no mobile), `icon` = circulo de 40px com toque de 44px. Botao de acao com texto e retangulo arredondado; so icone e circulo; seletores (abas, chips, filtros) e o composer ficam em pilula.
- Raios: `rounded-control` (12px, botoes e controles), `rounded-panel` (16px, superficies internas), `rounded-modal` (24px, caixa da modal), `rounded-composer` (20px, o composer e o proprio campo, sem fundo interno) e `rounded-tray` (20px, bandeja do aviso de revisao; fundo translucido com blur, como o composer).
- Aviso de revisao pendente: e a bandeja do composer (`notice`/`isNoticeVisible` do `Composer`, linha em `pending-review-banner.tsx`). Mobile: largura total, cantos so em cima, cobre a area segura (`pb-2` com teclado aberto via `data-keyboard-open` do wrapper no `thread.tsx`). Desktop: flutua com os quatro cantos. So a linha e clicavel; a linha sobe e desce por `grid-template-rows`.
- Modal e teclado: o teclado do celular so muda o `visualViewport`, nunca o `dvh`. `VisualViewportSync` (`src/components/shared/visual-viewport-sync.tsx`, no root layout) grava `--vv-top`/`--vv-height`; toda modal usa `--modal-center-y`/`--modal-max-h` (`globals.css`), nunca `dvh` ou `top-[50%]`, e rola por dentro se nao couber acima do teclado. Com o teclado aberto, `VisualViewportSync` marca `data-keyboard-open` no `<html>` e a modal tela cheia (`isFullScreenOnMobile`) rola inteira, com os blocos no tamanho natural, em vez de espremer o campo entre cabecalho e rodape fixos. Enter no campo livre do Objetivo so fecha o teclado (`enterKeyHint="done"`), nunca envia.
- Toast (`src/components/ui/toast.tsx`): mesma linguagem da bandeja, `rounded-tray` com fundo translucido e blur; `destructive` muda so a borda, nunca o fundo. No mobile fica no topo, abaixo da area segura, seguindo `--vv-top`.
- Menu flutuante (`src/components/ui/dropdown-menu.tsx`): mesma superficie do toast (`rounded-tray`, translucido com blur), itens em `rounded-control`, com o `gap` e a cor do icone na base do `DropdownMenuItem`.
- Area de toque: `touch-target` (`globals.css`) garante 44px sem mudar o visual; `h-touch`/`min-h-touch` para itens de menu e lista (44px, 16px).
- Retorno de toque: a variante `hover` vale com mouse (`@media (hover: hover)`) e tambem no `:active` (plugin em `tailwind.config.ts`), entao o efeito de toque e o proprio `hover:` do componente; clicavel sem `hover:` fica sem retorno. Nao escrever `active:` por componente. Em toque, botao e roles clicaveis nao selecionam texto (`globals.css`).
- Cursor: a mao e global (`button`/`[role=button]` pelo preflight, demais roles clicaveis como `option`, `menuitem`, `tab` em `globals.css`); nao escrever `cursor-pointer` em componente novo, nem `cursor-default` em item clicavel.
- Texto: `text-chat` (bolha, 16px, altura de linha 1.5), `text-chat-meta` (horario, 12px), `text-caption` (12px, minimo para texto auxiliar). Card da pergunta: `text-chat-question` (enunciado, 18px), `text-chat-label`/`text-chat-hint` (cabecalho, 14/13px), `h/w-chat-avatar` (icone do cabecalho, 32px) e `h/w-chat-option-number` (numero da opcao, 26px), todos por variaveis `--chat-*` (menores no `compact`) e registrados no `cn` (`CHAT_SIZE_TOKENS`).
- Chat e composer leem `--chat-*`/`--composer-*` de `globals.css`; o simulador da home usa `data-chat-density="compact"` para manter a escala anterior.

### Padrao de telefone

Todo parse, validacao e formatacao de telefone passa por `src/core/phone.ts` (`libphonenumber-js`): `normalizePhoneToWaId` (formato do banco, so digitos com codigo do pais, igual ao `wa_id`), `toE164`, `formatPhoneForInput` e `formatPhoneForDisplay`. Nunca escrever `55`/`+55` fixo; o pais padrao e `DEFAULT_PHONE_COUNTRY` (`constants.ts`), usado so quando o numero chega sem codigo de pais. Campo de telefone na UI: `PhoneInput` (`src/components/shared/phone-input.tsx`). Regra de produto em Product-Rules Secao 11.3.

### Padrao de armazenamento de midia

Toda midia nova vai em `<pasta>/<mediaId>.<ext>`, com o nome do arquivo igual ao id da `Media`:
```typescript
const mediaId = ulid();
const mediaPath = buildMediaPath(FEEDBACK_AUDIO_FOLDER, mediaId, "mp3");
await uploadFile({ filePath: mediaPath, file });
await createMedia({ id: mediaId, userId, source: MEDIA_SOURCE.SYSTEM, mediaPath, parentId, parentType, mediaType, contentType });
```
- Pastas sao constantes `*_FOLDER` em `src/lib/constants.ts` (`FEEDBACK_AUDIO_FOLDER`, `QUESTION_AUDIO_FOLDER`, `ANSWER_AUDIO_FOLDER`, `OCR_IMAGE_FOLDER`, `QUESTION_IMAGE_FOLDER`, `CHART_FOLDER`). Pasta nova entra como nova constante, nunca string solta.
- Midia ligada a uma entidade e referenciada por coluna `<algo>MediaId` com FK para `Media` (ex: `Question.feedbackAudioMediaId`, `Activity.chartCompletedMediaId`, `Message.mediaId`), nunca localizada por prefixo de caminho.
- Caminho e extensao so existem no upload. Depois disso tudo circula pelo id da `Media` (`FormattedMessage.imageMediaId`/`audioMediaId`, `Message.mediaId`) e quem precisa do arquivo le `Media.mediaPath`. Nunca remontar caminho com `buildMediaPath` fora da criacao.
- Toda `Media` tem dono (`userId`) e origem (`source`: `MEDIA_SOURCE.USER` para o que o usuario enviou, voz e foto; `MEDIA_SOURCE.SYSTEM` para o que geramos, IA, TTS e grafico).
- A web abre midia por `/api/app/media/<mediaId>` (`buildMediaUrl`), que busca a `Media` por id + `userId` e redireciona para a signed URL.
- `sendAndSaveMessage` grava `mediaType`/`mediaId` a partir de `imageMediaId`/`audioMediaId` da mensagem; nao passar esses campos a mao.
- Limpeza (`audio-cleanup-cron.service.ts`) filtra por `mediaType`, nao por pasta. Hoje esta pausada (`MEDIA_CLEANUP_ENABLED = false`): midia compoe perguntas, nada e excluido.
- Audio gerado (TTS): `generateSpeech` devolve o mime real (OpenAI AAC remuxado para `audio/mp4` por `remuxAdtsToMp4`, `src/lib/adts-to-mp4.ts`; Google `audio/mpeg`) e quem grava tira a extensao de `audioExtensionForMime`, nunca string solta. Ogg/Opus antigos seguem tocando (`OggAudioPlayer` de fallback); WhatsApp so manda `voice: true` com Ogg. Midias antigas continuam nas pastas legadas (`feedback/`, `answer/`, `ocr/`, `charts/...`), sem backfill.

### Prisma

- Sem `$queryRaw` salvo necessidade absoluta
- Sempre escopo por `userId` -- nunca busca sem filtro de usuario
- Usar `select` para buscar so os campos necessarios
- Nunca importar diretamente de `prisma/client` ou `@prisma/client` -- usar sempre `src/lib/prisma.ts`
- `src/lib/prisma.ts` re-exporta todos os tipos, enums e namespace `Prisma` necessarios

### Comentarios

- Sem comentarios explicando o que o codigo faz -- codigo deve ser autoexplicativo
- Comentarios apenas para: TODOs, justificativa de regra de negocio nao obvia, quirks de API externa
- NUNCA use o -- (travessao) gerado por IA em nenhum lugar: texto, codigo, comentario ou doc
- Evite criar 

### Build

- Sempre rodar `npm run build` ao final e corrigir o que quebrar
