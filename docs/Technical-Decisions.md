# Fluizer - Technical Decisions

Registro de decisões técnicas que não são óbvias a partir do código ou do
Product-Rules, pra não se perder depois. Ordem cronológica, mais recente no
topo.

---

## Thread de dúvida (`Message.parentId`)

Data: 2026-12-05

Contexto: item 7 do backlog, janela de dúvida (Product-Rules Seção 8.7). O backlog previa detectar dúvida com um campo novo (`is_question`) no `answerEvaluationSchema`, com a avaliação descartada quando viesse `true`.

Decisões:

- **Detecção por estado, sem julgamento do LLM.** Dúvida só existe aguardando Continuar, quando não há pergunta pendente para avaliar. Nesse estado todo texto vira dúvida; com pergunta pendente, todo texto continua sendo resposta. Evita pedir um julgamento meta ao prompt de avaliação (risco de degradar a avaliação) e mantém "não sei" como erro sem regra extra. O gancho é o ramo que antes respondia `formatAwaitingContinue` em `message-service.ts`.
- **`Message.parentId` genérico.** A thread é `parentId` apontando para a última mensagem do feedback (`PracticeActions.messageId`), com índice `[userId, parentId]`. Não é FK nem coluna específica de dúvida: serve para qualquer thread futura. O tipo de cada mensagem fica no `intent` (`practice_doubt*`, `src/core/doubt.ts`).
- **Teto contado, sem estado próprio.** Por thread: `countThreadMessagesByIntent` com `DOUBT_ANSWER_INTENT` (`DOUBT_THREAD_MAX`). Por dia: `DailyUsage.doubtCount` (`DOUBT_DAILY_MAX`), incrementado só depois da explicação enviada. Falha e bloqueio gravam mensagem com intent próprio e não consomem. Não usa `Question.metadata` como o backlog previa, porque o teto diário precisa somar entre perguntas.
- **Botão sem LLM.** "Tirar dúvida" (`POST /api/app/practice/doubt`, `OPEN_DOUBT_BUTTON_ID`) só grava o texto fixo de abertura na thread. `isDoubtOpen` é derivado na leitura (`hasThreadMessages`), como o resto do `PracticeActions`.
- **Medição.** Stage `doubt-answer` no `LlmLog` e tipo `doubt_answer` no `LlmUsage`; `entrySource` (`button` ou `typed`, pela mensagem de abertura na thread) vai no input do log.
- **Contexto montado de dados gravados.** `buildDoubtContext` usa a `Question` (enunciado por `formatQuestion`, answerKeys, resposta, status, feedback, tradução, dica e classe), a opção escolhida do `interactive` e o assunto do `Doc`. A frase do áudio e a cena da imagem entram só nos formatos delas. O histórico da thread vai no system; a mensagem atual, no prompt do usuário.
- **Lembrete.** A explicação enviada atualiza `Activity.lastInteractionAt`, que o lembrete já lê.
- **Recuo da bolha otimista.** A mensagem do usuário nasce no cliente sem `parentId`; a reconciliação pelo `externalId` copia o `parentId` do servidor.
- **`sanitizeText`.** Passou a trocar `**x**` por `*x*` (o chat usa o negrito do WhatsApp) e remover caracteres CJK vazados pelo modelo. A `eval_tip` também passa por ele.

## Item lexical no `term`, `raw` só de origem externa, variantes por origem

Data: 2026-12-03

Contexto: uma atividade gerada sobre jogos com foco em comparativos e superlativos veio com 17 de 25 itens com frase inteira no `term` ("This boss is harder than the others"). O modelo seguia o `gen-content.md`, que pedia "termo, expressão ou frase curta" e, em foco verbal ou estrutural, "sujeito e verbo", sem teto de tamanho. O problema já existia no texto corrido e ficou visível com os campos separados: `termVariants`, `meaningVariants` e `hint` vazios, recall virando tradução de frase, gap fill sem sentido e a avaliação de material enviado comparando frase contra uma string só.

Decisões:

- **`term` é sempre item lexical.** Palavra, expressão, phrasal verb, colocação ou recorte de estrutura, com no máximo cerca de 5 palavras, nunca frase de exemplo nem oração com complemento estendido. Foco estrutural vira recorte sem sujeito ("harder than", "the fastest"). Foco verbal mantém sujeito e verbo ("I am tired"): o defeito era o tamanho, não o sujeito, e "I am tired" é chunk curto com variação real ("I'm tired"). A proibição de marcador isolado ("am", "should") continua. Em item de foco gramatical, o `hint` traz a função ("comparativo de superioridade, compara dois elementos"); em item lexical, continua sendo a distinção. Ajuste só de prompt, paliativo até o `structure` (Backlog item 1).
- **Sem campo de frase de exemplo.** Cada formato precisa de frase com restrição própria: gap fill com lacuna possível no termo, áudio no básico com 5 a 8 palavras em presente simples, transcrição de imagem descrevendo a cena, feedback com a própria frase de demonstração. Uma frase única guardada não atenderia nenhum deles, e seria escrita uma vez só, enquanto o nível é escolhido por atividade. A frase continua sendo montada por quem gera a pergunta.
- **`raw` só de origem externa e backfill.** `raw` existe para guardar um original que não é nosso e que o parser pode ter lido errado. A linha remontada a partir dos campos (`renderContentItemRaw`, removida) era uma cópia pior do que já está ao lado, e nada a lia. Agora: conteúdo gerado grava `raw` null; no material enviado, o `doc-extraction` devolve o trecho de origem de cada item (null no item inferido para completar 25); o backfill segue com o bloco antigo. `ContentItem.raw` passou a `string | null` (tipo e Zod), e os docs já gravados continuam parseando. `Question.sourceContent` (`= raw`) já era nullable.
- **Regra de aceitação por origem no prompt de cada origem.** Com as variantes migrando para o conteúdo, `mergeContentVariants` soma `termVariants` (gap_fill, recall, scenario, choice) ou `meaningVariants` (recall_inverted) nas `answerKeys` sem olhar a origem, e o avaliador aceita as `answerKeys` também no upload. O `doc-extraction` pedia "sinônimo intercambiável" em `termVariants`, então o material enviado já aceitava sinônimo, contra a Seção 6. A regra passou a ser responsabilidade do prompt que gera o conteúdo de cada origem, não da avaliação: `doc-extraction` só gera grafia, flexão, artigo e contração do próprio termo e só as traduções que o material sustenta; `gen-content` continua com sinônimo natural e traduções correntes no contexto, nunca o verbete inteiro. O código de avaliação não mudou.

---

## Conteúdo da atividade em `Doc.contentData` (lista estruturada)

Data: 2026-12-03

Contexto: `Doc.content` era texto corrido, `term - meaning (hint)` por bloco, lido por `splitContentIntoBlocks` e escolhido por `blocks[questionCount % blocks.length]`. O item não tinha identidade (a regeneração remontava a linha a partir da `Question` e perdia o resto do bloco), as variações aceitas eram inventadas pelo `gen-vocabulary` a cada pergunta (o mesmo item aceitava respostas diferentes em rodadas diferentes, causa provável de avaliação inconsistente como "to take off" contra "take off"), e `questionLimit = max(n, 10)` com o módulo repetia item quando a lista era curta. O `mergeDoc` não entra nisso: cada material vira Doc e Activity novos, o conteúdo é escrito uma vez, na ativação.

Decisões:

- **Coluna `contentData Json?` no `Doc`**, array de `ContentItem` (`src/types/content-item.ts`): `id` (ulid), `order`, `term`, `meaning`, `termVariants[]`, `meaningVariants[]`, `hint`, `raw`. Parse com Zod em `parseContentData` (`src/core/content-data.ts`); JSON inválido vira lista vazia com log, e a atividade fica esgotada. Tabela não: são até 25 itens por doc, sempre lidos juntos. O tipo se chama `ContentItem` porque `DocItem` já existe e é o pedaço cru de cada arquivo enviado.
- **`Question.contentItemId`**, string sem FK. A regeneração (`buildRegeneratedContent`) lê o item original por esse id; pergunta sem id ou com item sumido não regenera, que é o caminho de falha que já existia (segue com outra elegível).
- **`term` sempre inglês, `meaning` sempre português.** Quem garante é o prompt de criação (`gen-content.md`, `doc-extraction.md`, inclusive lista invertida). O `gen-vocabulary` recebe o item com campos rotulados e não identifica mais o lado pelo idioma; `term`, `meaning`, `termHint` e `sourceContent` (`= raw`) da `Question` saem do item, não do LLM.
- **Complemento fora do `meaning`, garantido em código.** Sem isso o gap fill saía "(se (entre duas opções))". `splitMeaningNote` (`src/core/content-data.ts`) separa o complemento do fim do `meaning` para o `hint` em `buildContentData` (conteúdo novo) e em `parseContentData` (conteúdo já salvo, corrigido na leitura, sem migração). `validateGeneratedQuestion` recusa parêntese aninhado, para o caso de o modelo juntar `meaning` e `hint` sozinho.
- **`termVariants` e `meaningVariants` separados.** São eixos diferentes: forma do termo (contração, artigo, grafia US/UK, sinônimo intercambiável) e outras traduções do mesmo sentido. Outro sentido do termo não entra em `meaningVariants`, senão o recall invertido aceitaria justamente o sentido que o `hint` existe para excluir (change, troco: "mudança" não vale). Qual lista soma nas `answerKeys` sai do formato, por `ANSWER_SIDE_BY_FORMAT` (`constants.ts`), não de `ANSWER_LANGUAGE_BY_FORMAT`: transcrição de áudio responde em inglês mas a resposta é a frase, e nos formatos de imagem `answerKeys[0]` é o núcleo visual. Term: gap_fill, recall, scenario, choice. Meaning: recall_inverted. Imagem e áudio: nenhuma. A soma (`mergeContentVariants`) acontece depois da validação da pergunta, para variante não disparar o descarte por resposta no enunciado.
- **"to" do infinitivo fora de `termVariants`.** "to take off" é forma solta válida, mas errada numa lacuna ("The plane will ______"). Fica como regra de avaliação só no bloco do `recall`.
- **Dica `alternative` não dispara por grafia.** Com as variantes de forma nas `answerKeys`, a regra antiga ("não só flexão, artigo ou contração") faria todo acerto ganhar "Você também poderia usar *colour*". Grafia entrou na exclusão em `answer-evaluation-tip.md`.
- **Seletor por item não usado.** `findNextUnusedContentItem` pega o primeiro item, por `order`, cujo id não está nas perguntas da atividade (`findUsedContentItemIds`); sem item, esgotado. `questionLimit = min(n, MAX_ACTIVITY_QUESTIONS)` (25). Lista com menos de 10 itens agora gera menos de 10 perguntas, e o resumo e o gráfico usam esse número.
- **Backfill completo em vez de leitor com fallback.** Dois caminhos de leitura manteriam o parser frágil vivo por tempo indeterminado e duplicariam seletor e regeneração. `scripts/backfill-doc-content-data.ts` converte todos os docs (dry-run por padrão, `--confirm` grava, idempotente por `contentData` null): lado inglês decidido por heurística (acentos, palavras funcionais, terminações), invertendo só com evidência forte; sem decisão, grava como veio e loga. Vírgula no significado vira `meaning` + `meaningVariants` (está escrito no conteúdo, não é invenção); `termVariants` vazio, sem LLM. Liga `Question.contentItemId` por igualdade entre `sanitizeText(bloco)` e `sourceContent`, que o vendor sempre gravou com o bloco exato. Nas atividades ativas sem rodada concluída, ajusta `questionLimit` (`min(n,25)`, ou `questionCount` se a atividade já deu a volta) e confere que o próximo item do seletor novo é o `blocks[questionCount]` do antigo.
- **`raw` no backfill.** É o bloco original inteiro, para consertar à mão o que a heurística errar sem perder nada. Em doc novo, ver a entrada "Item lexical no `term`" acima.
- **`content` fica na tabela por um deploy.** Nada lê mais dele, mas é a rede de rollback dos docs antigos. Doc novo grava só `contentData` (decisão do dev): um rollback do código quebra as atividades criadas depois do deploy, que ficam com `content` null e aparecem como esgotadas. A coluna sai no deploy seguinte.
- **Ordem de deploy.** A migração é aplicada à mão: `migrate deploy`, backfill com `--confirm`, deploy do código, backfill com `--confirm` de novo para pegar o que o código antigo criou na janela.

---

## Áudio TTS em AAC/MP4 (fim do Ogg/Opus)

Data: 2026-12-03 (substitui a decisão de Ogg/Opus de 2026-10-09)

Contexto: confirmado em produção, o Safari do iOS pula um trecho do Ogg/Opus perto do fim e depois volta a tocar certo; o mesmo arquivo toca perfeito no desktop. O Safari não lê a granule timeline do Ogg Opus: estima duração e relógio pelo tamanho do arquivo e pelo bitrate, e o erro cresce com a posição ([WebKit bug 293310](https://bugs.webkit.org/show_bug.cgi?id=293310)). Como o Opus é VBR, a estimativa desanda e o player se corrige de uma vez, comendo o trecho. Não tem conserto no arquivo nem no player. No `audio_transcription` isso é destrutivo: o usuário perde palavras e a regra estrita do formato avalia como erro.

Decisões:

- **OpenAI em AAC, remuxado para MP4.** `response_format: "aac"` volta como stream ADTS; `remuxAdtsToMp4` (`src/lib/adts-to-mp4.ts`) troca só a embalagem, sem reencode, e grava `audio/mp4` (`.m4a`). O MP4 sai com fast start em memória: `moov` antes do `mdat`, com a tabela de amostras e a duração exata, que é o que tira o Safari do chute. Conferido num arquivo gerado: caixas `ftyp`, `moov`, `mdat`; duração de 10,368 s lida do cabeçalho, igual a 243 quadros de 1024 amostras a 24 kHz.
- **Parser ADTS manual, muxer da Mediabunny.** `parseAdtsFrames` lê o cabeçalho de 7 bytes (9 com CRC) de cada quadro, de onde saem profile, sample rate e canais; `buildAudioSpecificConfig` monta os 2 bytes do `AudioSpecificConfig` que vai no `decoderConfig` do primeiro pacote. O muxer é a Mediabunny (`Output` + `Mp4OutputFormat({ fastStart: "in-memory" })` + `BufferTarget` + `EncodedAudioPacketSource`), já usada no remux WebM->Ogg da gravação. Descartados: `mp4-muxer` (deprecada em favor da Mediabunny, mesmo autor), `jmuxer` (MP4 fragmentado para MSE, nem sempre com a duração total no cabeçalho, justamente o que estamos consertando), `ffmpeg`/`ffmpeg.wasm` (não precisamos reencodar e o binário pesa no bundle da Vercel).
- **Google em MP3.** O Google não entrega AAC; `audioEncoding: "MP3"` no lugar de `"OGG_OPUS"`. O teste do `"M4A"` (no enum do cliente Go da v1, fora da doc REST) ficou pendente: a chave local devolveu 403 para o serviço. O MP3 no iOS tem a trava cosmética de ~460 ms no início (WebKit 181537, seção de 2026-10-09), mas não tem o pulo. **Pendente:** conferir com a chave de produção que o MP3 do Google vem CBR ou com header `Xing`/`Info`; sem isso a duração volta a ser estimada.
- **Formato trafega com os bytes.** `generateSpeech` devolve `{ audio, mimeType }` com o mime real de cada vendor; `TTS_MIME_TYPE` e `TTS_AUDIO_EXTENSION` saíram. Quem grava (`storeQuestionAudio`, `resolveFeedbackAudioMediaId`) tira a extensão de `audioExtensionForMime` (`src/core/voice-note.ts`) e usa o mime no upload e na `Media`.
- **Falha no remux.** Devolve erro `remux_error: ...` com log. `generateSpeech` já tenta o outro vendor; se o Google também falhar, a pergunta de escuta cai no fallback sem mídia que já existe. Nada aparece para o usuário.
- **Player.** `custom-audio-player.tsx` só muda o caminho do Ogg: o `OggAudioPlayer` continua como fallback dos `.ogg` gravados (iOS < 18.4). AAC/MP4 e MP3 vão sempre no `<audio>` nativo; um teste de `canPlayType('audio/mp4; codecs="mp4a.40.2"')` não teria para onde desviar, então ficou de fora.
- **WhatsApp perde a nota de voz.** A Meta só aceita `voice: true` com Ogg/Opus. `sendWhatsAppAudio` recebe `isVoice`, ligado só quando o `contentType` é `audio/ogg`; m4a e mp3 chegam como arquivo de áudio.
- **Priming do AAC.** O encoder põe ~2112 amostras (~88 ms a 24 kHz) no começo; sem edit list no MP4 isso toca como silêncio. É inaudível, mas se a waveform parecer deslocada em relação ao som, a causa é essa.
- **Sem migração.** `.ogg` e `.mp3` já gravados continuam tocando pelo caminho atual. Os `.ogg` estáticos da home e do blog ficam como estão; os scripts de geração agora gravam com a extensão real, então regenerar exige trocar `simulatorAudioUrl`/`blogPracticeAudioUrl`.

---

## Classe de dica `lookalike`

Data: 2026-12-10

- **Palavra real não é digitação.** "Hi" por "he" (uma letra) caía em `spelling`,
  que cala a dica, e o usuário ficava sem entender o erro. Quando a forma escrita
  é outra palavra do inglês com sentido diferente (form/from, then/than), a
  classe é `lookalike` e a dica diz o que a palavra escrita significa e qual era a
  certa. `spelling` fica só para forma que não existe em inglês; o exemplo
  "bellow por below" saiu do prompt porque bellow existe.
- **Fora dos formatos de áudio.** Na transcrição a troca por som já é `homophone`;
  na tradução a resposta é em português.
- **Migration antes do deploy.** Mesmo motivo do `word_form`: a classe é gravada em
  `Question.evalTipClass`.

## Classe de dica `word_form`

Data: 2026-11-05

- **Erro de forma não tinha classe.** "going to run" por "jogging", "bored" por
  "boring" e "shelve" por "shelf" caíam em `none`, que obriga dica vazia. A nova
  classe cobre palavra com a ideia ou a raiz certa na forma errada para a frase.
  Diferente de `structure`, nada falta; "can not" segue em `structure`.
- **Fora dos formatos de áudio.** Na transcrição só valem as classes de escuta. Na
  tradução o usuário responde em português e a avaliação é pelo sentido, então
  forma de palavra em inglês não se aplica, como `collocation`.
- **Migration antes do deploy.** A classe é gravada em `Question.evalTipClass`, e
  `npm run build` não roda migration: sem o valor no enum, o `updateQuestion` falha.
- **Revisão de `none` por `llm_logs`.** `none` e `spelling` nunca são gravados na
  `Question`, onde a dica silenciada fica nula. O valor cru está em
  `parsed_output->>'eval_tip_class'`, e os dados da pergunta em `input->>'prompt'`.

---

## Cena, feedback e enunciado das perguntas com imagem

Data: 2026-11-05

Caso que motivou: item "I am waiting for an answer", alvo "waiting", distratores
"cooking, writing, reading". A imagem mostrou uma pessoa olhando o celular à
mesa, com caderno e caneta, e o feedback inventou uma frase fora da cena.

Decisões:

- **Ordem mantida.** Opções continuam antes da cena, para a descrição nascer
  conhecendo os distratores. O que faltava eram duas regras: distrator de
  situação distante da do termo e lugar cujos objetos típicos não sirvam a
  nenhuma opção. Caderno, caneta e notebook não estavam na descrição: o gerador
  de imagem completa o lugar por conta própria.
- **Regras no bloco de cada formato.** Nada de bloco central em
  `gen-vocabulary.md` nem em `answer-evaluation.md`: esses prompts valem para
  todos os formatos, e regra de imagem ali gasta token e confunde os demais. O
  bloco de exemplos só é carregado para o formato e nível da pergunta.
- **`imageContext` no prompt do usuário.** Descrição da cena e item de origem
  (`term`, `meaning`) entram na avaliação dos dois formatos de imagem, como dado
  dinâmico. `sourceContent` não foi usado porque é o bloco cru do material.
- **Cena prevalece sobre o item de origem.** O feedback descreve o que aparece
  na imagem; o resto do item entra só se couber na cena.
- **Enunciado do `image_recognition` salvo na geração.** Era o único formato com
  `question` vazio, e o sorteio a cada `formatQuestion` fazia a reexibição e a
  avaliação usarem texto diferente do que o usuário viu. Sem backfill: pergunta
  antiga mantém `""` e sorteia na hora. Os demais formatos seguem como estão, e
  o texto exato exibido fica em `Message.content`.
- **Forma escrita com regra entra em `structure`.** `spelling` juntava digitação
  ("recieve") e regra fixa do inglês ("can not" por "cannot"), e calava a dica nos
  dois. Agora `spelling` é só digitação. Não criei classe nova porque exigiria
  migration no enum `EvalTipClass` e `structure` já passa pelo filtro dos formatos
  de texto. Em transcrição de áudio continua filtrada.
- **Frase mínima ganha um detalhe da cena.** No `image_transcription`, resposta só
  com a palavra ou só sujeito e verbo vira frase com um detalhe real da cena, sem
  repetir as palavras da descrição, que é escrita para o gerador de imagem.
- **Nível do feedback nos blocos do básico.** Nenhuma regra de feedback usava o
  nível: a pergunta tinha banda A1-A2, o feedback não, e o modelo expandia a frase.
  A banda (até 8 palavras, vocabulário elementar, um só detalhe) entrou no
  `### feedback` do `## BASIC` de cada formato de frase livre e do `scenario`, que
  só são carregados nesse nível. `gap_fill` e áudio repetem a frase da pergunta,
  então dependem da geração.
- **Enunciado vazio rejeitado.** `validateGeneratedQuestion` recusa `question`
  vazio fora dos formatos de imagem e áudio, reaproveitando o retry existente.

---

## Voz mais lenta no nível básico

Data: 2026-10-31

Contexto: no básico, a frase das perguntas de escuta e o áudio de feedback
saíam na velocidade natural, rápida demais para quem está começando.

Decisões:

- **Pace por nível em `src/core/tts-pace.ts`.** `getTtsPace(level)` devolve
  `slow` no básico e `normal` no resto. O `level` chega explícito em
  `storeQuestionAudio` e `resolveFeedbackAudioMediaId`, sem busca dentro do
  serviço.
- **Instrução, não parâmetro `speed`.** No `gpt-4o-mini-tts`, `slow` põe
  a instrução de ritmo, em inglês, antes e depois da instrução base, sem mexer
  no parâmetro `speed`. Medido em 2026-12-19 com 48 áudios por versão: a
  instrução anterior (português, "110 palavras por minuto") dava 180 palavras
  por minuto, igual ao `normal`; a atual dá 149, sem áudio abaixo de 97. Versão
  mais enfática em português chegou a 66 num áudio e foi descartada.
- **`input` leva só a frase.** Até 2026-12-28 ela ia com o rótulo "TEXTO PARA
  LER:", e o modelo às vezes o falava no áudio. Orientação vai só em
  `instructions`.
- **Google ignora o pace.** A voz atual não aceita instructions; o parâmetro
  existe na assinatura só para manter a interface igual.
- **Sem backfill.** Áudios já gerados continuam como estão; o áudio de pergunta
  é gerado uma vez e reaproveitado, então só perguntas novas saem mais lentas.

---

## Formato `image_transcription` e fim do empurrão do `image_recognition`

Data: 2026-10-31

Contexto: a prática estava quase só em texto e áudio. O `image_recognition`
raramente saía (poucos itens cabem numa imagem isolada) e, como o fallback não
cria Question, ficava sempre "atrasado" na rotação balanceada e era tentado de
novo a cada pergunta, só gastando geração. O novo formato mostra uma cena com o
termo como elemento central e o usuário responde em inglês o que vê (ver
Product-Rules Seção 4).

Decisões:

- **Molde do `image_recognition`.** Valor próprio no enum (migration só de
  enum, sem coluna nova), bloco de exemplos `prompts/examples/image_transcription.md`,
  mesma geração (`imageable` e `questionImageDescription` na própria chamada do
  `gen-vocabulary`), mesma imagem (`storeQuestionImage`, `question-image/<mediaId>.jpg`,
  `Question.questionImageMediaId`). `buildImageRecognitionQuestion` virou
  `buildImageQuestion(format, ...)` para os dois. `formatQuestion` devolve em
  `text` a instrução sorteada (`pickImageTranscriptionPrompt`, PT no básico, EN
  pedindo frase completa do intermediário para cima) seguida da pergunta guia,
  mais `imageMediaId`, sem `interactive`. A guia não repete "em inglês" nem pede
  frase completa, porque a instrução já diz.
- **Prompt de avaliação próprio.** `prompts/answer-evaluation-image.md`, porque
  o compartilhado define o feedback como só a frase de uso e não sabe olhar
  imagem. As regras de dica e tradução saíram para `prompts/answer-evaluation-tip.md`
  e entram nos dois por `{tip}`, sem duplicar texto. Schema estendido
  (`imageAnswerEvaluationSchema`) com `image_mismatch` e `image_mismatch_reason`,
  usado só quando há imagem (o `feedback_note` saiu, ver "Transcrição de imagem:
  erro na frase vira partial").
- **Imagem em bytes, não por URL.** A primeira versão mandava URL assinada
  curta. Os providers aceitam URL (`supportedUrls` para `image/*`), mas quem
  baixa é o servidor do provider, que não alcança o storage local: a avaliação
  falhava e voltava "Não foi possível avaliar essa resposta.". Agora
  `loadQuestionImageForEval` (`question-image-service.ts`) baixa o arquivo com
  `downloadFile` e passa `Buffer` + `mediaType` na parte `image`, igual em
  local e produção. `imageDetail: "low"` vai em `providerOptions.openai` (o
  Anthropic ignora). Os bytes não vão para o `llm_logs` (só `image: "attached"`).
- **Cena neutra contra `moderation_blocked`.** O gerador de imagem recusa cenas
  fotorrealistas sensíveis (medo, grito, cama, criança, álcool). Os blocos de
  exemplo dos dois formatos pedem cena cotidiana e neutra, e tema sensível sem
  cena neutra vira `imageable: false`. O erro da API passou a trazer só o código
  (`Image API error 400 (moderation_blocked)`), e o fallback loga também a
  descrição da cena.
- **Feedback em uma frase.** `feedback_text` é uma frase em inglês (a do
  usuário corrigida, ou modelo no erro), então tradução e áudio de feedback
  seguem iguais. A segunda linha (`feedback_note`) existiu e saiu, ver
  "Transcrição de imagem: erro na frase vira partial".
- **`imageMismatch` só liga.** `applyImageMismatch` (`activity-score.ts`) grava
  `imageMismatch: true` + `imageMismatchReason` em `Question.metadata`; a
  revisão reavalia a mesma pergunta e nunca desliga a flag. O `omitZero` passou
  a manter valores não numéricos, senão a razão sumia na regravação do score.
- **Fallback conta como aparição.** `incrementActivityFormatFallback` grava
  `Activity.metadata.formatFallbacks[formato]` quando um formato de mídia cai em
  fallback; `generateQuestionIfPoolNotFull` soma isso às contagens de Question
  (`mergeFormatCounts`) antes do `pickNextFormat`. A lógica do picker não
  mudou. Sem coluna nova (flag pequena em metadata).
- **Não repetir formato já existia.** `getExcludedFormats` sempre exclui o
  formato anterior (ou a família). Entrou só a guarda para lista vazia, que
  repete o anterior em vez de quebrar o sorteio.
- **Rollout compartilhado.** Os dois formatos de imagem usam
  `IMAGE_QUESTION_ROLLOUT_FRACTION` (`IMAGE_QUESTION_FORMATS` no picker).
- **Alvo = núcleo visual do item.** Nos primeiros testes quase tudo dava
  `imageable: false` (ex: "quiet morning"). O teste ignorava a pergunta guia
  e os equivalentes de `answerKeys`, e o alvo era o item inteiro, que no
  conteúdo gerado costuma ser frase com sujeito e verbo. Os blocos dos dois
  formatos passaram a usar o núcleo visual como `answerKeys[0]` (`term` segue
  o item original; exceção explícita no `gen-vocabulary.md`), e o teste da
  transcrição considera pergunta guia e equivalentes. A seleção do item segue
  por posição: buscar o próximo item ilustrável exigiria marcar itens no texto
  do conteúdo, descartado por ora.
- **`imageableReason`.** Campo novo em `sectionQuestionSchema`, sempre
  preenchido nos formatos de imagem. O fallback `not_imageable` loga item,
  núcleo e motivo, e o `parsedOutput` do `llm_logs` (stage `gen-vocabulary`)
  guarda o mesmo.

---

## Nova atividade em modal

Data: 2026-10-28

Contexto: a criação em etapas no chat (nível, objetivo, assunto, ponto) escondia as opções e atrasava o início da prática. Tudo passa para uma modal única (Product-Rules Seção 15); o chat só recebe o resultado.

- **Sem estado de criação no chat.** Saem os intents `waiting_set_activity_domain|topic|focus` e `waiting_doc_replace`, o `intent_data` de fluxo, o cron de expiração (`processExpiredFlowIntents`) e o buffer de material de 45 s (`handleDocUpload`, `publishDocMerge`, `/api/queue/merge-doc`). Usuário parado num desses intents cai no fallback "pendingIntent sem handler" de `handleIncomingMessage`, que limpa e segue.
- **Comando passa pelo chat, resposta é mensagem de comando.** `nova atividade` (texto, voz, menu `/`, sidebar ou botão cujo rótulo é alias) é tratado no servidor como qualquer comando: a mensagem do usuário fica salva e a resposta é `sendCommand` (`message-sender-service.ts`), que só grava uma `Message` `role: assistant`, `content: ""`, `intent: "client_command"`, `activityId` nulo, `metadata.command = { action: "open_create_activity", payload: { prefill? }, replyTo: <externalId do usuário> }`. Sem `channel.sendMessage` e fora da contagem diária. Chega ao front pelo trigger de INSERT do Realtime, sem mudança no Supabase. Abrir direto no cliente foi descartado porque o histórico perderia quem pediu a atividade e como; o card com botão como resposta foi descartado porque repetia balões e pedia um toque a mais.
- **Execução no front.** `buildMessage` (`map-messages.ts`) preenche `Message.command` com `parseClientCommand` (`src/core/client-command.ts`, zod por action; action desconhecida vira `null` e é ignorada). As mensagens de comando ficam no estado (a resposta encerra o digitando e o timeout) e saem de `displayedMessages`. `LiveThreadClient` executa quando `consumeSentInSession(replyTo)` (`src/lib/session-sent-messages.ts`, `Set` em módulo por aba, alimentado em `handleSend`, `handleSendAudio` e `PracticePillProvider.sendCommand`) devolve true: cada envio aceita um único comando, então remontar o chat não repete, e reload, outra aba ou outro dispositivo não executam. Ação nova: entrada em `ClientCommandPayloads` (`src/types/client-command.ts`), schema em `PAYLOAD_SCHEMAS` e handler no mapa do `LiveThreadClient`.
- **API.** `POST /api/app/activities` (união por `source`): texto valida e responde `created`, `needs_more` (com `hint` e `examples`), `blocked`, `daily_limit`, `already_creating` ou `plan_expired`; a geração roda em `after()` (`createTextActivity`). Material chega como itens já extraídos.
- **Material sem estado intermediário.** `POST /api/app/activities/material/extract` lê um arquivo por chamada (limite de corpo da Vercel) e devolve o texto e um `messageId` pré-gerado; a imagem já nasce como `Media` ligada a esse id, e o texto da imagem é lido da `Media` na criação, nunca do cliente. Na criação, o Doc `pending`, as `Message` de arquivo e os `DocItem` são gravados de uma vez e `mergeDoc` roda em `after()`, sem fila nem espera.
- **LLM.** `generateActivityRequest` (`prompts/activity-request.md`, stage `activity-request`, `PROVIDER_STANDARD`) modera, checa suficiência e extrai objetivo, assunto, nível e focos; pulada para situação pronta não editada (`isSituationText`, seed em `src/content/activity-situations.json`). `generateTopicValidation` deixa de sugerir foco e fica só com revalidação e subtópicos. `generateFocusContent` recebe sempre as chaves resolvidas (até 3), sem classificar texto livre.
- **Coerência em código puro.** `resolveActivityRequest` (`src/core/activity-request.ts`): focos marcados primeiro e completa com os do texto até 3, sem nenhum vira `vocabulary`; nível do texto vale só para a atividade (o perfil recebe o do controle).
- **Trava e retry em `users.metadata`.** `lastActivityRequest` guarda o pedido resolvido para o botão "Tentar de novo", que vai pelo chat com `buttonId` `RETRY_NEW_ACTIVITY_BUTTON_ID` e é tratado em `handleIncomingMessage` (`retryActivityCreation`); `activityCreatingAt` (TTL `ACTIVITY_CREATING_TTL_MS`) e Doc `pending` recente barram uma segunda criação.
- **Arquivar depois de gerar.** A atividade anterior só é arquivada quando o conteúdo novo existe; antes, conteúdo vazio arquivava a atual e devolvia erro.
- **Modal padrão do produto.** `MODAL_*_CLASS` em `src/components/ui/dialog.tsx` (também usadas pelo `AlertDialog`): centralizada, com margem lateral no mobile, cantos `rounded-3xl`, fechar maior no canto e título `text-2xl` em negrito alinhado à esquerda. Botões dentro de modal ganham `MODAL_BUTTON_CLASS` (`rounded-xl`, `button.tsx`): o `Button` marca `data-slot="button"` e o `MODAL_CONTENT_CLASS` arredonda os que contém; `AlertDialogAction`/`Cancel` aplicam a classe direto. Contexto React foi descartado porque o `Button` também roda em server components. Fora de modal o `Button` não muda.
- **Sem migration.** Limpeza de usuários parados no fluxo antigo e das listas antigas de objetivo/assunto/ponto no histórico vai por script SQL manual em prod.

---

## Login com Google sobre a sessão própria

Data: 2026-10-26

Contexto: quem chega pelos anúncios abandona o login ao ver o campo de WhatsApp. O Google entra como primeira opção e a conta passa a poder existir só com e-mail (Product-Rules Seções 11.3 e 11.4).

- **Sem NextAuth.** A sessão já era própria (`fz_session`, jose) e o NextAuth em `src/auth.ts` estava sem provider e sem uso. Plugar o Google nele traria um segundo modelo de sessão. `google-auth-library` faz só o OAuth (URL, troca do código, PKCE) e a validação do `id_token`; a sessão continua em `setSessionCookie`.
- **Fluxo no servidor, Authorization Code + PKCE.** `GET /api/auth/google/start` gera `state`, `nonce` e `code_verifier` e grava tudo, com `redirect_to` e `timezone`, num JWT assinado no cookie `fz_google_oauth` (httpOnly, `sameSite: lax`, 10 min, path `/api/auth/google`). O callback confere `state` e `nonce`, exige `email_verified` e acha ou cria a conta por `users.email` em minúsculas (`findOrCreateUser`, mesma proteção de `P2002` do telefone). O `sub` do Google não é guardado.
- **Evento no cliente.** O GTM só recebe evento do navegador, e o callback é redirecionamento de servidor. Ele envia para `/login/google?event=sign_up|login&redirect_to=...`, que dispara `setUserId` e o evento com `method: "google"` e segue para o destino.
- **CHECK no banco.** `users_phone_or_email_check` (telefone ou e-mail) e `users_email_lowercase_check`, na migration `users_phone_or_email`. O Prisma não expressa CHECK, então o schema só tem comentário apontando para eles.
- **Navegador embutido.** Detecção por user agent (`src/core/embedded-browser.ts`) só no clique do Google. Android abre `intent://` sem `package` (navegador padrão) com `browser_fallback_url`; iPhone tenta `x-safari-https://` e, se a página continuar visível depois de 1,5 s, mostra a tela de copiar link. A URL leva `redirect_to` e os `CAMPAIGN_PARAM_KEYS` da URL atual ou, na falta deles, do cookie de atribuição (httpOnly, lido no servidor por `login/page.tsx`); no navegador externo o middleware grava o cookie de novo a partir da URL.
- **Fora do escopo:** pedir o número para conta só com e-mail; unir conta de telefone e conta de Google da mesma pessoa.

---

## Identidade do usuário em `users.phone` (fim de `user_channels`)

Data: 2026-10-26

Contexto: com a prática só na web e o WhatsApp restrito a notificação e código de acesso, `user_channels` (um registro por canal, com BSUID, username Meta e telefone) virou uma camada sem uso. A identidade passa a ser só o `User`, preparando o login com Google por `users.email`.

- **Telefone em `users.phone`:** `String? @unique`, no formato de `normalizePhoneToWaId`. Opcional porque um login sem telefone (Google) é previsto; sem telefone, o usuário só não recebe o lembrete diário. Login OTP, `wa_token` e o link do webhook resolvem por `findUserByPhone`; usuário novo nasce em `findOrCreateUserByPhone` (retry em `P2002` para login concorrente).
- **Backfill na própria migration** (`drop_user_channels_and_sections`), dentro de `BEGIN`/`COMMIT`: primeiro o telefone do canal `web`, que era o único usado por login e webhook; sem canal web, o do `whatsapp`, se nenhum outro User já tiver o número. Um User só-whatsapp com número já usado por um User web fica sem telefone; ele já era inacessível antes.
- **Dedup de mensagem:** `messages` perdeu `user_channel_id`; o unique de reentrega passou de `(user_channel_id, external_id)` para `(user_id, external_id)`.
- **Envio sem destino:** `sendAndSaveMessage` não recebe mais `to` nem `userChannelId`; passa o `userId` ao canal. Tudo que passa por ali vai para a web, que ignora o destino. O WhatsApp envia direto pelo telefone (`sendWhatsAppTemplate`, OTP, resposta do webhook).
- **`IncomingMessage.userId`:** as rotas web já têm o usuário autenticado; o `handleIncomingMessage` deixou de resolver ou criar usuário pelo canal.
- **Admin:** alvo dos comandos por telefone (`normalizePhoneToWaId`); BSUID e username deixaram de ser aceitos. O gate `WA_SUPPORT` compara com `user.phone`.
- **`sections` junto:** a tabela não tinha leitura nem escrita desde o fim dos tipos de conteúdo (Product-Rules Seção 3). Saíram na mesma migration a tabela, os enums `SectionType`/`SectionStatus`, `section_id` de `questions`/`llm_usages`/`llm_logs` e `activities.section_count`; no código, `sections.repo.ts`, `getFormatsBySectionType`, `gen-text.md`/`gen-exercise.md` e o parâmetro `sectionType` de `generateNextQuestion` e `validateGeneratedQuestion` (era sempre `"vocabulary"`; o stage do log continua `gen-vocabulary`). Os valores `open_text`/`open_question` do enum `QuestionFormat` ficaram, porque podem existir em perguntas antigas.
- **Fora do escopo:** `wa_id` brasileiro sem o nono dígito não casa com o número digitado com o 9, como antes.

---

## Resposta por voz na web

Data: 2026-10-23

Contexto: na web o usuário só respondia digitando. O pipeline de nota de voz do WhatsApp (download da Meta, Whisper, `handleIncomingMessage` com `isVoiceNote`) tinha sido removido do webhook em `09e00b8`; as peças continuavam no código, sem chamador. A resposta por voz (Product-Rules Seção 2) religa essas peças a partir da web.

- **Formato na captura, sem conversão no servidor.** `pickRecorderMimeType` (`src/lib/voice-recording.ts`) escolhe, nesta ordem, `audio/ogg;codecs=opus` (salvo como está), `audio/webm;codecs=opus` (remuxado para Ogg no cliente) e `audio/mp4` (AAC, salvo como m4a). Sem nenhum deles o microfone não aparece. O servidor aceita só `audio/ogg` e `audio/mp4` (`VOICE_ACCEPTED_CONTENT_TYPES`); o content-type do Storage e da `Media` é o real, para o Range request do iOS.
- **Remux com Mediabunny, cópia manual de pacotes.** `remuxWebmToOgg` (`src/lib/webm-to-ogg.ts`) lê os pacotes Opus do WebM e grava no Ogg com `EncodedPacketSink` + `EncodedAudioPacketSource`, sem decodificar. A API `Conversion` foi descartada porque traz toda a parte de transcode para o bundle. Mesmo assim o chunk tem cerca de 440 KB (113 KB gzip): carrega por `import()` só no caminho WebM, com pré-carga no início da gravação (`preloadVoiceRemux`). Plano B, se o tamanho incomodar: muxer próprio (parser EBML + páginas Ogg com CRC32), estimado em 250 linhas e 3 KB gzip.
- **Upload é a confirmação.** A rota existente `POST /api/app/messages/upload` ganhou `mediaType: "audio"`: valida, sobe para `answer-audio/<mediaId>.<ext>` e responde. Transcrição, criação da `Media` e `handleIncomingMessage` rodam depois, em `after()` (`processVoiceNote`, `voice-note-service.ts`). Falha do Whisper segue com transcrição vazia e cai no aviso de áudio sem fala, para o usuário não ficar sem resposta.
- **`Media` antes da `Message`.** O id da mensagem é gerado antes (`IncomingMessage.messageId`, `SaveMessageData.id`), a `Media` nasce com `parentType: message` e a `Message` já com `mediaId`. Assim o INSERT do realtime já leva o áudio e `linkAnswerAudio` (que roda antes do `saveUserMsg` na avaliação) referencia uma `Media` que existe. O upload duplicado de `storeAnswerAudio` saiu.
- **Duração salva.** `Media.metadata.duration` vem do Whisper (`verbose_json`) ou, sem ele, de `readAudioDuration`. Antes a duração da resposta por voz nunca era gravada.
- **Áudio sem fala.** `isUnusableTranscription` (`core/voice-note.ts`: sem nenhuma letra `\p{L}`, outro alfabeto ou alucinação conhecida do Whisper) é checado logo após o lock e antes do `parseMessage`. O pipeline antigo não tratava: transcrição vazia ia para a avaliação e gastava a pergunta. Outro alfabeto entrou em 26/11 depois de "Nice to meet you" voltar em coreano e ser reprovado; "Obrigado." sozinho continua passando, porque é resposta válida.
- **Extensão por helper único.** `audioExtensionForMime` mapeia `audio/mp4` para `m4a`, usado no Storage e no nome do arquivo enviado ao Whisper (antes saía `audio.mp4` direto do subtipo).
- **iOS.** `resume()` do `AudioContext` e `getUserMedia` saem síncronos no toque. A sessão de áudio, fixada em `playback` por `setupAudioUnlock`, vira `play-and-record` durante a gravação (`setRecordingAudioSession`) e volta no fim; a hipótese é que com `playback` o Safari não captura, ainda não confirmada em aparelho. `visibilitychange`, `stop`/`error` do `MediaRecorder` e `ended` da track encerram a gravação, e um timeout de segurança libera a UI se o `stop` nunca chegar. Todas as tracks param ao fim.
- **Restrições de captura e bitrate.** `VOICE_AUDIO_CONSTRAINTS` (`constants.ts`): `echoCancellation: false`, `noiseSuppression: true`, `autoGainControl: true`, `channelCount: 1`. Nada toca durante a gravação, então o cancelamento de eco só degrada a voz; no iOS ele coloca a captura no modo de chamada (áudio abafado, som de ligação). `VOICE_BITRATE = 64_000` fixo para Opus e AAC (antes 32 kbps no Opus). `channelCount` é ideal, não exato: com o eco desligado o Safari pode ignorar e entregar estéreo; isso não quebra, porque o remux copia os pacotes Opus usando o `decoderConfig` da própria faixa. Trade-off: no iPhone o ruído de ambiente fica um pouco mais presente em troca de voz natural. `setRecordingAudioSession` não foi alterado: ele só define a categoria `play-and-record`, não liga o processamento de voz; se o iPhone seguir abafado, é o primeiro suspeito (hipótese não confirmada em aparelho).
- **Ganho na gravação, só no iOS.** Com o cancelamento de eco desligado, o iPhone entregou o microfone sem ganho (silêncio perto de 0,001 e picos de fala perto de 0,1, -20 dBFS): o áudio salvo tocava muito abaixo do TTS e as barras da gravação ficavam pequenas na fala normal. No iOS o `MediaRecorder` grava a saída de `source -> GainNode (VOICE_IOS_GAIN) -> DynamicsCompressor (VOICE_LIMITER_OPTIONS) -> MediaStreamDestination`, e o medidor lê depois do limitador (janela de -38 a -8 dB). Só com o `AudioContext` em `running` (espera o `resume()` por até 300ms); contexto parado ou falha ao criar os nós grava o stream cru, para nunca gerar áudio mudo. Android e computador gravam o stream cru. Religar o cancelamento de eco foi descartado por voltar o som de ligação. Áudios antigos não são reprocessados. Ganho e janela são o ponto de partida, a calibrar com arquivos reais do aparelho.
- **Contexto parado (iOS).** Um print de 28/11 mostrou três gravações com 0:00, depois de barras zeradas na gravação. Causa provável, não confirmada em aparelho: o contexto `running` com o relógio parado, que não entrega amostra ao `MediaStreamDestination`. Antes de usar o ganho, `prepareGainContext` confere se o `currentTime` avança (até 300ms). Se não avançar, fecha o contexto compartilhado e grava o stream cru, sem ganho e sem barras; o toque seguinte cria outro contexto.
- **Arquivo preparado antes da bolha.** `handleSendAudio` roda `buildVoiceNoteFile` antes de criar a bolha otimista; erro vira só o toast `recording_failed`. `remuxWebmToOgg` falha com WebM sem pacote de áudio, e blob de 0 byte avisa pelo erro de captura `empty`. MP4 e Ogg não têm a checagem de pacotes. Falha ao carregar a lib de remux também cai no toast.
- **AudioContext compartilhado.** `src/lib/shared-audio-context.ts` saiu de dentro do `OggAudioPlayer`; o medidor de nível da gravação usa o mesmo contexto. O `AnalyserNode` passa por um ganho zero ligado ao destino porque o Safari não atualiza analyser solto.
- **Barras compartilhadas.** `WaveformBars` (`src/components/chat/waveform-bars.tsx`) é a marcação única das barras do `NativeAudioPlayer`, do `OggAudioPlayer` e da gravação ao vivo. O avatar do player (`AudioAvatar`) também é único: só o círculo com as barras, sem o selo do microfone, igual na bolha do bot e na do usuário. Em erro o player mantém as cores e fica com transparência, em vez de mudar para a cor de erro, que sumia sobre a bolha azul.
- **Voz não é comando.** Decisão revista em "Comandos sempre com barra": a transcrição segue direto como texto, para avaliação e `Message.content`.
- **Transcrição no INSERT.** A `Message` do usuário nasce depois da transcrição, então o primeiro broadcast já traz `content`; `map-messages` vira `transcription` (áudio do usuário, fora `isUnusableTranscription`) e `mergeServerMessage` aplica na bolha otimista. O `refreshMessages` preenche `transcription` por `externalId` se o broadcast se perdeu. O bloco que abre e fecha é `AudioRevealText`, o mesmo do "Ver tradução".
- **Segurar para falar.** `useHoldToRecord` (`src/hooks/use-hold-to-record.ts`): `pointerdown` captura o ponteiro e chama `start` sincrono; 300ms (`HOLD_THRESHOLD_MS`) com permissão `granted` entram no modo segurar; `pointerup`/`pointercancel` no modo segurar chamam `finish`. A permissão vem de `navigator.permissions.query("microphone")` (Firefox recusa o nome; ali vale a primeira gravação da sessão). O botão da direita é um elemento só (`ComposerActionButton`) em todos os papéis (mic, enviar texto, enviar áudio, "Solte para enviar"): se desmontasse no meio do toque, o iOS deixaria de entregar o `pointerup`. Pelo mesmo motivo ele não fica `disabled` em `requesting`. O `click` que sobra do toque é ignorado por 400ms (`shouldIgnoreClick`), e o click de teclado (`detail === 0`) grava no modo travado. No toque o `pointerdown` não é gesto de usuário pela especificação do HTML: o `resume()` do AudioContext é repetido quando a captura começa e no `pointerup`. `finish`/`cancel` em `requesting` descartam o pedido.
- **Bolha otimista toca o blob local.** O broadcast do realtime não traz o content-type da mídia; `mergeServerMessage` (`live-thread-client.tsx`) mantém o `blob:` e o content-type da bolha otimista. O reenvio usa o arquivo já preparado, guardado em `pendingFilesRef`.

---

## Composer do `/app` no celular: foco no play e crescimento até 4 linhas

Data: 2026-10-19

Contexto: nas perguntas de escuta o usuário ouve o áudio várias vezes enquanto escreve. Tocar no play fechava o teclado, e o composer mostrava só uma linha.

- **Foco:** `useKeepComposerFocus` (`src/hooks/use-keep-composer-focus.ts`), usado pelo `NativeAudioPlayer` e pelo `OggAudioPlayer`. O iOS move o foco no `mousedown` sintetizado depois do toque, e o `preventDefault` só no `pointerdown`, que já existia, não bastava. Play e pause cancelam `pointerdown` e `mousedown`. A barra cancela só o `mousedown` vindo de toque, porque no mouse é ele que inicia o arraste. Se o foco sair mesmo assim, `restoreFocus` devolve o foco ao textarea que estava focado, chamado **depois** do `handlePlayPause`. O `unlockAudioContext()`/`audio.play()` continua síncrono e em primeiro lugar no `click` (regra do `AudioContext.resume()` no gesto).
- **Enviar:** o botão de enviar também cancela `pointerdown` e `mousedown`, só no papel de enviar. Cancelando só o `pointerdown`, no iOS o primeiro toque apenas fechava o teclado e a mensagem só saía no segundo. O `handleSend` tira o foco depois do toque, então um toque envia e fecha o teclado.
- **Altura:** `useLayoutEffect` sobre o texto mede o `scrollHeight` e limita a `line-height × 4 + padding` lidos do `getComputedStyle`. Passando disso, `overflow-y: auto`. Não usamos `field-sizing: content` porque não existe em iOS antigo. A linha de botões passou para `items-end`, para clipe e enviar ficarem na base. A lista não fica atrás do composer porque o `thread.tsx` já observa a altura dele (`ResizeObserver`), aplica no `paddingBottom` e rola até o fim quando a conversa já estava no fim.

## Rolagem do simulador da home no toque

Data: 2026-10-19

Contexto: no celular, quem descia a home rápido e parava com o simulador no meio da tela passava a rolar o simulador (rolagem própria, 620px de altura) em vez da página e ficava preso vendo metade dele.

- `useInnerScrollGate` (`src/components/home/simulator/use-inner-scroll-gate.ts`) observa o shell com `IntersectionObserver`. A rolagem interna só liga com o shell 90% visível ou cobrindo 90% da altura visível; o segundo caso cobre telas menores que o shell, onde os 90% visíveis nunca chegam. Fora isso o painel fica com `overflow-y: hidden` e o toque rola a página.
- Só vale para `pointer: coarse`. No mouse a rolagem interna fica sempre ligada, como antes.
- Nas bordas, o encadeamento nativo de rolagem (sem `overscroll-behavior: contain`) devolve o gesto para a página. Botões e áudio não são afetados: muda só o `overflow`.

## Telefone no login: `libphonenumber-js` e código do país

Data: 2026-10-19

Contexto: a máscara própria do `/login` tratava o `55` de um número internacional (autofill do Chrome com `autocomplete="tel"`, número copiado de contato) como DDD e cortava o último dígito. O botão desabilitado dependia de um estado que podia ficar defasado do valor do campo.

- **Biblioteca:** `libphonenumber-js` direto, não o `react-phone-number-input`. No modo nacional, o componente dele lê o número colado como nacional e repetiria o bug com `+55…` e `5511…`. A lib dá o parse e a formatação; o visual é o `Input` do projeto (`src/components/shared/phone-input.tsx`). Bandeiras com `country-flag-icons`: a do Brasil estática e as demais em `import()` por país, para não carregar as 260 no login.
- **Um ponto só para o país:** `src/core/phone.ts` (cliente e servidor). O código do país vem dos metadados da lib. O padrão é `DEFAULT_PHONE_COUNTRY` (`constants.ts`), usado só quando o número chega sem código de país. Nenhum outro arquivo tem `55` fixo.
- **Formato gravado inalterado:** `normalizePhoneToWaId` devolve só dígitos, com o código do país (`5511987654321`), igual ao `wa_id`. O cliente envia E.164 (`toE164`); o servidor normaliza de novo.
- **Nono dígito:** não há regra própria; o número fica como veio. O `isValid()` da lib recusaria celular brasileiro sem o 9, que era aceito. `PHONE_NATIONAL_LENGTH_OVERRIDES` mantém o Brasil em 10 ou 11 dígitos nacionais; os outros países usam `isValid()`. O `isPossible()` não serve, porque aceita 8 ou 9 dígitos sem DDD.
- **Nacional antes do internacional:** sem `+`, o número é lido primeiro como nacional do país selecionado (DDD 55 existe). Só se não fechar, e se começar com o código desse país, ele é relido como internacional.
- **Webhook:** o `wa_id` sempre tem código do país e é normalizado como `+wa_id`. Para o Brasil o resultado é o mesmo. Um `wa_id` estrangeiro de 11 dígitos deixou de virar `55…`.
- **Validação no envio:** lê o valor do DOM (`inputRef`), não o estado, para cobrir autofill que não passa pelo `onChange`.

## Formatos de escuta (`audio_transcription`, `audio_translation`)

Data: 2026-10-09

Contexto: a prática era toda de leitura e escrita. O formato novo toca uma frase em inglês com o termo e o usuário escreve o que ouviu (ver Product-Rules Seção 4). Molde de arquitetura: `image_recognition`. `audio_translation` (escrever em PT o sentido da frase) entrou numa segunda entrega, na mesma estrutura: valor próprio no enum, bloco de exemplos próprio e as mesmas peças de geração, apresentação e score.

Decisões:

- **Status decidido pelo LLM, com regra estrita no bloco de exemplos.** O pedido original previa o status em código (normalização, diff por palavra e tolerância a typo de distância 1 "sem virar outra palavra válida"). A tolerância exigia um dicionário de inglês que o projeto não tem. A decisão foi revisada: a transcrição segue o mesmo fluxo de avaliação dos demais formatos, sem normalização nem diff em código, e o LLM é sempre chamado. A regra fica em `prompts/examples/audio_transcription.md`: ignora caixa, pontuação, espaços, apóstrofo, contração e número por extenso contra dígito; qualquer palavra diferente, faltando ou sobrando é erro, inclusive typo e homófono; partial só com 1 erro em frase de 6+ palavras. O bloco tem exemplos de borda (typo, homófono, contração, pontuação, número, palavra faltando). `answer-evaluation.md` ganhou a regra geral "a regra de status do bloco prevalece".
- **Feedback sem diff.** A primeira versão marcava a correção na frase (`~usuário~ *correto*`, pelo LLM). Foi removida: o feedback da transcrição é a frase limpa e fluida, no mesmo padrão da tradução. O bloco pede `feedback_text` sem marcação em qualquer status, e `cleanAudioFeedbackText` (`formatters.ts`) ainda descarta trecho `~...~` e marcadores caso o modelo marque mesmo assim.
- **O diff não migrou para a dica.** A dica da transcrição continua restrita a `homophone` e `connected_speech` e explica um erro específico em frase curta, sem reproduzir a frase corrigida nem listar divergências (regra e exemplos no bloco). Erro de digitação é `spelling`, silenciado; sem classe aplicável, sem dica.
- **Linha de feedback montada em código, igual nos dois formatos.** `formatFeedback` recebe o formato e, nos formatos de áudio, delega a `formatAudioFeedback`: abertura + resposta correta entre aspas + a outra língua em itálico entre parênteses, numa linha só. Transcrição: `"feedback_text" (_feedback_translation_)`; tradução: `"feedback_translation" (_feedback_text_)`. O código tira aspas que o modelo tenha posto e limpa marcação do lado em itálico, então a forma final não depende do modelo. Os blocos de exemplo fixam o conteúdo de `feedback_translation`: na transcrição, a tradução da frase limpa; na tradução, o primeiro item de `answerKeys`, idêntico. O `right_answer` não entra nessa linha.
- **Frase em `Question.question` e `Media.mediaTranscription`.** A geração devolve `question: ""` e `questionAudioText` (espelho de `questionImageDescription`), então as checagens de vazamento do `validateGeneratedQuestion` passam sem exceção. O código grava a frase em `question` (a avaliação recebe instrução + "Frase do áudio") e força `answerKeys = [frase]`. `formatQuestion` nunca usa `question` nos formatos de áudio: o `text` é só a instrução.
- **Tradução avaliada pelo sentido, referência exata vinda do código.** O bloco `prompts/examples/audio_translation.md` define a avaliação semântica (qualquer PT com o mesmo sentido; partial quando perde parte relevante). A geração devolve de 1 a 3 referências em PT em `answerKeys` (não forçadas em código, ao contrário da transcrição). O `feedback_text` é a frase em EN e o `feedback_translation` é o primeiro item de `answerKeys`, idêntico (regra do bloco), mostrado como resposta correta no feedback.
- **Coluna já existente.** `Question.questionAudioMediaId` (FK `Media`, `onDelete: SetNull`) existia desde a tabela `medias`, sem escrita. Foi reaproveitada; a migration só adiciona valores de enum (`QuestionFormat.audio_transcription`, `EvalTipClass.homophone`, `EvalTipClass.connected_speech`).
- **Mesmo formato do feedback.** `storeQuestionAudio` (`question-audio-service.ts`, clone de `storeQuestionImage`) usa `generateSpeech` e grava em `question-audio/<mediaId>.<ext>`, com a extensão vinda do mime que o vendor devolve (ver "Áudio TTS em AAC/MP4"); não existe formato por tipo de áudio.
- **Áudio da pergunta fora do score e do eixo Escuta** (substituído no score, ver "Nota da pergunta pela situação atual"; o eixo Escuta segue assim). O `playedAt` é gravado para todo áudio, mas `markMessageAsPlayed` só chama `recordFeedbackAudioPlayed` com `intent === "practice_feedback"`, e `countActivityAudios` filtra o mesmo intent. A separação usa o `Message.intent` que já existia (`practice_question` × `practice_feedback`), sem coluna nova; como o feedback era o único produtor de áudio, os números das atividades antigas não mudam.
- **"Ver tradução" travado explicitamente.** Na web, `map-messages` reconhece áudio de bot com `intent === "practice_question"` como `audioKind: "question"` e não anexa tradução nem `textFallback`; o `MessageBubble` ainda passa `translation={undefined}` ao player. Sem a trava, a tradução da avaliação (`feedbackTranslations[questionId]`) apareceria no player da pergunta depois da resposta.
- **Fallback desliga as duas famílias de mídia.** Se imagem ou áudio falham, `buildQuestionData` re-sorteia com `canUseImage: false` e `canUseAudio: false`: no máximo uma tentativa de mídia por pergunta.
- **Picker com família de áudio.** `AUDIO_QUESTION_FORMATS` (`constants.ts`) é a família; o picker a exclui inteira quando o último formato é de áudio (mesmo esquema do `CHOICE_FAMILY`) e quando o sorteio de `AUDIO_QUESTION_ROLLOUT_FRACTION` não permite. Fração separada da `AUDIO_ROLLOUT_FRACTION` do feedback.
- **Dica filtrada por formato em código.** `EVAL_TIP_CLASSES_BY_FORMAT` (`constants.ts`) + `isEvalTipClassAllowed` (`core/eval-tip.ts`): a transcrição só envia `homophone` e `connected_speech`; a tradução só `calque`, `near_synonym`, `literal_idiom`, `register` e `structure` (collocation fora); os demais formatos não enviam as duas de escuta. `spelling`/`none` seguem silenciadas e a dica em acerto continua restrita a `EVAL_TIP_ALTERNATIVE_FORMATS`.
- **Voz não avalia na transcrição.** Nota de voz numa pergunta `audio_transcription` salva a mensagem, envia `formatAudioQuestionNeedsText` e retorna sem avaliar; a pergunta continua pendente. Vale também para a resposta por voz da web (ver "Resposta por voz na web"). Na `audio_translation` a voz passa: o usuário ouve inglês e fala em português, então não repete o áudio; o Whisper detecta o idioma sozinho e a avaliação semântica já ignora grafia e acento.
- **WhatsApp sem mudança.** O canal envia só o áudio quando há `audioMediaId` (a instrução se perde); aceitável porque o canal não entrega prática.

---

## Limpeza de mídia pausada

Data: 2026-10-09

Contexto: a limpeza diária (`/api/cron/audio-cleanup`) apagava áudio de pergunta 30 dias após a atividade ficar `archived`/`cancelled` e imagens 90 dias após a criação. Com o `image_recognition` e os formatos de escuta, a mídia passou a ser a própria pergunta, reaproveitada em revisão e reexibição; apagar o arquivo deixaria a pergunta sem conteúdo.

Decisões:

- **Nenhuma mídia é excluída por enquanto.** `MEDIA_CLEANUP_ENABLED = false` (`src/lib/constants.ts`); com a flag desligada, a rota não chama `processAudioCleanup` nem `processImageCleanup` e responde `"paused"` nos dois campos.
- **O código continua.** `audio-cleanup-cron.service.ts` e as queries de elegibilidade ficam intactos. O cron segue agendado porque a mesma rota limpa os shortlinks expirados.
- **Para reativar:** antes de virar a flag, excluir do critério a mídia referenciada por perguntas ainda elegíveis para revisão (`questionAudioMediaId`, `questionImageMediaId`), ou aceitar que a pergunta perca a mídia.

---

## Áudio TTS em Ogg/Opus e player nativo

Data: 2026-10-09 (substitui a decisão de MP3 de 2026-10-07; substituída pela de AAC/MP4 de 2026-12-03)

Contexto: o Ogg/Opus não era nativo no Safari até o iOS/macOS 18.4, o que forçou o `ogg-audio-player.tsx`, que decodifica via Web Audio. Web Audio no iOS respeita a chave de silencioso (daí o `navigator.audioSession.type = "playback"` em `src/lib/audio-unlock.ts`) e tem bug conhecido do WebKit em rota Bluetooth (stuttering no CarPlay). A troca para MP3 tirou o Web Audio, mas o MP3 no player de mídia do iOS trava no início: medido em gravação de tela, o `playing` chega ~460 ms antes do som sair, o `currentTime` extrapola nesse intervalo e depois fica parado até o áudio real alcançar. Acontece também com o MP3 aberto direto numa aba (player nativo do navegador), na home com arquivo estático e no chat, então não é código nosso; é o [WebKit bug 181537](https://bugs.webkit.org/show_bug.cgi?id=181537). O mesmo teste com Ogg/Opus numa aba nativa toca fluido, e o `<audio>` nativo toca com o iPhone no silencioso.

Decisões:

- **Ogg/Opus como formato de geração** (`audio/ogg`, extensão `.ogg`): OpenAI `response_format: "opus"` e Google `audioEncoding: "OGG_OPUS"`, nativos nos dois, sem transcode. No WhatsApp volta a ser nota de voz.
- **Ogg toca no `<audio>` nativo** sempre que `canPlayType('audio/ogg; codecs="opus"')` aceita (Safari 18.4+, Chrome, Firefox). Sem Web Audio no caminho, sem unlock de silencioso e sem o problema do CarPlay.
- **`ogg-audio-player.tsx` só como fallback** para navegador sem Ogg nativo (iOS < 18.4), decidido pela fachada `custom-audio-player.tsx` após montar (`canPlayType`) ou por erro `SRC_NOT_SUPPORTED` do `<audio>` (`onUnsupported`).
- **Player nativo** (`native-audio-player.tsx`, dono do tipo `AudioPlayerProps`): a barra e o botão seguem o elemento `<audio>`. O rAF pinta o `audio.currentTime` só na variável CSS `--p` (sem setState por frame) e o texto do tempo e o slider seguem o `timeupdate`/`seeked`. Retomar e seek são nativos, sem lógica nossa. O fim não depende só dos eventos: no iOS o player ficou preso no ícone de pause com a bolinha no fim, e como o `pause` com `audio.ended` era ignorado, o botão não respondia. Agora esse `pause` finaliza, um `playing` com o elemento parado ou terminado é ignorado, e o rAF confere o elemento (terminado, pausado, ou parado a menos de 0,1s do fim por 500ms). **Trava inicial aceita:** do segundo play em diante o iOS arranca o `currentTime` na hora, o som só sai ~210 ms depois e o `currentTime` fica parado ~290 ms até o áudio alcançá-lo (medido em gravação de tela; o primeiro play é limpo; acontece também no player nativo do navegador, então não é código nosso nem formato). Uma timeline simulada (relógio próprio ancorado no `playing` com latência medida e correção contra o `currentTime`) foi implementada e **rejeitada**: acabava a trava, mas não ficava fluida nem precisa em retomadas. O player carrega ao entrar na tela (`preload="auto"` + `load()`, `none` fora da tela) e mostra o spinner no lugar do play só até ficar pronto (`canplay`/`loadeddata`, com timeout de 2 s porque o iOS ignora preload sem gesto), nunca no clique. O `OfflineAudioContext` decodifica só para dados (waveform por picos reais e duração real), sem saída de som, um decode por vez, só para player visível e nunca durante reprodução de outro áudio. Ao tocar um áudio ainda sem decode, o dele fura a fila e roda durante a própria reprodução, e as barras aparecem quando ficam prontas (antes ficavam em pontinhos até o fim).
- **Home:** os `.ogg` originais do simulador foram restaurados do git; os `.mp3` saíram.
- **Sem migração:** MP3 já gravado continua tocando no nativo (com a travada do iOS) até o job de limpeza (Seção 17 do Product-Rules).
- **Duplo clique no timer do áudio** abre o arquivo numa nova aba (download/compartilhar e teste do player nativo), nos dois players.

---

## Lembrete diário e reengajamento unificados

Data: 2026-10-01

Contexto: o lembrete diário de revisão mandava o link de login como texto no
corpo do template `daily_reminder_v2`, e teste real mostrou que até link em texto
puro de template abre no navegador embutido da Meta, quebrando o login
automático. O nudge por steps (h12 a d14, `Activity.lastNudgeStep` /
`lastNudgeAt`) estava comentado desde que a prática migrou para o web, e foi
desenhado para a cadência de 1h, que também está pausada. Com o pricing da Meta
de 1/out/2026 (1.000 mensagens de serviço grátis por número por mês), uma
resposta de sessão depois do template não tem custo relevante.

Decisões:

- **Um cron só, sem estado de nudge.** O cron `/api/cron/daily-reminder`
  (`daily-reminder-cron.service.ts`, mesmo slot de 30 min no `timezone` +
  `dailyReminderTime` do usuário) calcula `daysSince(lastInteractionAt ??
  createdAt)` da Activity ativa e decide em `pickEngagementReminder`
  (`src/core/engagement-reminder.ts`): 0 a 6 dias, `daily_reminder_revision_v2` ou
  `daily_reminder_v2` conforme `countSm2EligibleQuestionsByUser`, só com
  `dailyReminderEnabled`; 7 e 14 `nudge_days` (param = dias), ignorando o toggle;
  resto nada. Por isso o filtro `daily_reminder_enabled = true` saiu do SQL de
  slot e foi para o core. `daysSince` é em blocos de 24h, e como o cron roda uma
  vez por dia no mesmo horário cada número aparece uma vez.
- **`lastInteractionAt` continua em `Activity`.** Já é gravado em toda
  avaliação (`right`, `wrong`, `partial`) em `message-service.ts`, que vira o
  reset natural. Sem campo novo em `User`.
- **Drop de `lastNudgeStep` / `lastNudgeAt`** (migration
  `drop_activity_nudge_fields`), junto com `NUDGE_STEPS`,
  `NUDGE_THRESHOLDS_MS`, os pools de nudge livre e o bloco comentado de nudge em
  `activity-cron.service.ts`. A cadência comentada continua lá.
- **Dedup diário por `Notification.kind`.** O `kind` passa a ser o nome do
  template, e a busca de candidatos exclui quem já tem qualquer um dos três
  kinds (`ENGAGEMENT_REMINDERS`) no dia, mantendo uma mensagem por dia.
- **Template sem link, Quick Reply cai no catch-all.** Os três templates
  (`formatEngagementReminder` em `formatters.ts`, texto de referência) têm um
  único botão Quick Reply criado na Meta, e o envio continua só nome + body
  params (`sendWhatsAppTemplate`, sem component de botão). O webhook WhatsApp
  já não roda pipeline nenhum (desde a remoção do simulador) e responde
  `formatWhatsAppRedirect(link)` a qualquer mensagem, então o clique não precisa
  de payload nem handler por origem.
- **Link do catch-all.** `resolveWhatsAppAccessLink`
  (`wa-login-link-service.ts`) procura o User pelo telefone normalizado
  (`findUserByPhone(phone)`); achou, link assinado de login
  automático; não achou ou o `wa_id` não normaliza (BSUID/username), `/app`
  fixo. O caso sem normalização antes recebia erro genérico.
- **Cache do link assinado em `User.metadata`.** `signedLinkToken` guarda o
  código do shortlink (é o que fica na URL `/r/<code>`) e
  `signedLinkExpiresAt` a validade do token (24h). `getOrCreateWaLoginUrl`
  reusa enquanto válido; senão gera e sobrescreve os dois.
- **`updateUserPendingIntent` passou a fazer merge.** Antes sobrescrevia o
  `metadata` inteiro (`{ intent_data }` ou null) em quase toda mensagem web, o
  que apagaria o cache. Agora troca só a chave `intent_data` e preserva o resto.

---

## Passos de captura como lista de opções

Data: 2026-09-30

Atualização 2026-10-28: objetivo, assunto e ponto saíram do chat (ver "Nova atividade em modal"); só o nível, pelo comando `nivel`, continua como passo de captura.

Contexto: nível (e comando `nivel`), objetivo, assunto e ponto mostravam as
opções numeradas no `text`, com os atalhos "Primeira opção" / "Escolha para
mim" como botões. Como a web já tem lista com seleção por toque e estado
(`choice`/`image_recognition`), os passos passam a usar a mesma lista, para o
onboarding ficar mais rápido. O WhatsApp entrega o mesmo de antes.

Decisões:

- **Opções no `interactive` como fonte.** Um botão por opção
  (`<passo>_option_<n>`), `isOptionList: true`, persistido com a lista
  completa. A web renderiza e reidrata a partir dele.
- **Texto neutro de canal.** `text` = `interactive.body` = cabeçalho de
  progresso + enunciado + aviso de cancelar, sem opções nem "informe o
  número". O texto todo fica em cima e as opções embaixo, em qualquer canal;
  no WhatsApp o aviso de cancelar passa a vir antes da lista numerada.
- **Canal monta a apresentação.** `isCaptureStep` diferencia os passos de
  `choice`/`image_recognition`. No WhatsApp: até 3 opções viram reply
  buttons nativos; acima disso, `formatCaptureStepOptionsText` (corpo,
  opções com emoji e instrução de número) com os atalhos como botões.
  Rótulos dos atalhos em `PICK_SHORTCUTS` (`constants.ts`), compartilhados
  com o parser.
- **Clique segue o caminho da opção.** A web envia `buttonId` e `messageId`.
  `applyCaptureStepSelection` (`message-service.ts`) só aceita se a mensagem é
  do usuário, `assistant` com `isOptionList` (`findOptionListMessageById`), e
  se `resolveOptionIndex` (`core/parser.ts`) confirma botão existente, lista
  livre e rótulo igual à opção atual do passo. A checagem de rótulo barra o
  clique numa lista de outro passo ou de um fluxo anterior. A posição vira
  `String(index + 1)` para objetivo/assunto/ponto (mesmo caminho do número
  digitado; no ponto, número único = chave conhecida, sem reclassificar) e o
  rótulo do nível para o nível (mesmo caminho do reply button do WhatsApp).
  Sem validação, o texto (rótulo) segue exatamente como digitado.
- **Gravação única e idempotente.** `markOptionListSelection` grava
  `disabled`/`selectedId` e não faz nada se a lista já está travada. Usada pela
  avaliação (`markOptionListAnswered`) e pelo clique nos passos. No passo, roda
  só no ramo que processa a resposta (depois da supressão e dos ramos de
  comando/cancelar) e antes do `saveUserMsg`, que é o sinal de reconciliação
  da web. Texto digitado não grava estado.
- **Escolha única.** A lista da web é de escolha única nos quatro passos. A
  combinação de até 2 pontos fica no texto livre (e no número digitado no
  WhatsApp). Sem seleção múltipla.
- **Consequência aceita.** Se a geração do ponto falhar depois do clique, a
  lista já está travada e a nova tentativa é por texto.

---

## Indicador de digitando controlado pelo servidor

Data: 2026-10-01

Contexto: o "digitando" da web era deduzido pelo cliente (última mensagem do
usuário, até 45s, com 900ms segurando a resposta) e sumia assim que o feedback
chegava, mesmo com a próxima pergunta ainda sendo preparada. Regra de produto
em Product-Rules Seção 19.

Decisões:

- **Contrato por canal.** `MessageChannel.notifyTyping(userId, { replyToMessageId })`
  e `notifyTypingStop(userId)`. Web emite `typing:start`/`typing:stop` no tópico
  `messages-<userId>`; WhatsApp chama a Cloud API com `status: "read"` +
  `typing_indicator` usando o wamid recebido. Sem wamid (fluxos de fila, cron,
  onboarding pela web) e no stop, o WhatsApp é no-op. Falha no aviso só loga:
  é cosmético e não pode derrubar o envio.
- **Broadcast via REST.** Não há client Supabase no servidor;
  `realtime.vendor.ts` faz `POST /realtime/v1/api/broadcast` com a service key,
  `private: true`. As mensagens continuam chegando pelo trigger de INSERT/UPDATE.
- **Pausa conhecida: `waitBeforeSend`** (`message-sender-service.ts`) substitui
  todo `delay` entre mensagens sequenciais. Pausa abaixo de
  `MIN_DELAY_FOR_TYPING_MS` sai em silêncio; acima, espera e acende o indicador
  nos últimos `TYPING_LEAD_MS`. O padrão foi de 3s para 4s para mostrar o
  indicador (1.5s em silêncio + 2.5s digitando), cobrindo o intervalo antes do
  áudio, depois de `praticar` e entre pares que antes saíam colados (dica e
  próxima pergunta, cancelamento e orientação, nível e objetivo). O onboarding
  ficou em 2s, de propósito sem indicador.
- **Duração incerta: chamada direta.** `channel.notifyTyping(...)` na linha
  antes da operação (avaliação, `generateQuestionIfPoolNotFull`, validação de
  tema, geração de conteúdo, extração de material, gráfico de conclusão de
  rodada, resumo de retomada). Sem heartbeat e sem wrapper tipo `withTyping()`.
  Na geração de pergunta, que pode passar dos 25s com imagem,
  `generateQuestionIfPoolNotFull` recebe um `TypingTarget` opcional e renova o
  aviso antes de `storeQuestionImage` e antes do formato de fallback: é aviso
  por etapa, não timer.
- **Stop num ponto só.** O `finally` que já envolvia `handleIncomingMessage`
  chama `notifyTypingStop` quando nada foi enviado. Para saber disso sem flag em
  cada envio, a função embrulha o canal com `trackChannelSends`, que marca o
  primeiro `sendMessage`/`sendTemplate` concluído (helpers recebem o mesmo
  canal, então contam também). Fluxos fora desse handler dependem do TTL.
- **Cliente reativo.** Liga em `typing:start`; desliga em mensagem nova do bot,
  `typing:stop` ou TTL de 25s. Eventos da mensagem do usuário e `UPDATE` não
  desligam: na web a mensagem do usuário é salva depois da avaliação e a seleção
  da lista gera `UPDATE`, então apagariam o indicador no meio da espera. A trava
  do composer (`REPLY_WAIT_TIMEOUT_MS`) é independente e ficou como estava.
- **Sem polling de fallback.** A reconexão do Realtime já busca mensagens de
  novo a cada `SUBSCRIBED`.
- **`UPDATE` só mescla mensagem já carregada, nunca insere.** O trigger dispara
  em todo `UPDATE` de `messages`, inclusive de mensagem antiga: quando a
  pergunta avaliada volta na revisão, `reopenQuestion` regrava o voto da
  mensagem do feedback anterior com o `snapshotId`, e o cliente acrescentava
  essa mensagem de outro dia no fim do chat, antes da pergunta nova. O hook
  passa o tipo do evento e `handleRealtimeEvent` descarta `UPDATE` de mensagem
  fora da memória; ela aparece no lugar certo ao carregar as antigas. O
  servidor segue gravando o `snapshotId` na mensagem antiga.

---

## Estado da seleção nas listas de opções

Data: 2026-09-30

Contexto: em `choice` e `image_recognition`, os botões da web continuavam
iguais e clicáveis depois da resposta, sem mostrar a opção escolhida. Ajuste
só de UX: avaliação, feedback, SM-2 e score não mudam.

Decisões:

- **Estado no próprio `interactive`.** `disabled` e `selectedId` opcionais no
  jsonb da `Message`, sem coluna nova, sem migração e sem backfill.
- **Escrita só na avaliação.** `markOptionListAnswered` (`message-service.ts`)
  roda logo após o `updateQuestion` e antes do `saveUserMsg`. Nenhum outro
  caminho (comando, fluxo de nova atividade, limite, supressão) toca a
  mensagem.
- **Alvo por `question_id`.** Mensagem `assistant` com `isOptionList`, a mais
  recente sem `disabled` (a pergunta pode ter sido reenviada). Segunda
  avaliação não acha mensagem livre e não faz nada.
- **Resolução da opção em código, não no LLM.** `resolveSelectedButtonId`
  (`src/core/parser.ts`): `buttonId` enviado pela web se existir na mensagem,
  senão número via `parseNumericSelection`, senão texto normalizado; sem
  correspondência grava só `disabled`.
- **Cliente antecipa e reconcilia.** O POST processa em `after()` e não diz
  se houve avaliação. O sinal é a ordem de escrita: quando o INSERT da
  mensagem do usuário chega pelo realtime, o estado da lista já é final, então
  o cliente faz `refreshMessages` e descarta a seleção otimista (servidor
  vence). Falha no POST reverte na hora. UPDATE de mensagem de bot já
  conhecida passa a fazer merge do `interactive` por id, sem re-render quando
  o valor é igual.

---

## Padronização do armazenamento de mídia

Data: 2026-09-29

Contexto: o `image_recognition` estreou o caminho `question-image/<mediaId>.png`.
As demais mídias seguiam padrões soltos (`feedback/<questionId>_<ts>.ogg`,
`answer/<questionId>_<ts>.<ext>`, `ocr/<ulid>.<ext>`,
`charts/activity-completed/<ulid>.png`), e os charts não eram referenciados
por nenhuma coluna: o pentágono do histórico era achado por prefixo de caminho.

Decisões:

- **Toda mídia nova em `<pasta>/<mediaId>.<ext>`**, via `buildMediaPath`
  (`src/lib/utils.ts`), com uma constante por pasta em `src/lib/constants.ts`:
  `FEEDBACK_AUDIO_FOLDER`, `ANSWER_AUDIO_FOLDER`, `OCR_IMAGE_FOLDER`,
  `QUESTION_IMAGE_FOLDER` e `CHART_FOLDER`. O pentágono e o gauge dividem a
  pasta `chart`; o que diferencia os dois é a coluna que aponta para cada um.
- **`mediaId` gerado antes do upload** (`ulid()`) e passado como `id` no
  `createMedia`, para o nome do arquivo ser o id da Media. No OCR, a rota de
  upload gera o id e o repassa no `mediaMetadata` até o `saveImageMedia`
  (`message-service.ts`), que cria a Media depois.
- **`Activity.chartCompletedMediaId` e `Activity.chartRoundMediaId`**, com FK
  para `Media` (`onDelete: SetNull`), no mesmo padrão das colunas `*MediaId`
  da `Question`. Gravadas pelo `chart-service` logo após salvar o chart;
  regenerar um chart sobrescreve a coluna com o mais recente.
- **Sem backfill.** Mídias antigas ficam nas pastas antigas.
  `findClosingSummaryMedia` usa `chartCompletedMediaId` quando existe e mantém
  o fallback por prefixo `charts/activity-completed/` só para atividades
  arquivadas antes da coluna.
- **A limpeza não depende de pasta.** `processImageCleanup` e
  `processAudioCleanup` filtram por `mediaType`, então pegam as pastas novas e
  antigas igualmente.

---

## Formato de pergunta `image_recognition`

Data: 2026-09-29

Contexto: a prática estava textual demais. O novo formato mostra uma imagem
gerada que ilustra o termo e o usuário escolhe a opção que ela representa
(ver Product-Rules Seção 4).

Decisões:

- **Formato próprio derivado do `choice`, não uma variação dele.** Reaproveita
  a mecânica (opções em `questionOptions`, embaralhamento em
  `sanitizeQuestionData`, avaliação binária), mas tem valor próprio no enum
  `QuestionFormat`, bloco de exemplos próprio
  (`prompts/examples/image_recognition.md`) e montagem própria em
  `formatQuestion`.
- **Opções renderizadas pelo canal.** Choice e image_recognition devolvem só
  o enunciado em `text` e as opções em `interactive.buttons` com
  `isOptionList: true`. O WhatsApp (limite de 3 botões e 20 chars) anexa a
  lista numerada (`formatNumberedOptions`) ao texto ou à legenda da imagem; a
  web salva só o enunciado e o cliente desenha os botões. A avaliação monta a
  pergunta com a lista numerada para o LLM mapear respostas como "2".
- **`imageable` decidido na própria geração on-demand.** A mesma chamada
  `generateNextQuestion` devolve `imageable` e `questionImageDescription`
  (campos nullable em `sectionQuestionSchema`, `null` nos demais formatos).
  Sem chamada extra de classificação antes de gerar.
- **Descrição da cena + guia de estilo fixo.** A descrição gerada fala só da
  cena, com o termo no ambiente real onde aparece e em uso quando faz sentido
  (objeto solto em fundo vazio fica ambíguo); o estilo visual (foto realista,
  pessoas reais, sem texto) vem de `prompts/question-image.md`, anexado pelo
  `image.vendor`. Foto em vez de ilustração porque a prática é de uso real, e
  quanto mais perto do real, mais a imagem ajuda. Sem chamada de visão para
  validar a imagem gerada depois. A descrição fica em
  `Question.questionImageDescription` e em `Media.mediaTranscription`, como
  auditoria do que originou a imagem.
- **`image.vendor` separado do `llm.vendor`.** Mesmo padrão do `tts.vendor`:
  entra a descrição, sai o arquivo (`gpt-image-2.5-flare`, qualidade `low`,
  landscape 1536x1024 por padrão ou square 1024x1024, JPEG com compressão 80;
  a composição entra como adendo no fim do prompt e largura/altura vão em
  `Media.metadata`). Cada chamada é registrada em `llm_logs` (stage
  `question-image`, sem o base64 no `output`) e em `llm_usage`
  (`question_image`).
- **Fallback para outro formato, não para texto da mesma pergunta.**
  `imageable: false`, falha na geração da pergunta, do vendor, do upload ou do
  registro de mídia fazem `buildQuestionData` (`activity-cron.service.ts`)
  sortear outro formato para o mesmo bloco de conteúdo, com
  `console.warn` do motivo. Rollout por `IMAGE_QUESTION_ROLLOUT_FRACTION`,
  mesmo padrão de `AUDIO_ROLLOUT_FRACTION`.
- **Rotação balanceada no picker.** O sorteio uniforme fazia o
  image_recognition quase sumir: o item da pergunta é fixo por posição, o
  formato era sorteado às cegas e item abstrato cai em fallback. Agora
  `pickNextFormat` sorteia só entre os formatos permitidos com menor contagem
  na atividade (`countQuestionFormatsByActivity`). Fallback não gera pergunta,
  então o image_recognition atrasado tem prioridade nas perguntas seguintes.
  Custo aceito: em material quase todo abstrato, uma geração extra por
  pergunta até aparecer um item ilustrável (melhoria em Product-Backlog item 5).
  Revisto em 2026-10-31: o fallback passou a contar como aparição e o
  image_recognition perdeu a prioridade (ver "Formato `image_transcription`").
- **Adjacência com `choice` imposta no picker.** `pickNextFormat` sorteia
  entre os formatos restantes, então a ordem do array sozinha
  não impediria a sequência. O picker exclui a família de escolha inteira
  (`choice` e `image_recognition`) quando o último formato é de escolha. No
  array, `image_recognition` fica no índice 2, a posição mais distante de
  `choice` (distância 3 na ordem linear e circular).
- **Avaliação por LLM, igual ao choice.** O pedido original previa avaliação
  determinística, mas o choice já é avaliado pelo `generateAnswerEvaluation`,
  que também gera `feedback_text`, tradução e dica de erro. O status
  determinístico não economizaria chamada e abriria um caminho novo no
  `message-service`. O botão da web envia o texto da opção como resposta.
- **Imagem salva em `question-image/<mediaId>.png`**, primeira mídia na
  convenção `<pasta>/<mediaId>.<ext>`, depois estendida às demais (ver
  "Padronização do armazenamento de mídia"). O path é derivado do
  `questionImageMediaId`, então `formatQuestion` segue puro.
- **Imagem de pergunta é Media `image` como as demais.** Sem tipo próprio:
  entra no `processImageCleanup` junto com OCR e charts, cujo TTL passou de
  30 para 90 dias (`IMAGE_CLEANUP_TTL_DAYS`). `processAudioCleanup` passou a
  filtrar `mediaType: "audio"`; antes buscava toda mídia de pergunta e teria
  apagado a imagem junto com o áudio, pelo critério de status da activity.

---

## Atribuição de origem (UTM) no cadastro web

Data: 2026-09-22

Contexto: `User.source`/`sourceData` só eram gravados de verdade no login web
por telefone, sempre hardcoded como `source: "site"`. Com a entrada 100% web
(o webhook do WhatsApp não cria mais conta, só redireciona pro app), não
havia nenhuma captura de UTM/referrer em lugar nenhum do app.

Decisões:

- **Last-touch, cookie de 30 dias (`fz_attribution`).** A última campanha
  que trouxe a pessoa é a que conta; o middleware (`src/middleware.ts`)
  grava o cookie sempre que a URL traz `utm_*`/`gclid`/`fbclid` (substituindo
  o anterior) e, sem esses params, só grava se o cookie ainda não existir.
  Vale em qualquer rota, inclusive nas respostas de redirect. O cookie não é apagado depois de gravado o cadastro,
  fica disponível pra eventos futuros (ex: primeira assinatura paga).
- **Taxonomia de `source`:** `meta_ads`, `google_ads`, `direct`,
  `organic_search`, `referral`, ou o valor literal de `utm_source` quando
  presente sem indicar mídia paga (ex: `newsletter`). Ver
  `src/core/attribution.ts` (`resolveSource`) para as regras exatas.
- **`resolveSource()`/`AttributionCookie` em `src/core/attribution.ts` é o
  ponto único de resolução**, função pura sem I/O, pensada pra ser reaproveitada
  se o canal WhatsApp voltar a criar conta — hoje só há um caminho ativo de
  cadastro (login web por OTP), então não há duplicação de lógica a resolver
  agora, só o ponto de extensão.
- **Indicação de professor ficou fora.** Não havia implementação nenhuma
  (sem campo no `User`, sem registro de professores, sem extensão de trial),
  só uma regra documentada. Produto é B2C por enquanto — a regra e as menções
  ao canal de parceria com professor saíram de `Product-Rules.md` e
  `Product-Brief.md` junto dessa mudança.
- **Identificação de usuário no GA4 via `dataLayer.push`, não `gtag.js`.**
  Não existe `gtag.js` carregado no app, só o container GTM. Em vez de
  carregar um `gtag.js` novo em paralelo (risco de contagem duplicada),
  `setUserId` (`src/lib/analytics.ts`) empurra `{ user_id }` (sem `event`) no
  `dataLayer`, e os eventos de funil (`sign_up`, `login`, `begin_checkout`,
  `purchase`) saem por `track()`, tipado por mapa de eventos GA4, sem dado
  pessoal. A configuração do lado do GTM/GA4 (variável de
  Data Layer + campo User-ID na tag de configuração, recurso User-ID
  habilitado na propriedade) é feita no console, fora deste repo.

---

## Banner de revisão pendente (`/app`)

Data: 2026-09-17

Contexto: aviso fixo no chat de prática avisando o usuário que existem
perguntas elegíveis por revisão espaçada aguardando resposta, com botão que
inicia a sessão intensiva (ver Product-Rules Seção 8.3).

Decisões:

- **Banner fixo, sem opção de dispensar manualmente.** Não existe um "x" pra
  fechar o banner sem praticar. Ele só some quando a sessão intensiva começa.
- **Contagem calculada de forma síncrona no carregamento do server component**,
  junto do mesmo `Promise.all` que já busca as mensagens da página. Decisão
  deliberada de não introduzir um fetch client separado por ora, pra manter o
  carregamento da página em um único caminho. Revisar para async/streaming só
  se algum dado real de performance justificar depois, não antecipar.
- **Número exibido cru, sem truncamento tipo "9+".** O volume real do produto
  (pool de até 25 perguntas por atividade, revisão espaçada limitando
  concorrência) não passa de duas casas, então não há necessidade de lógica de
  abreviação.
- **Reaproveita `countSm2EligibleQuestions`** (`src/repo/questions.repo.ts`),
  mesma regra de elegibilidade da variante por usuário
  (`countSm2EligibleQuestionsByUser`) usada no lembrete diário via WhatsApp
  (`daily-reminder-cron.service.ts`), sem somar perguntas com `status: "pending"`
  — essa contagem na prática nunca passa de 0 ou 1 por Activity e não faz parte
  da definição de "dívida de revisão" já documentada no produto.

## Pill "Praticar" (`/app`)

- **Fonte única do estado:** `Activity.intensiveUntil`. Já é reiniciado a cada pergunta enviada e setado no `practice_now`, então "dentro da janela de 15 min desde a última pergunta" equivale a `intensiveUntil > now`. Não há campo novo nem uso de `Question.updatedAt`.
- **Limite diário:** `canPracticeToday(..., true)` em `src/core/practice-pill.ts`, mesmo cálculo do `practice_now`.
- **Estado compartilhado:** `PracticePillProvider` envolve sidebar, header e página no layout, porque o header fica fora do `LiveThreadClient`. A thread registra `handleSend` como sender, então o clique segue o mesmo caminho do banner (que some sozinho).
- **Realtime:** reaproveita a única assinatura de `useRealtimeMessages`; mensagem nova ou reconexão chama `GET /api/app/practice-state`.

## Dica em acerto (`EvalTipClass.alternative`)

- **Enum:** `alternative` foi adicionado a `EvalTipClass` (banco) e ao zod de `answerEvaluationSchema`. `none` e `spelling` continuam só no zod, nunca persistidos.
- **Gate no código, não no prompt:** o prompt de avaliação não sabe o formato. Em `message-service.ts`, o `silent` agora também bloqueia quando `evalStatus === "right"` e não vale `alternative` + formato em `EVAL_TIP_ALTERNATIVE_FORMATS` (`src/lib/constants.ts`: recall, recall_inverted, gap_fill, scenario) + `hasAlternativeKeyInTip` (`src/core/eval-tip.ts`): a dica cita, normalizada, uma answerKey diferente da resposta do usuário.
- **Correção (2026-10-09):** a primeira versão quase nunca disparava. Os exemplos de feedback (`recall`, `gap_fill`, `scenario`) mandavam usar "o primeiro termo de answerKeys", o que vencia a regra do prompt e trocava a forma do usuário pela esperada; a classe `alternative` exigia uma key diferente do usuário **e** do right_answer (um terceiro termo); e o gate `answerKeys.length > 1` cortava acerto por equivalência com uma key só. Agora, em right, `right_answer` e a frase do feedback usam a forma do usuário, as fórmulas citam "o termo de right_answer", e `alternative` vale para qualquer key diferente do que o usuário escreveu, citada literalmente na dica.
- **Descarte total:** quando silenciada, a dica some inteira (`evalTip` e `evalTipClass` nulos). Antes, com classe `none`/`spelling` só a classe era anulada e o texto ainda seguia.
- **Sem efeito no status nem na nota:** status e score da pergunta não leem a dica. Envio e ordem (feedback, áudio, dica) inalterados.
- **Efeito no SM-2 (2026-10-22):** acerto com `eval_tip_class` `alternative` e resposta fora das answerKeys (`isAnswerInKeys`, `src/core/eval-tip.ts`, mesma normalização do `hasAlternativeKeyInTip`) passa `isAlternativeAnswer` ao `calcSm2`, que mantém o fator de facilidade (delta 0, equivalente ao q=4 do SM-2 clássico; acerto normal é +0.1, o q=5) e calcula o intervalo normalmente. Usa a classe crua da avaliação, não o gate de envio da dica: vale também em formatos onde a dica é silenciada. Quem respondeu uma das answerKeys, mesmo havendo outra, segue com +0.1. A comparação não cobre flexão; o prompt já não devolve `alternative` para variação de flexão.

## Origem da pergunta na avaliação (`{content_origin}`)

- **Fonte:** `Doc.source` (`DocSource`: `upload` | `generated`), lido do `practiceDoc` que `message-service.ts` já carrega antes da avaliação. Sem campo novo nem query extra.
- **Valor cru do enum:** `generateAnswerEvaluation` recebe `contentOrigin: DocSource` e substitui `{content_origin}` direto, sem mapear para outro vocabulário. O prompt usa os mesmos nomes do banco (`generated`, `upload`), então valor novo no enum chega sem mudança de código.
- **Sem origem desconhecida:** a coluna é `NOT NULL DEFAULT 'upload'` e entrou na mesma migration (`20260721150709_gen_content_data`) que criou o fluxo de conteúdo gerado; docs anteriores são de fato upload. O parâmetro é obrigatório, então o placeholder nunca chega literal ao modelo.

## Exportar bolha do chat como PNG

- **Gatilho:** duplo clique ou botão de exportar na bolha (`message-bubble.tsx`), que chama `exportBubbleAsPng` (`src/lib/export-bubble.ts`), baseado em `html-to-image`.
- **Clone off-screen:** a bolha viva nunca é alterada. O export clona o nó, posiciona fora da tela (`position: fixed; left: -10000px`, sem `visibility: hidden`, que a lib copiaria e deixaria a imagem invisível) e renderiza o clone.
- **Imagem via `?inline=1`:** `/api/app/media/<id>` responde 302 para uma signed URL do Supabase (cross-origin), e o fetch interno do `html-to-image` falha em silêncio. No clone, o `src` das imagens ganha `MEDIA_INLINE_PARAM` (`buildMediaUrl(id, { inline: true })`) e a rota devolve os bytes via `downloadFile`, na mesma origem. Sem o parâmetro o comportamento é o redirect.
- **Fonte:** o Figtree (`next/font`) tem nome e URL hasheados; o embed automático falha. `getFontEmbedCSS(clone)` é passado como `fontEmbedCSS`.
- **Renderização dupla:** quando há `img`, o `toPng` roda uma vez de aquecimento (descartada). Na primeira renderização o data URL da imagem ainda não foi decodificado dentro do SVG e sai em branco.

## Assinatura recorrente (`subscriptions`)

- **Acesso × pagamento:** `User` é o dono do acesso (`planCode`, `planStatus`, `planExpiresAt`) e a única fonte lida por `canPractice`. A tabela `subscriptions` (model `Subscription`, 1:N com `User`) é dona do pagamento e nunca é consultada para liberar ou bloquear. Cortesia e acesso manual são gravados direto no `User`.
- **Uma linha por assinatura:** cancelar e assinar de novo gera outra assinatura na Stripe, logo outra linha. A assinatura atual é a mais recente (`findLatestSubscriptionByUser`, índice `[userId, createdAt]`). Período pago por fora vira linha cadastrada manualmente, sem `paymentSubscriptionId`.
- **Colunas sem fornecedor:**
  - `paymentProvider` e `paymentMethod` são texto livre, não enum. O provider é `stripe` ou qualquer valor para pagamento recebido por fora. O método é `card_credit` ou `card_debit` (a partir de `card.funding`), ou o `type` do método; por fora, `pix`, por exemplo.
  - `amount` é inteiro em centavos e `currency` é texto, com padrão `BRL`. O valor é gravado no checkout (`amount_total`) e atualizado no `invoice.paid` com `amount_paid`.
- **Webhook:**
  - O tratamento fica em `src/services/stripe-webhook-service.ts`; a route só despacha.
  - `checkout.session.completed` e `invoice.paid` fazem upsert por `paymentSubscriptionId`, a partir de `stripe.subscriptions.retrieve` com `default_payment_method`, porque a ordem de chegada dos dois não é garantida.
  - O `userId` vem de `subscription.metadata.userId`, gravado via `subscription_data.metadata` no checkout. `currentPeriodEnd` sai de `items.data[0].current_period_end` (campo de item na API atual).
  - `invoice.payment_failed` só atualiza o `status` da linha.
  - `customer.subscription.updated` grava `status` e `cancelAtPeriodEnd` (coluna booleana, padrão `false`). A marcação é `cancel_at_period_end || cancel_at !== null` (`isCancelScheduled`), porque versões novas do Portal podem programar o fim por `cancel_at`. Reativar pelo Portal desfaz a marcação no mesmo evento. Não toca no `User`. O evento entra no `stripe listen --events` do README.
- **Folga de cobrança:** `applyPaidPeriodToUser` grava `planExpiresAt = current_period_end + PAYMENT_GRACE_DAYS` (1 dia, `resolvePaidAccessEnd` em `src/core/subscription.ts`). A Stripe cria a fatura de renovação cerca de 1h antes do fim do período e cobra cerca de 1h depois; sem folga, todo renovante ficaria bloqueado nesse intervalo. `formatSubscriptionConfirmed` recebe o `current_period_end` sem folga. O cancelamento imediato (`revokeUnusedPaidPeriod`) não usa a folga.
- **Eventos do endpoint de produção:** o webhook no Dashboard precisa escutar os mesmos 5 eventos do `stripe listen` do README. Sem `invoice.paid`, o `checkout.session.completed` grava a linha em `subscriptions` mas o `User` nunca é liberado (aconteceu em produção em 10/2026).
- **Idempotência por valor:** `invoice.paid` só atualiza o `User` quando o `planExpiresAt` muda ou o plano não está Pro ativo. Reenvio do mesmo evento encontra o valor já gravado e não faz nada, sem tabela de eventos.
- **Mensagem quando o acesso pago passa a valer:** `formatSubscriptionConfirmed` sai quando o usuário não estava Pro ativo dentro do prazo antes do `invoice.paid` (primeira assinatura, trial virando pago, renovante com acesso vencido). Renovação com acesso vigente e troca de plano pelo portal atualizam o acesso sem mensagem. Não depende de `billing_reason`, que só é logado.
- **Cancelamento:** `customer.subscription.deleted` grava `canceledAt` e `status`.
  - Fim de período (programado pelo Portal): não toca no `User`; o acesso segue até o `planExpiresAt` já pago.
  - Imediato (forçado pelo painel): detectado por `ended_at < items.data[0].current_period_end` (`isEndedBeforePeriodEnd`). `resolveAccessAfterEarlyCancel(createdAt, endedAt, now)` (`src/core/subscription.ts`): ainda no trial (`now < createdAt + TRIAL_DAYS`), `planExpiresAt = createdAt + TRIAL_DAYS`; trial encerrado, `planExpiresAt = ended_at` e o acesso expira na hora. A regra é aplicada sempre, sem comparar com o `planExpiresAt` anterior. `planCode` e `planStatus` não mudam: quem cancela no trial continua `pro` até a data.
- **Página de planos como entrada única:** o item "Assinatura" do menu aparece para todo usuário logado e sempre leva a `/app/plans`, nunca ao Portal direto. Os estados da página saem de `resolveOpenSubscriptionInterval` (Stripe aberta: "Plano atual" + Portal; com `cancelAtPeriodEnd`, a linha de renovação vira "Assinatura cancelada. Acesso até {data}", data por `formatRelativeDay`, "hoje"/"amanhã"/dd/mm/aaaa no fuso do usuário) e de `planCode === "pro" && canPractice` com assinatura mais recente que não é Stripe, ou nenhuma (aviso de acesso ativo até a data, com renovação pelo suporte). Exigir provedor não Stripe evita mostrar o aviso a quem cancelou o cartão durante o trial e ficou `pro` até o fim do teste. O Portal é gerado no clique por `GET /api/app/billing/portal`, porque a sessão expira rápido.
- **Trava contra duplicidade:** `getOrCreateCheckoutUrl` checa `hasOpenStripeSubscription` antes de tudo e, com assinatura Stripe aberta, devolve a URL do Portal em vez de criar sessão. Sem assinatura aberta, reaproveita o customer da assinatura Stripe mais recente. `User.checkoutData` guarda `interval` junto da URL, e o cache só vale para o mesmo plano.
- **Link do bloqueio:** `resolveBlockedPaymentLink` aponta para o Portal com assinatura Stripe aberta e para `/app/plans` nos demais casos. O texto do bloqueio depende de `planCode` (`formatPlanExpired`).
- **Mesma aba e retorno por ambiente:**
  - Botão de link no chat cujo origin é o `NEXT_PUBLIC_APP_URL` (`isAppUrl`, `src/lib/utils.ts`) navega na própria aba e sem ícone externo; os demais abrem em nova aba. Comparar com a env, e não com `window.location`, mantém o render igual no servidor e no cliente.
  - `success_url` (`/app?payment=success`, `PAYMENT_SUCCESS_PARAM`, que mostra um toast e limpa o parâmetro), `cancel_url` (`/app/plans`) e `return_url` do Portal (`/app/plans`) são montados a partir de `NEXT_PUBLIC_APP_URL`, então cada ambiente volta para o próprio domínio.
  - `/payment` segue no ar para links de checkout antigos ainda em cache.
- **Env:** `STRIPE_PRICE_MONTHLY` e `STRIPE_PRICE_YEARLY` (Prices recorrentes) substituem `STRIPE_PRICE_ID`, que era o Price avulso e não é reaproveitado.

## Origem no cadastro: `sourceData` em snake_case

Data: 2026-10-15

- `User.source` segue `resolveSource` (`meta_ads`, `google_ads`, `utm_source`
  cru, `direct`, `organic_search`, `referral`). `User.sourceData` passou a
  guardar só `{ utm_source, utm_medium, utm_campaign, utm_content, utm_term,
  gclid, fbclid }` (`buildSourceData`); `referrer`, `landingPath` e
  `firstSeenAt` ficam só no cookie. Contas anteriores a esta data têm o
  formato antigo (camelCase, cookie inteiro): consultas por canal devem
  tratar os dois.
- O cookie é último toque: visita sem UTM nunca apaga uma campanha já
  gravada, e uma visita com UTM substitui o cookie anterior (inclusive um
  cookie vazio de visita direta).
- O redirect `/app` -> `/login` repete `utm_*`, `gclid` e `fbclid` na raiz da
  URL do `/login`, para a tag do GA4 atribuir a sessão.
- `purchase` só dispara depois de o servidor consultar a sessão da Stripe
  (`findPaidPurchase`): paga, do usuário logado, em BRL.

## Objetivo pela URL (`?domain=`)

Data: 2026-11-03

- `/app?domain=<DomainId>` pré-seleciona a aba da modal de nova atividade. Parse e montagem do link em `src/core/domain-param.ts`; valor inválido vira `null`, sem erro.
- O login não precisou de mudança: o middleware põe `pathname + search` no `redirect_to`, o `sanitizeRedirectPath` mantém a query, o login por telefone e o `wa_token` fazem `replace` para ele e o Google leva o `redirect_to` dentro do JWT de estado (`fz_google_oauth`) até o `/login/google`.
- Uso único sem persistência: o `NewActivityProvider` guarda o domain em estado (sobrevive a navegação interna) e, na primeira criação, limpa o estado e tira o parâmetro com `history.replaceState`, que o Next 15 sincroniza com `useSearchParams`. Nada vai para storage ou banco.

## Blog em MDX

Data: 2026-11-03

- `@next/mdx` (recomendação da doc do Next 15 para arquivos locais) com `remark-gfm`, `remark-frontmatter` e `remark-mdx-frontmatter` (o `@next/mdx` não lê frontmatter sozinho). Os plugins são passados como função, o que só funciona em webpack; com Turbopack precisariam virar strings.
- Matérias em `src/content/blog/<slug>.mdx`. A lista publicada e a ordem da "Próxima leitura" são uma constante só, `BLOG_POST_ORDER` (`src/core/blog.ts`). O `blog-service` carrega por import dinâmico, sem `fs`, e o frontmatter é validado por zod (slug diferente do nome do arquivo quebra a página).
- O FAQ fica no frontmatter: o `<BlogFaq />` no MDX e o JSON-LD `FAQPage` leem a mesma lista.
- Estático: `/blog/[slug]` tem `generateStaticParams` e `force-static`, mas o root layout é `force-dynamic` e lê `cookies()` (tema), então as páginas renderizam no servidor a cada request. O HTML sai completo, sem depender de JS. Para pré-renderizar de verdade seria preciso tirar o blog do root layout (route groups com layouts raiz separados).
- Exemplo de prática ("Como é praticar isso"): `<BlogPractice />` renderiza os balões reais do chat (`MessageBubble`), sem print e sem composer. Pergunta, resposta, feedback, áudio e dica saem de `buildPracticeTurnMessages` (`src/components/chat/practice-turn.ts`), o mesmo construtor do simulador da home, para o formato não divergir. Os dados ficam em `src/content/blog/practice-examples.ts` (TS e não MDX, para o script de áudio ler a frase). O áudio é gerado como o da home, com `generateSpeech` em ritmo normal; a matéria de séries reaproveita o áudio do simulador.
- Capas: fotos livres do Unsplash recortadas em 1200x630. O crédito fica num comentário YAML no frontmatter; a licença não exige crédito na página.
- Tipografia: `@tailwindcss/typography` com o tema `prose-fluizer` (`tailwind.config.ts`), que lê as variáveis do tema; claro e escuro sem `prose-invert`.

## Histórico de perguntas (`question_snapshots`)

Data: 2026-11-05

- **O que se perde é a tentativa, não a pergunta.** Toda geração cria linha nova (`createQuestions`) e o texto nunca é reescrito: em revisão volta a mesma linha. O que mudava sem registro era o resultado: status, resposta, feedback, dica, SM-2, score e metadata. A `Question` segue sendo só o estado atual e cada tentativa encerrada vira uma linha em `question_snapshots`.
- **Arquiva no reenvio, não na avaliação.** Quando a pergunta volta, o `status` vira `pending`, então na avaliação o resultado anterior já não está na linha. `reopenQuestion` (`questions.repo.ts`) é o ponto único de reabertura, usado por `sendCadenceQuestion` e `sendIntensiveQuestion`. O tipo do `updateQuestion` não aceita `pending`, para ninguém reabrir sem passar por ali.
- **`answeredAt` nulo significa que não há tentativa a arquivar.** Vale para pergunta nova e para pergunta reaberta, então reexibir uma pendente não duplica snapshot. A reabertura limpa `answeredAt`, `ratedAt`, `rating`, `ratingKind` e `ratingNote`, e mantém `answer`, `feedbackText`, `attemptCount` e o SM-2, usados no reuso de áudio e em `isRealRevision`.
- **Campo da época vem do `snapshotData`.** O que não for coluna da snapshot é lido do jsonb, nunca pelo join com `Question`. As colunas `userId`, `activityId`, `answeredAt`, `questionFormat`, `status` e `rating` existem porque são filtros frequentes. `activityId` é o da tentativa, lido antes do update.
- **Transação com `connection_limit=1`.** A transação segura a única conexão: dentro do callback tudo usa `tx`, nunca o `prisma` global, que ficaria esperando essa conexão até o timeout. Sem chamada externa no callback.
- **Backfill de `answeredAt`:** copia `updatedAt` só de `right`, `partial` e `wrong`. Pergunta `pending` em revisão guarda a resposta antiga, mas está reaberta e fica nula. É aproximado, porque áudio de feedback e reprodução também avançam o `updatedAt`, e a tentativa anterior das que estavam `pending` no deploy não virou snapshot.

## Continuar, avaliação e pergunta nova na revisão

Data: 2026-11-05

- **`AUTO_QUESTION_ENABLED` em vez de feature flag.** `false` é o modo com Continuar, `true` volta o envio automático. A constante muda só o gatilho: `handleIntensiveNextQuestion` é a mesma função nos dois modos. O comentário dela lista o que rever se o automático voltar.
- **Estado derivado na leitura, sem gravar em `Message.interactive`.** `findPracticeActions` olha atividade ativa, pergunta pendente e a última mensagem de estudo. Uma mensagem de controle ficaria desatualizada ao trocar de atividade, pausar ou virar o limite diário. Do padrão das opções ficou o cliente otimista com o servidor vencendo.
- **Última respondida vem da última mensagem de estudo**, não de `lastQuestionId`, que `completeRoundZero` zera.
- **Fim do turno.** O botão só pode aparecer depois do feedback, do áudio e da dica. `isTurnInProgress` usa `lastRequestAt` e `lastResponseAt` com teto `PRACTICE_TURN_MAX_SEC`, o mesmo da trava de mensagem duplicada (`claimUserTurn`, update condicional, para duas abas ou toque duplo não pegarem o turno juntas). `notifyTypingStop` passou a sair em todo fim de turno, para o cliente reconsultar o estado.
- **Reabre antes de enviar.** O envio precisa do conteúdo novo, então `reopenForSending` (`activity-cron.service.ts`) roda antes de `formatQuestion` em `sendIntensiveQuestion` e `sendCadenceQuestion`. Efeito colateral aceito: se o envio falhar, fica pendente sem mensagem, e `/praticar` reexibe.
- **Quem lê `regenerate` é o service.** O repo não chama geração. A geração fica fora da transação (LLM, TTS e imagem levam segundos e a conexão usa `connection_limit=1`), e `reopenQuestion` recebe o conteúdo pronto em `newContent`. Dentro da transação ficam só a snapshot e a regravação, com `tx`. `updateQuestion` continua sem aceitar campos de conteúdo: a regravação é `rewriteQuestionContent`.
- **Sem loop na falha.** Tenta uma vez. Falhou, nada é escrito, `regenerate` continua `true` e sai outra elegível ou, sem outra, a mesma.
- **Mídia nova com o id da pergunta existente.** `buildImageQuestion` e `buildAudioQuestion` aceitam `existingQuestionId`, para `Media.parentId` apontar para a pergunta certa. A mídia antiga fica: mensagens antigas e snapshot apontam para ela.
- **Entrada da geração é a linha `term - meaning (termHint)`**, o formato de item que `gen-vocabulary.md` espera. `sourceContent` não serve porque a geração atual não o devolve.
- **`imageMismatch` sai na regeneração** por `clearImageMismatch`: `applyImageMismatch` nunca desliga a flag, mas ela era da imagem antiga.
- **Efeito conhecido:** "Ver tradução" do áudio de feedback antigo vem de `Question.feedbackTranslation`, que a regeneração limpa. O texto fica na snapshot.
- **Migration com DROP + ADD:** o Prisma não detecta renomeação e as colunas estavam vazias em produção.

## Comandos sempre com barra

Data: 2026-11-05

- **Problema:** com pergunta pendente, responder "ajuda" sem barra era lido como comando. Exigir `/` em `resolveCommand` resolve isso e evita conflito entre resposta e comando. O campo `strictMode` saiu.
- **Voz deixou de ser comando:** a transcrição não traz barra. `normalizeVoiceCommandText` saiu.
- **Botões do chat** enviam `/` + rótulo em minúsculas, e `/continuar` é parseado como `practice_now`, então reaproveita todo o caminho do Praticar.

## Imagem da mensagem de nova atividade

Data: 2026-11-06

- **Asset estático por `Message.metadata`, sem `Media`.** `Media` é arquivo no Storage com dono, e aqui são 4 arquivos iguais para todos. A mensagem grava só `metadata.activityReadyDomain`, e `map-messages.ts` resolve a URL na leitura. Trocar o arquivo não quebra o histórico, e o trigger do Realtime já entrega `metadata`.
- **WhatsApp fica só com o texto.** O canal não aceita WebP como imagem, e `sendAndSaveMessage` hoje vai para a web.
- **Imagem direta de `public/`, sem `next/image`.** O projeto mantém `images.unoptimized` e usa `<img>` em todo lugar. São 4 arquivos leves em tamanho único (1280x720), sem otimizador nem cache de variantes, e trocar o arquivo vale no próximo refresh.
- **Frase lida de `pt.json` direto em `formatters.ts`.** O envio roda em `after()` e na fila, sem contexto de request para o next-intl. Na home, o simulador lê as mesmas chaves com `useTranslations`, para não duplicar o JSON no bundle.
- **Candidatas em WebP com compressão 100, não PNG.** A API de imagem recusa `output_compression` com PNG (`invalid_png_output_compression`), e `requestImage` sempre manda o campo.

## Modo de teste (`fz_debug`)

Data: 2026-11-09

- **Contexto:** excluir as sessões de teste do dev do Microsoft Clarity (e futuramente de GA4 e Ads) sem depender de IP nem de extensão no navegador. `?debug=1` marca o navegador, `?debug=0` desmarca.
- **Cookie e não localStorage.** O GTM lê cookie nativamente, e o cookie vai junto em toda requisição, então o servidor e a API também enxergam a visita de teste.
- **Gravado no middleware.** O `Set-Cookie` chega na própria resposta HTML, antes de o GTM carregar, então até a primeira visita com `?debug=1` já é bloqueada. Gravando no cliente (effect do React), o GTM dispararia antes. Vale em qualquer rota e também nas respostas de redirect.
- **Não é `httpOnly`.** O GTM lê o cookie por JavaScript (variável "Cookie primário") para bloquear a tag do Clarity. Com `httpOnly` ele fica invisível no navegador e o bloqueio para. Os outros cookies do projeto são `httpOnly`, esta é a exceção de propósito. Também sem `domain`, para funcionar em localhost e nos previews da Vercel.
- **Uso atual:** no GTM, variável de cookie `fz_debug` + acionador de bloqueio na tag do Clarity quando o valor for `1`. Essa configuração é feita no console do GTM, fora do repo.
- **Uso futuro (não implementado):** o helper `isDebug` (`src/core/debug.ts`) permite ao servidor e à API reconhecerem visitas de teste, por exemplo para não disparar eventos de analytics ou de conversão e marcar dados criados em teste.

## Composer no iOS 26: arraste não rola a página

Data: 2026-11-09

- **Causa:** no celular, tocar no composer, segurar e arrastar rolava a página inteira. Com o teclado aberto, o iOS 26 se perde na conta da área visível (`visualViewport.offsetTop` não volta a 0), a tela pula e fica desalinhada. No app salvo na tela de início aparecia um vão embaixo do composer mostrando a conversa, e no Chrome do iPhone o arraste puxava a barra do navegador.
- **Gesto não rola a página:** `useBlockPageScroll` (`src/hooks/use-block-page-scroll.ts`) registra `touchmove` nativo e não passivo na raiz do `Composer` e chama `preventDefault`. A exceção é quem tem rolagem própria (o campo depois de `COMPOSER_MAX_ROWS` linhas, a lista de comandos): rola por dentro e o gesto é bloqueado só ao empurrar além do topo ou do fim, para não vazar para a página. O listener do React é passivo e não aceita `preventDefault`, por isso o nativo. Só eventos de toque, então mouse e desktop não mudam. Clique e `pointer*` não são tocados, então clipe e mic (segurar para falar) seguem iguais. O campo ganha `touch-action: pan-y` e `overscroll-behavior-y: contain`.
- **Fundo até a borda:** o fundo do composer e o do banner de revisão ganham um preenchimento abaixo (`COMPOSER_BELOW_FILL_CLASS`, só abaixo de `md`) com altura `--cz-vv-offset` + `env(safe-area-inset-bottom)`, na mesma cor do fundo do chat. Posição do composer, layout e `paddingBottom` do `thread.tsx` ficam como estão.
- **Elástico do topo mantido:** não usamos `overscroll-behavior: none` global. O efeito elástico no topo da página é o puxar para atualizar.
- **Plano B (não implementado):** se o bug voltar por outro caminho, ajustar a altura do layout pela área visível (`visualViewport`) e deixar só a lista rolar. Seria uma mudança separada, testada em aparelho real.
- **Vão de 47pt no app instalado (2026-11-25):** no iOS 26, em app instalado com status bar `black-translucent`, o WebKit desconta a status bar de `innerHeight`, `visualViewport.height`, `100dvh` e `100svh` (797 de 844 num iPhone de 844pt), enquanto `100vh`/`100lvh` têm a tela inteira. O container raiz era `100dvh` e terminava antes da borda. Correção em `globals.css`: a classe `app-shell` (`src/app/app/layout.tsx`) usa `100dvh` no navegador e, em `display-mode: standalone`, `100lvh` em `html`, `body` (só com `.app-shell` na página, via `:has`) e no container, com `overflow: hidden` em `html`/`body` para a página não rolar. Com campo em foco no app (`:has(.app-shell :is(textarea, input):focus)`, que é quando o teclado abre) nada disso vale, nem no `html`/`body`: a página fica como no navegador, com o comportamento de teclado que já funcionava. A primeira versão voltava só o container ao `100dvh` e deixava `html`/`body` em `100lvh`, o que abria um vão grande entre o composer e o teclado, sem depender dos números do `visualViewport`, que no iOS 26 não voltam direito depois que o teclado fecha. Descartado: `calc(100dvh + env(safe-area-inset-top))`, porque o `env()` não é confiável nesse estado e o `html` seguia curto, fazendo a página rolar. Plano B se ainda sobrar vão: status bar `default`, que faz a WebView começar abaixo dela. Referências: busssss PR #23, Voxal PR #230, Ghostly PR #651 no GitHub.
- **Safari (navegador):** a faixa entre o composer e a barra flutuante é área do próprio Safari, conferida no inspetor (nem `html` nem `body` chegam lá). Não há correção do nosso lado.

- **Rolagem animada própria:** `scrollToBottom("smooth")` e o novo `scrollToMessage` (`use-scroll-to-bottom.tsx`) animam `scrollTop` por `requestAnimationFrame`, recalculando o alvo a cada frame. O `scrollTo` suave nativo era cancelado pelo `snapToBottom` instantâneo que o `ResizeObserver` dispara quando a mensagem nova cresce o conteúdo, o que parecia um piscar. Enquanto anima (`isAnimating`), o observer e o ajuste por altura do composer não fazem snap. `wheel`, `touchstart` e `keydown` cancelam. `scrollToMessage` termina fora do fim (`setPinned(false)`) quando a mensagem é maior que a área visível. O keyframe `message-in` é só opacidade, para a mensagem nascer no lugar. Ao tocar em Continuar, a bandeja de revisões só some quando a mensagem nova entra (`isHidingReviewOnNextMessageRef`), porque encolher o composer empurrava a última mensagem para baixo.

- **Espaço do áudio de feedback (2026-12-19, revisto em 2026-12-25):** o áudio chegava cerca de 4 s depois do feedback e ficava cortado atrás do composer. Rolar de novo por tempo (3 ou 5 s) foi descartado: a pausa do servidor já passa de 3 s, e rolar depois move a tela com a pessoa lendo. O servidor grava `Message.metadata.hasAudioNext` no feedback. Quando esse feedback rola, o `thread.tsx` guarda a chave dele (`audioReserveKey`) e desenha um bloco de `FEEDBACK_AUDIO_CARD_PX` entre a última mensagem e o slot de baixo, só enquanto o feedback é a última mensagem. O digitando aparece no topo desse bloco, logo abaixo do feedback (2026-12-28; antes ficava no slot de baixo, com um vão no meio), e o slot de baixo segue montado, sem os pontos. O áudio chega e o bloco sai no mesmo render, então a altura não muda, nunca sobra vão e o Continuar entra no slot de baixo sem mover a tela. O áudio que ocupa a reserva não solta o fim (`setPinned(false)` pulado): se o card tiver alguns px a mais, o `ResizeObserver` corrige e o Continuar continua visível. A primeira versão aplicava `min-height` no conteúdo, o que punha o espaço abaixo do slot (o digitando pulava), exigia `shrink-0` e recolhia o slot sob a pergunta (`isCollapsed`); tudo isso saiu. Mudou a altura do card de áudio, ajustar a constante. O slot do digitando tem altura fixa (`TYPING_SLOT_PX` por `style`; o antigo `min-h-9` não existe no Tailwind 3.3 e não gerava CSS), sempre, inclusive abaixo da pergunta, para a tela não pular quando o digitando aparece e some.

## Permissão do microfone por plataforma e carrossel da home

Data: 2026-11-09

- **Plataforma resolvida em `core`.** `resolvePermissionPlatform` (`src/core/permission-platform.ts`, função pura, com teste) recebe `userAgent`, `maxTouchPoints` e `isStandalone` e devolve `ios_browser`, `ios_standalone`, `android_browser`, `android_standalone`, `mac_safari` ou `desktop`. `detectPermissionPlatform` (`voice-recording.ts`) só lê os dados do navegador e chama a função. iPadOS se apresenta como Mac, então o toque (`maxTouchPoints > 1`) diferencia. As chaves de texto do `MicPermissionDialog` seguem esses seis nomes em `pt.json`.
- **Por que separar app salvo de navegador.** O caminho para liberar o microfone é outro: no app salvo do iPhone não há ícone ao lado do endereço, e o Android instalado precisa do Chrome para mexer nas configurações do site.
- **Autocomplete sem barra.** `searchAutoCompleteCommands` (`src/lib/commands.ts`) só casa prefixo do nome do comando quando a busca não começa com `/`. Alias e trecho no meio só entram com a barra.
- **Carrossel "Como funciona" (home).** Setas laterais saíram e viraram setas ao lado dos pontos, com `aria-label` em `how_it_works` (`previous`, `next`, `go_to_slide`). `useCarouselAutoscroll` (`src/hooks/use-carousel-autoscroll.ts`) avança sozinho a cada `HOW_IT_WORKS_AUTOSCROLL_MS` (7 s) só em desktop com hover, fora de `prefers-reduced-motion` e com a seção pelo menos 50% visível. O primeiro hover na seção para o automático de vez, para não competir com a leitura.
- **Espaço do Continuar.** `TypingIndicatorSlot` ganhou `children` e altura de 36 px (`TYPING_SLOT_PX`), a do botão Continuar: as ações e o digitando ocupam o mesmo lugar e a altura da conversa não muda.

## Corpo da pergunta na web (`questionBody`)

Data: 2026-12-03

- **O enunciado determinístico e o prefixo "Complete:" continuam sendo gerados e salvos.** `formatQuestion` (`src/core/formatters.ts`) monta o `text` canônico como antes: instrução sorteada dos formatos de áudio, instrução sorteada da transcrição de imagem e prefixo do gap fill. Esse `text` vai para `Message.content`, para o histórico e para o WhatsApp. Remover a aplicação deles quebraria o WhatsApp (que só recebe o `text`) e o histórico (que perderia a instrução). Os pontos de aplicação têm comentário dizendo isso.
- **Só a web deixa de desenhá-los**, porque o cabeçalho de formato já carrega a instrução. `formatQuestion` devolve também `questionBody`, a pergunta sem esse trecho: a guia na transcrição de imagem, a frase com lacuna no gap fill, `""` nos dois formatos de áudio (o card fica só cabeçalho e player). `sendAndSaveMessage` grava em `Message.metadata.questionBody`, junto do `questionFormat`, e `map-messages.ts` lê os dois só na pergunta.
- **Campo próprio, sem recortar o `text` na leitura.** Recortar por padrão de texto dependeria das variações sorteadas e quebraria em silêncio ao mudar uma delas. O campo diz exatamente o que desenhar.
- **Sem `questionBody`, o card cai no `text` completo.** Vale para toda mensagem anterior a essa mudança, sem backfill. Com `questionFormat` e sem `questionBody` (mensagens do intervalo entre as duas mudanças), aparece o cabeçalho com o `text` completo.
- **Formatos sem trecho a esconder:** `choice` e `image_recognition` (o enunciado é a pergunta), `recall` e `recall_inverted` (a pergunta vem do modelo, não do código) e `scenario` (o fechamento sorteado é a própria pergunta, e o cabeçalho dele não diz o idioma da resposta).

## Desconhecimento nunca bloqueia idioma

Data: 2026-12-03

- **Checagem da voz depois da avaliação.** O bloqueio por `input.isVoiceLanguageMismatch` rodava antes da avaliação, então "não sei" falado numa pergunta em inglês voltava como idioma errado. Agora voz e texto passam juntos por `shouldBlockAnswerLanguage` (`src/core/answer-language.ts`), depois da avaliação. Custo aceito: voz no idioma errado paga uma chamada de avaliação antes de ser bloqueada.
- **`isUserUnknown` com rede de segurança.** É `user_unknown` do LLM ou `isUnknownAnswerText` (padrões fixos em PT e EN, resposta de até 6 palavras), porque o LLM nem sempre marca "sei lá" e variantes. O mesmo valor nunca bloqueia idioma, vai para `formatFeedback` e corta a dica.
- **Prompts.** `answer-evaluation.md` e `answer-evaluation-image.md` dizem "em qualquer idioma" e incluem "nem lembro" e "sei lá" nos exemplos de desconhecimento.

## Transcrição de imagem: imagem que não leva ao termo é descartada

Data: 2026-12-06

- **A geração deixou de aceitar o aparelho no lugar do conteúdo.** O bloco de exemplo de `image_transcription.md` mandava incluir em answerKeys o "nome do aparelho ou do suporte em vez do conteúdo" e dava como exemplo a cena do sofá que aceita _watching TV_ além de _watching a movie_. Na prática a imagem mostrava só a TV e o usuário levava erro. Agora termo que não aparece em destaque e só é deduzido da cena (filme, música, programa, conversa) é `imageable: false`.
- **`image_mismatch` liga `regenerate`.** Além da flag de `applyImageMismatch`, a avaliação passa `regenerate: true` no `updateQuestion`, e o fluxo de regeneração que já existia (`reopenForSending`, formato diferente, `clearImageMismatch`) troca a pergunta no próximo envio. Corrige também perguntas antigas, geradas antes das regras atuais, sem backfill.
- **Acerto por imagem ambígua.** Com `image_mismatch` true e a resposta nomeando certo o que a imagem mostra, o avaliador devolve right com `eval_tip_class` `alternative`, e a dica apresenta o termo esperado. Por isso `image_transcription` entrou em `EVAL_TIP_ALTERNATIVE_FORMATS`; o prompt só usa `alternative` nesse caso, então o acerto normal segue sem dica. SM-2 trata como alternativa (`isAlternativeAnswer`).
- **`feedback_note` só com correção** (substituído: o campo saiu, ver "Transcrição de imagem: erro na frase vira partial"). A citação dos extras da cena saiu do prompt e dos blocos de exemplo: o modelo citava a própria resposta errada como extra ("_TV_ foi identificado corretamente"). Em wrong a nota fica vazia.
- **`image_mismatch` olha imagem e pergunta juntas.** Caso seguinte: _playing with toys_ com a pergunta "O que essa pessoa está fazendo?" e resposta "He is playing". A imagem mostrava os brinquedos, então o avaliador marcava false e a resposta, certa para a pergunta feita, levava erro. A definição passou a cobrir a pergunta que aceita parte do termo, e a geração passou a exigir que a pergunta guia aponte para a parte que falta (ou `imageable: false`). Sem código novo: o acerto por ambiguidade e o `regenerate` já cobriam.

## Pergunta que aceita parte do termo é descartada (formatos de texto)

Data: 2026-12-06

- **Caso.** Recall "Como se diz "desenhar" em inglês?" com answerKeys _draw pictures_: "Draw" levou partial. O item veio com meaning "desenhar", o gen-vocabulary obriga a usar o meaning exato e a avaliação media a resposta contra a answerKey, nunca contra o enunciado. Mesmo problema da pergunta guia ambígua do `image_transcription`, agora nos formatos de texto (`recall`, `recall_inverted`, `gap_fill`, `scenario`).
- **`question_mismatch` na avaliação de texto.** `textAnswerEvaluationSchema` (extensão de `answerEvaluationSchema`, usada só sem imagem) devolve `question_mismatch` e `question_mismatch_reason`. Com true e a resposta respondendo o que o enunciado pediu, right com `alternative`; dica, SM-2 (`isAlternativeAnswer`) e `EVAL_TIP_ALTERNATIVE_FORMATS` já cobriam. `applyQuestionMismatch` grava `questionMismatch`/`questionMismatchReason` em `Question.metadata` (só liga) e a avaliação passa `regenerate: true`, como o `image_mismatch`. `clearImageMismatch` virou `clearMismatchFlags` e limpa as duas marcas na regeneração.
- **Origem.** `gen-content.md` e `doc-extraction.md`: o meaning cobre o term inteiro. `recall.md`: o enunciado completa o significado que traduz só parte do termo.
- **Dúvida.** `doubt-answer.md` compara pergunta e respostas válidas antes de defender o critério; a explicação reconhecia o problema só depois de o usuário repetir o enunciado.

## Transcrição de imagem: erro na frase vira partial

Data: 2026-12-07

- **Caso.** "Hi is playing with toys" para _playing with toys_ levou "✅ Perfeito!" e uma segunda linha "A forma correta é "He is playing with toys"; _Hi_ é uma saudação.". O status era só pelo termo (no básico, erro no resto da frase nunca derrubava) e a correção ia no `feedback_note`, anexado ao feedback. Restringir o conteúdo da nota não bastou: o modelo seguia explicando ali, e explicação é papel da dica.
- **`feedback_note` removido.** Saiu do prompt, dos blocos de exemplo, do `imageAnswerEvaluationSchema` e de `formatFeedback`. O feedback volta a ser abertura + frase em inglês, como nos outros formatos.
- **Erro na frase vira partial, em qualquer nível.** Termo válido com qualquer erro no resto da frase (palavra trocada, artigo, preposição, verbo, tempo, ordem) é partial; o `feedback_text` é a frase do usuário corrigida e o `eval_tip` explica o erro pelas classes de sempre (digitação fora do termo é spelling, sem dica). No básico, termo solto continua right. Custo aceito: o SM-2 do termo cai num erro que não é do termo, porque "Perfeito!" com erro na frase não faz sentido para o usuário.
- **Sem mudança no gate da dica.** A dica em right continua só com `alternative`; como o erro de frase agora é partial, a dica já sai pelo caminho normal.

## Montar a frase (`word_order`): avaliação sem LLM

Data: 2026-12-08

- **Caso.** Faltava um degrau entre reconhecer e produzir no tier 2: na prática só `recall_inverted`, porque `audio_translation` depende do rollout de áudio. O formato novo dá a frase em PT e o usuário monta a frase em EN tocando nas palavras embaralhadas. É o único formato que pratica ordem das palavras.
- **Frase da geração da pergunta, não do conteúdo.** O `ContentItem` não tem frase de exemplo nem tradução (`gen-content.md` proíbe frase no item; `raw` só existe em material enviado e não tem tradução). A frase sai da mesma chamada `generateNextQuestion` que toda pergunta já faz, no molde do `audio_translation`: `question` é a frase em PT e `answerKeys[0]` a frase em EN. Vale para conteúdo já gerado e não cria chamada nova.
- **Elegibilidade no código.** De 3 a 8 peças (frase maior vira arrastar peça no celular) e com o termo ou uma variante. Fora disso, fallback para outro formato do tier, com `canUseWordOrder: false` no novo sorteio.
- **Embaralhamento gravado.** As peças embaralhadas ficam em `questionOptions`, então a ordem é a mesma em toda renderização e no reenvio depois do erro. A ordem embaralhada nunca é a própria resposta.
- **Comparação determinística.** Igual à frase esperada, ignorando caixa, acento, pontuação e espaços, é acerto; o resto é erro. Sem parcial: aceitar ordem alternativa ou quase certa exigiria julgamento de LLM. Custo aceito: o formato nunca rende os 2 pontos de parcial (Product-Rules Seção 6.3) e não tem dica. Sem `answer_language`, resposta digitada em PT é erro, sem a mensagem de idioma.
- **Voz recusada, texto aceito.** A transcrição reconstrói ordem e pontuação por conta própria e daria erro falso; falar a frase também já é produção (tier 4). Digitar é o caminho mais difícil e passa pela mesma comparação.
- **Sem distratora.** Ficaria acima do tier 2; entra só no formato de áudio previsto depois.

## Ouvir e montar a frase (`audio_word_order`)

Data: 2026-12-08

- **Caso.** Degrau entre `audio_translation` (ouve e responde em PT) e `audio_transcription` (ouve e escreve exato): ouve a frase em EN e monta com as peças. Tier 3, junto de `gap_fill` e `recall`.
- **Reuso do `word_order`.** Mesma geração (frase PT em `question`, frase EN em `answerKeys[0]`), mesma avaliação determinística, mesma recusa de voz e mesmo travamento. O que mudou para servir aos dois: `shuffleWordOrderPieces` aceita distratoras, `resolveWordOrderIds` aceita peças sobrando e o `WordOrderBoard` recebe `minPieces`.
- **Fora de `AUDIO_QUESTION_FORMATS`.** Nessa lista ele cairia em `buildAudioQuestion`, `formatAudioQuestion` e na avaliação por LLM. No sorteio entra na família de áudio (rollout e nunca dois áudios seguidos).
- **Frase PT escondida.** Fica em `Question.question` só para o feedback. Com ela na tela, a pessoa montaria pela tradução sem ouvir.
- **Distratoras obrigatórias.** Sem elas, monta-se pela gramática sem precisar ouvir. Vêm primeiro de termos de uma palavra de outros itens do material, de graça e de vocabulário que a pessoa está estudando. Depois vêm as 2 candidatas que a geração sempre devolve em `questionOptions`: o prompt é estático e não sabe quantos itens o material tem, e pedir sempre custa quase nada na mesma chamada. Nunca palavra da frase nem variação óbvia (plural, `-ed`, `-ing`, possessivo). Sempre minúscula e sem pontuação, para não se distinguir no olho. Sem nenhuma, fallback para outro formato do tier.
- **Sem botão de repetir.** O player atual já volta ao início no fim e toca de novo. O card de áudio é o mesmo dos outros formatos de áudio, com horário no player e ícone de fone.
- **Sem áudio de feedback.** Seria a mesma frase que a pessoa acabou de ouvir, como nos outros formatos de áudio.

## Ouvir e escolher (`audio_choice`)

Data: 2026-12-08

- **Caso.** O tier 1 não tinha formato com som: os de escuta eram `audio_translation` (2), `audio_word_order` (3) e `audio_transcription` (4). O formato novo toca uma frase em EN e a pessoa escolhe o sentido entre 4 frases em PT. É o `audio_translation` sem produção.
- **Reuso do `audio_translation`.** Entra em `AUDIO_QUESTION_FORMATS`: mesma geração (`questionAudioText`), mesmo `storeQuestionAudio`, fallback de mídia, sem áudio de feedback e com a frase do áudio no contexto da dúvida. As opções vêm na mesma chamada, em `questionOptions`, e ficam embaralhadas e gravadas como no choice. Frase sempre nova, sem reaproveitar áudio de pergunta anterior do termo.
- **Avaliação sem LLM.** Diferente do choice, que passa pelo LLM com as opções numeradas. A resposta vira opção por `resolveSelectedButtonId` (botão, número ou texto da opção), a mesma resolução que trava o card, e só a correta é acerto. Texto que não é opção é erro. Custo aceito: voz que não vira número nem o texto da opção ("a segunda") é erro, onde o LLM do choice entenderia.
- **Família de áudio, fora da de escolha.** Com os três formatos do tier 1 na família de escolha, o sorteio cairia sempre no "repete dentro do tier". Na família de áudio ele alterna com choice e image_recognition e nunca sai depois de outro áudio.
- **Opções validadas antes do TTS.** Sem 4 opções distintas com a correta entre elas, fallback (`invalid_options`) sem gerar áudio.
- **Player sem mudança.** Mesmo card de áudio dos outros formatos (horário no player, ícone de fone no cabeçalho); as opções vêm embaixo, sem horário repetido.
- **WhatsApp.** Mensagem com áudio sai só como áudio, sem texto nem opções, como já acontece no `audio_word_order`. Pendente para quando a prática voltar ao WhatsApp.

## Formatos por nível, troca de formato no acerto (fim do tier)

Data: 2026-12-10

- **Caso.** Com o tier por termo, todo termo novo nascia no piso do nível e só via os formatos daquele tier. No básico a primeira rodada inteira saía em choice, reconhecimento por imagem e ouvir e escolher, e os outros formatos só apareciam quando o termo voltava depois de um acerto. Repetitivo e limitado.
- **Nível só tira formato.** `EXCLUDED_FORMATS_BY_LEVEL` (`constants.ts`): o básico fica sem `audio_transcription` e `audio_translation`; intermediário e avançado usam todos. A dificuldade vem do bloco do nível em cada `prompts/examples/<format>.md`, não do formato.
- **Variedade pelo termo.** `pickNextFormat` recebe `termFormats` (formato atual + `QuestionSnapshot` da pergunta, `findQuestionSnapshotFormats`) e evita os que o termo já teve. Cada restrição (formatos do termo, família do anterior) cede se esvaziar o grupo, em vez de travar.
- **Acerto regenera, erro repete** (a troca continua, mas não liga mais `regenerate`, ver "`regenerate` só para problema real"). `regenerate` liga em todo `right`. Erro e parcial seguem reenviando a mesma pergunta sem LLM: tentar de novo a mesma é o que fixa, e não custa geração. Custo novo: uma geração por acerto que volta pelo SM-2.
- **Sequência pela atividade.** Na regeneração, o formato anterior passa a ser o da última pergunta enviada (`loadLastFormat`), não o da própria pergunta, que já entra em `termFormats`.
- **Coluna removida.** `Question.currentTier` e `src/core/question-tier.ts` saíram. `QuestionSnapshot.snapshotData` antigo ainda traz o campo, sem leitura.

## Marcos de progresso na atividade

Data: 2026-12-14

- **Contador por count, sem flag de envio.** A metade dispara na resposta em que o count chega a `Math.ceil(total / 2)`. O count só sobe de 1 em 1 e só na ocorrência base, então a igualdade acontece uma vez por rodada e reabrir o chat não repete nada. Total é `Activity.questionLimit`.
- **Rodada 1 sem coluna nova.** Existe uma `Question` por item e todo reenvio (SM-2, erro, regeneração) cai na mesma linha. A resposta com `attemptCount === 0` é a base, e o count é das perguntas com `attemptCount > 0`.
- **Revisão com `Question.reviewedAt`.** Gravado na primeira resposta do item com `roundCompleted`, e o count é das perguntas com o campo preenchido. `revision_count` não serve: sobe só quando o item volta pelo SM-2, o que já acontece dentro da rodada 1 se ela passar de um dia, e não sobe no reenvio comum da revisão. Um corte por data com snapshots também foi descartado, porque deixava a regra difícil de ler. Sem backfill: atividade que já estava em revisão começa a contar do zero.
- **Fim da rodada travado por `Activity.completedAt`.** A coluna existia sem uso e passa a marcar o primeiro fechamento da rodada. Lista que ganha termos reabre e fecha a rodada de novo, e o aviso não se repete. O resumo 📊 continua saindo a cada fechamento, como antes.
- **Imagem estática, mesmo caminho do "Tudo pronto!".** `Message.metadata.progressMilestone`, URL resolvida em `map-messages.ts`, `public/images/progress/<marco>.webp` (1280x640, 2:1, larga sem virar tira na bolha). WhatsApp só o texto. As imagens saem de `scripts/generate-progress-images.ts`, que chama `requestImage` direto porque `buildImagePrompt` anexa o estilo de foto realista; o personagem e a paleta vão em um bloco fixo igual nas duas cenas, já que a API de geração não recebe imagem de referência.

## Nota da pergunta pela situação atual

Data: 2026-12-15

- **Caso.** `computeQuestionScore` somava o valor de todas as tentativas. Parcial e depois certa dava 2 + 4 + 1 = 7, e errada e depois certa dava 5: quem errava parcialmente passava quem acertava de primeira, e a média subia até a sugestão de troca. O exemplo "acertou tudo com revisão e áudio: 7+" só fechava com o teto passivo 2 por causa dessa soma.
- **Status atual mais bônus.** A função recebe `status`, `answerType`, `metadata` e `hasAudio`. `rightCount`, `partialCount` e os demais contadores por resultado ficam em `metadata` só como histórico.
- **Pesos novos, teto e corte iguais.** Certa 5, revisão até 3 e teto passivo 4 fazem 10 ser alcançável com acerto por voz, escuta e revisão. Subir só o teto passivo para 3 foi descartado: era ajustar a régua ao corte.
- **Escuta pelo áudio que existe.** `markMessageAsPlayed` deixou de filtrar por `practice_feedback`, e `recordQuestionAudioPlayed` compara o `mediaId` tocado com `questionAudioMediaId ?? feedbackAudioMediaId`, então áudio de versão antiga não pontua. Sem áudio nenhum o ponto é concedido. A regravação zera `audioPlayedCount` (`clearContentMetadata`, antes `clearMismatchFlags`). Com a pergunta `pending` só o contador muda, porque não há status atual.
- **Pesos em `QUESTION_SCORE_WEIGHTS`.** JSON parcial sobre `DEFAULT_SCORE_WEIGHTS`, validado com Zod; chave desconhecida ou valor inválido cai no padrão inteiro com aviso no log.
- **Recálculo por script, não migration.** `scripts/recalculate-question-scores.sql`, rodado pelo dev depois do deploy. Não há mudança de schema, e o script serve de novo quando um peso mudar.

## `regenerate` só para problema real

Data: 2026-12-15

- **Onde quebrou.** Em `7968c60` só o voto escrevia `regenerate`, e gravar `false` era inofensivo. Em `4affb14` a avaliação passou a ligar a marca antes do voto, que passou a poder apagá-la. Em `f09e70d` todo acerto passou a ligar a mesma marca para trocar o formato: problema e ciclo normal se misturaram, e like ou "Fácil demais" cancelava a troca.
- **Duas condições separadas.** `regenerate` liga só com `image_mismatch`, `question_mismatch` ou voto de problema. A troca de formato vem de `shouldChangeFormat(status)`, e `needsNewContent` (`src/core/question-regeneration.ts`) junta as duas em `reopenForSending`.
- **Sem coluna nova.** `reopenForSending` recebe a pergunta ainda com o status da última resposta; o `pending` só entra em `reopenQuestion`.
- **Voto só liga.** `saveQuestionRating` nunca grava `false`; quem desliga é a regravação.
- **Falha na troca do acerto.** Se a mesma pergunta for reenviada, ela vira `pending` e a troca volta no próximo acerto. Com problema real, a marca continua e tenta de novo.

## Parcial com só parte do termo usa `structure`

Data: 2026-12-15

- **Caso.** Gap fill "nome completo", resposta "name" para _full name_: partial sem dica. O caminho do `question_mismatch` vale em gap fill, mas é para enunciado que pede menos que o termo, e aqui ele pede o termo inteiro.
- **Medição em `llm_logs`.** 30 parciais: 12 `spelling` (sem dica por regra), 9 `none` e 9 com dica. Resposta com só parte do termo apareceu 4 vezes, 2 em `structure` e 2 em `none`.
- **Sem classe nova.** O modelo já usava `structure` em metade dos casos e `answer-evaluation-image.md` já a usa para termo solto. Uma linha na definição resolve a oscilação, sem enum nem migration.
- **Em aberto.** As 4 parciais de `audio_translation` saíram todas com `none`. Amostra pequena, sem proposta de classe.

## Agente de teste end to end e rotas `/api/dev`

Data: 2026-12-15

- **Agente que só observa.** `e2e-practice-tester` (`.claude/agents/`), acionado só por `/e2e-practice`, usa o app pelo Playwright MCP e escreve em `docs/agent-runs/`. O hook `e2e-guard.sh` limita `Write` a essa pasta e `Bash` a `date` e `curl` em `/api/dev/*`. Como usar: `README.md`.
- **Rotas de dev em vez de banco.** O agente precisa de conta Pro, limite zerado e revisão liberada sem esperar dias, e o projeto proíbe acesso direto ao banco. As rotas passam por `dev-test-service.ts` e pelos repos.
- **Guarda em camadas.** `assertDevRequest` (`src/lib/dev-guard.ts`) exige `NODE_ENV` diferente de `production`, `DATABASE_URL` com host local e, quando há conta alvo, telefone na faixa falsa. Qualquer falha é 404 sem corpo, para a rota não se revelar.
- **Conta de teste é o telefone.** `AUTH_FAKE_PHONE_PREFIX` define a faixa (`src/core/fake-phone.ts`), sem coluna nova. Nela o login não envia OTP e aceita só `123456`, o que nunca vale em produção. O mesmo `roundId` gera sempre o mesmo número.
- **Conta de teste fora do mundo real.** O `WhatsAppChannel` não envia para a faixa, e o lembrete diário e o relatório de usuários do admin a ignoram.
- **Liberar revisão só recua `nextRevisionAt`.** `shiftAnsweredQuestionsRevision` não toca em intervalo, fator nem contadores, para o SM-2 ser exercitado de verdade na resposta.

## Agregado da atividade (`Activity.learningData`)

Data: 2026-12-19

- **Coluna, não tabela.** É 1 para 1 com a atividade, e a arquivada já preserva o histórico. `aggregates` é a evidência calculada em código; `diagnosis` é a leitura da IA (seção seguinte). `saveActivityAggregates` e `saveActivitySummary` trocam só a própria chave.
- **Fora de toda leitura por padrão.** `omit` global em `src/lib/prisma.ts`; quem precisa usa `select` explícito. O tipo `Activity` exportado não tem o campo, e `createPrismaClient` fica sem retorno anotado, porque `PrismaClient` apagaria o `omit` dos tipos.
- **Dois fechamentos.** Fim da rodada (`completeRoundZero`), para existir antes da sugestão de troca, e arquivamento (`archiveOrCancelActivity`), que regrava com as revisões. Nos dois a nota é recalculada e gravada antes. Falha é logada e não interrompe o usuário.
- **Marco intermediário.** `handleAnswerMilestone` (`activity-progress-service.ts`) envia o aviso de metade e depois agenda `trySaveMilestoneAggregates`. O check (`resolveAnswerMilestone`) fica fora das duas, então tirar a mensagem não tira a gravação. Usa `after()` do Next, porque promise solta pode ser cortada pela Vercel no fim do turno. Só `aggregates`, nunca IA.
- **Aviso conta respondidas, gravação conta válidas.** O aviso não tem flag de envio: não repete porque a contagem sobe de 1 em 1 e é comparada por igualdade. Resposta válida pode ficar parada ou cair, o que repetiria o aviso e deixaria o texto errado. Consequência: o marco é checado uma vez, e sem o mínimo de perguntas válidas nessa hora (comum em lista curta, cuja metade é menor que ele) a primeira rodada só grava no fechamento.
- **`isPartial` sai do estado, não do ponto de chamada.** É `completedAt` nulo e `roundCompleted` falso, lido ao agregar. Assim a metade da revisão não rebaixa um consolidado completo, e arquivar antes do fim da primeira rodada sai parcial.
- **Cortes em pergunta, não em tentativa.** `isValidAttempt` define a tentativa válida e `countValidQuestions` conta as perguntas com pelo menos uma; os mínimos ficam ao lado e leem só a segunda. `coverage` traz `questionsDelivered` (`Activity.questionCount`), `validAttempts` e `validQuestions`. Até a versão 2 havia só `validAnswers`, que contava tentativa: 5 perguntas com duas tentativas passavam num piso de 8. O nome saiu para a linha antiga não ser lida com o sentido novo.
- **A unidade é a tentativa.** Snapshots mais a resposta atual. Cada tentativa é excluída pelas próprias marcas, então a pergunta regenerada volta a contar. Formato, status, classe, voto e marcas vêm do `snapshotData`; `contentItemId`, termo e significado vêm da `Question`, porque não mudam na regeneração e snapshot antigo não tem o id.
- **Parcial não é errado aqui.** Na nota os dois pesam como erro; no diagnóstico `partial` conta separado.
- **Exclusões.** `question_mismatch`, `image_mismatch`, dislike com motivo de problema (muito fácil e muito difícil não excluem) e acerto com classe `alternative`.
- **Dúvida liga à tentativa pelo tempo.** `Message.questionId` aponta para a pergunta, que pode ter voltado em outro formato: vale a última tentativa respondida antes da dúvida, gravada em `answeredAt`. Texto cru.
- **Marca da dúvida pela natureza do motivo.** `question_mismatch`, `image_mismatch` e `negative_rating` são defeito da pergunta: em qualquer tentativa, marcam a dúvida. `alternative_right` é resultado de uma tentativa e não marca. O diagnóstico (`lexical`, `form`, `format`) segue excluindo por tentativa.
- **Versão da regra.** `ACTIVITY_AGGREGATES_VERSION` sobe a cada mudança de regra.
- **Cobertura.** `attemptsFound` menor que `attemptsCounted` indica tentativa anterior aos snapshots (05/nov). Todos os campos existem desde 06/dez e todas as classes desde 10/dez.
- **Exceção na guarda de dev.** `GET /api/dev/activity-summary` aceita qualquer conta do banco local, porque só lê e a calibração precisa de atividade real. O `POST` segue a mesma regra, inclusive sem `dryRun`, quando grava nota, agregado e resumo: é assim que atividade já existente é preenchida sem esperar fechamento. As demais rotas de dev seguem só para conta de teste.

## Resumo da atividade (`learningData.diagnosis`)

Data: 2026-12-19

- **Uma linha por pergunta, com as tentativas dentro.** Unir `Question` e `QuestionSnapshot` por `activityId` dá uma linha por tentativa, porque o reenvio acontece na mesma atividade. Guardar só a última apagaria o erro de quem acertou na segunda.
- **Resposta literal, em JSON.** É dela que sai a classe do erro sem classe gravada (montar a frase, ouvir e escolher). Feedback, tradução e enunciado ficam fora: são saída do sistema, não evidência.
- **Exclusão igual à do agregado.** Reusa `listAttempts` e `isValidAttempt`. Pergunta sem tentativa válida não vira linha, mas a dúvida dela entra marcada.
- **O modelo só devolve enums e números de linha.** O código troca a linha pelo termo, descarta a inexistente e corta no teto. Os tetos não estão no schema, porque ali passar deles derrubaria a chamada inteira. Na saída crua a lista se chama `reviewLines`; no resumo gravado vira `reviewTerms`, com `contentItemId` e `term`. `line` vai junto só para depurar contra a entrada daquela execução, porque a posição muda quando uma resposta deixa de valer.
- **O que é regra de contagem fica em código.** `confidence` sai de `validQuestions` (`MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`). A habilidade sai do formato (`SKILL_BY_FORMAT`): na calibração o modelo contou acerto de `audio_choice` como reconhecimento, então ela vai pronta na entrada e o ponto forte só fica com acerto naquela habilidade.
- **`unknown_term`.** Classe só desta saída, para quem não conhecia o termo. Sem ela, "não sei" seria forçado em outra classe.
- **Modelo próprio.** `gpt-5.6-luna`, fora do `AI_PROVIDER`: é leitura interna, fora do turno do usuário.
- **Fora da espera do usuário.** Roda em `after()` depois do agregado gravado. Falha mantém o resumo anterior, e `aggregatesGeneratedAt` diferente do agregado gravado mostra que ele ficou para trás.
- **Versão.** `ACTIVITY_SUMMARY_VERSION` cobre prompt, entrada e saída, e vai no resumo com `generatedAt` e `model`, para separar resumo de antes e depois de uma recalibração.
- **Refeito no arquivamento.** Os dois fechamentos chamam o modelo, para as revisões entrarem.

## Resumo sem força e lacuna em conflito, com origem da classe

Data: 2026-12-21

- **Caso.** No resumo de produção, a linha "hobby" saiu como `recognition` em `strengths` e `unknown_term` em `gaps`. A parcial era recall_inverted com "Passa tempo", e a classe veio nula porque a avaliação deu `spelling`, que não é gravado. A chamada 1 chutou `unknown_term` sem base na resposta, e o código só conferia se havia acerto na habilidade.
- **Lacuna vence.** `resolveActivitySummary` tira a linha de `strengths` em qualquer habilidade quando ela está num gap `unknown_term`. Nas outras classes, tira só da habilidade de uma tentativa errada ou parcial da linha. A linha fica em `gaps`, porque uma lacuna errada custa menos que uma força falsa. O que sai volta em `divergences` e vai para o log (`[activity-summary] strength removed`) e para o `dryRun`. `src/core` continua sem side effects.
- **Origem por termo, calculada em código.** Cada termo de gap tem `classSource`: `evaluation` quando alguma tentativa errada ou parcial da linha tem a classe gravada, `inferred` quando não tem, `null` em `undetermined`. Fica no termo, e não no gap, porque o mesmo gap junta linhas das duas origens. Não é pedido ao modelo: o código sabe o que está gravado.
- **`undetermined`.** Classe nova só da saída. O prompt pede inferência só quando a resposta literal sustenta a escolha, e sem isso essa classe, nunca palpite.
- **Medição das parciais sem classe.** No banco, 6 de 14 antes de 15/dez e 2 de 3 depois. Em `llm_logs`, os 6 nulos de antes são exatamente `spelling` 3 + `none` 3: a avaliação classifica, e o valor se perde ao gravar, porque `EvalTipClass` não tem essas classes e só é gravado com a dica enviada. Por isso o ajuste do prompt da avaliação não mudou a proporção. Gravar `spelling` ficou em aberto.

## Nomes de `learningData` e datas da sugestão

Data: 2026-12-22

- **`summaryData` virou `learningData`.** A coluna guarda a evidência, o diagnóstico e o que fazer a seguir, não os dados por trás de `summary`. As chaves são `aggregates` (o que o código contou), `diagnosis` (o que o modelo leu disso) e `suggestion`. A chave `summary` virou `diagnosis` porque repetia o nome da coluna `Activity.summary`, que segue sendo só o texto do usuário. Os nomes da chamada 1 (`ActivitySummary`, `generateActivitySummary`, stage `activity-summary`, rota de dev) ficaram, para não quebrar o histórico do `LlmLog`.
- **Conversão na migration.** `RENAME COLUMN`, não drop e add, e as chaves `summary` e `suggestion.summaryGeneratedAt` renomeadas no JSON das linhas existentes. Por isso `ACTIVITY_SUGGESTION_VERSION` não subiu.
- **`suggestionReadyAt` e `suggestionUsedAt` em coluna.** JSON não indexa, e as duas datas vão ser consultadas. `saveActivitySuggestion` grava `suggestionReadyAt` na mesma transação da sugestão, e de novo a cada regravação; a migration preenche a das sugestões já gravadas com `suggestion.generatedAt`. `suggestionUsedAt` fica nula até existir criação de atividade a partir da sugestão.

## Sugestão da próxima atividade (`learningData.suggestion`, chamada 2)

Data: 2026-12-21. Os dois tipos (`kind`), `topicMode` e o reforço em minoria de 5 saíram em 2026-12-28 ("Um tipo só de sugestão", no fim).

- **Sob demanda.** Gerada quando é pedida, não no fechamento: no fechamento o modelo seria pago em toda atividade encerrada, inclusive nas que ninguém continua. Já gravada e atual, volta sem chamada. Atual é a mesma `ACTIVITY_SUGGESTION_VERSION` e o mesmo `diagnosis.generatedAt` (gravado na sugestão como `diagnosisGeneratedAt`), porque o arquivamento refaz o diagnóstico.
- **Vazio não é gravado.** Abaixo do piso, falha, timeout, trava violada ou moderação reprovada devolvem `null` e não escrevem nada, então o próximo pedido tenta de novo. O piso é checado antes de qualquer chamada. O motivo sai em `SuggestionRejection`, no log e no `dryRun`.
- **Dois tipos explícitos.** `kind: "topic"` para atividade de texto e `kind: "source"` para lista e material, que não têm objetivo nem assunto: voltam à mesma fonte com os termos errados ou parciais, sem modelo. Nenhum campo de objetivo fica vazio esperando ser lido como erro.
- **Lista sem janela contra looping.** Os 3 resumos (atual e 2 anteriores com resumo) servem para diagnóstico. O que impede voltar a um assunto é a lista determinística de assuntos e subtópicos de todas as atividades geradas do usuário no objetivo, comparados por `normalizeTopic`. Assunto parafraseado escapa da comparação; o prompt pede para não fazer.
- **Comparação por eixo.** A entrada traz uma linha por habilidade e por classe de erro, com uma coluna por atividade e `practiced` explícito. Classe é praticada quando algum formato da atividade a exercita (`EVAL_TIP_CLASSES_BY_FORMAT`) ou quando o resumo a achou; `unknown_term` e `undetermined` sempre. Ausência de erro sem prática não aparece como melhora.
- **Travas no código.** O modelo devolve só `topicMode`, `topic`, `focusKeys` e `reseedIndexes`. O código decide `mustChangeTopic` (subtópicos acabaram ou 2 seguidas no assunto, contando todas as fontes) e recusa `continue` nesse caso, recusa assunto já praticado, tira foco presente nas 2 últimas atividades e escolhe o subtópico (o primeiro que resta, ou o primeiro da moderação). Nível é o do usuário e não sai do modelo.
- **Vocabulário geral fora do teto de foco.** É o foco padrão de quase toda atividade, não reforço: bloquear ele empurraria todo mundo para foco gramatical na terceira atividade.
- **Reforço em minoria.** Até 5 termos, completados até 3 pela ordem dos candidatos, e sempre menos da metade da próxima atividade (`resolveReseedCap`: 25 itens no tipo `topic`, itens ativos da fonte no `source`). Termos vão junto quando o assunto muda. Cada um leva `avoidFormats` (formatos das tentativas erradas ou parciais, de `aggregates.lexical`); quem aplica é a criação.
- **Moderação antecipada.** Assunto novo passa por `generateTopicValidation` na sugestão: reprovar quando a pessoa já decidiu continuar seria o pior momento. Os subtópicos devolvidos ficam gravados, e a criação não repete o trabalho. Continuar no assunto atual não modera de novo.
- **Modelo e timeout.** O mesmo modelo barato do resumo, fora do `AI_PROVIDER`, com `abortSignal` de 20s, porque a sugestão é pedida com a pessoa esperando.


## Sugestão ligada no produto: Recomendado na modal e card do feedback

Data: 2026-12-22. `purpose`, o reforço por código, a linha do porquê, os itens não revistos e `copyItemsWithReseedFirst` saíram em 2026-12-28 ("Um tipo só de sugestão", no fim).

- **Duas superfícies, papéis diferentes.** A modal mostra a sugestão não usada para todo mundo, sem corte de score: quem abriu já decidiu criar. O card do feedback só sai na segunda rodada completa e usa o corte de 7 para escolher entre avançar e reforçar, sem corte novo.
- **Mais recente não usada.** `findLatestUnusedSuggestionActivityId`: `suggestionReadyAt` preenchido e `suggestionUsedAt` vazio, por `createdAt`. A modal primeiro tenta gerar para a atividade mais recente (`getActivitySuggestion`) e depois consulta, então quem criou uma atividade antes de a nova ter sugestão segue vendo a da anterior.
- **Diagnóstico sob demanda na base parcial.** `ensureDiagnosis` (`activity-suggestion-service.ts`): com `aggregates` gravado (metade da primeira rodada) e sem `diagnosis`, roda `closeActivitySummary` antes da sugestão, com o piso `MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`. Nada agendado: só roda quando alguém pede, na modal ou no toque.
- **Revalidação no uso.** `revalidateTopicSuggestion` (pura) refaz as travas com o histórico de agora: `continue` com troca obrigatória, assunto novo já praticado, subtópico já praticado e foco bloqueado. Roda ao mostrar na modal e ao criar. Reprovada, `markActivitySuggestionUsed` e some, sem erro. Só o avanço: o reforço é montado na hora do toque.
- **Reforço por código.** `buildReinforceSuggestion`: `purpose: "reinforce"`, `model: null`, mesmo assunto e foco (menos o bloqueado), próximo subtópico ou o atual. Ignora a trava de assunto repetido, porque reforçar não é looping, mas não a de foco. O teto de 2 reforços seguidos (`SUGGESTION_MAX_REINFORCE_STREAK`, `countReinforceStreak`) lê `GeneratedDocMetadata.suggestionPurpose`, gravado no Doc da atividade criada. Passou do teto, o card oferece o avanço. Lista e material reforçam com a mesma `SourceSuggestion` do avanço.
- **`purpose` e versão 2.** `SuggestionBase.purpose` e os candidatos não revistos mudaram a sugestão: `ACTIVITY_SUGGESTION_VERSION` foi para 2. Gravadas da versão 1 deixam de valer e são regeradas no próximo pedido.
- **Linha do porquê sem modelo.** `src/core/suggestion-reason.ts`. `resolveSuggestionReason` sai da sugestão gravada. Textos em `app.suggestion_reason` (`pt.json`), lidos só pela modal (Recomendado): o card do feedback não mostra mais a linha, e a versão genérica de antes do modelo saiu junto. O card mostra o título da sugestão gravada (`readSuggestionTitle`), nunca gera um.
- **Botão com a atividade de origem.** `suggestion_advance:<id>` e `suggestion_reinforce:<id>` (`src/core/suggestion-button.ts`): o toque pode chegar com outra atividade já ativa. Vai pelo chat com `buttonId`, como o "Tentar de novo". Qualquer recusa responde `open_create_activity`.
- **Itens não revistos como candidatos.** `findUnreviewedAnsweredQuestions` (`attemptCount > 0` e `reviewedAt` nulo) vira `UnreviewedItem` (`toUnreviewedItems`). Entra em `buildReseedCandidates` depois dos termos do resumo, dentro do mesmo teto, com os formatos que já teve em `avoidFormats`.
- **Aplicação na criação.** `ContentItem.avoidFormats` e `reseedFrom`, validados em `contentItemSchema`. A primeira pergunta do item passa `avoidFormats` como `termFormats` do `pickNextFormat`. No tipo `topic`, `mixReseedItems` espalha os re-semeados pela rodada e corta o gerado no teto de 25, porque os itens saem em ordem e no fim nunca chegariam. No tipo `source`, `copyItemsWithReseedFirst` cria um Doc novo com os itens ativos e os re-semeados primeiro: o `@@unique([userId, docId, date])` impede uma segunda atividade no mesmo Doc no mesmo dia.
- **Subtópicos sem nova moderação.** A criação pela sugestão passa `SuggestedCreation` para `generateAndCreateActivity`, que pula `generateTopicValidation`: assunto novo já foi moderado na sugestão e continuar usa os subtópicos do Doc.
- **`sourceActivityId`.** Coluna em `Activity`, com FK para `Activity` (`onDelete: SetNull`) e índice, para medir por query quantas atividades nasceram de recomendação e como foram. No sucesso da criação, a origem ganha `suggestionUsedAt`.

## Um tipo só de sugestão, com padrão de erro e título único

Data: 2026-12-28

- **Por que um tipo só.** A modal pedia sempre `advance` e o card pedia `reinforce` abaixo de 7: a mesma atividade mostrava dois títulos. Saíram `purpose`, `topicMode`, `kind` e os tetos de sequência. `ActivitySuggestion` é sempre assunto novo com os erros dentro. `ACTIVITY_SUGGESTION_VERSION` 3 invalida as antigas; `suggestion_reinforce:<id>` de card antigo segue aceito por `parseSuggestionButtonId`.
- **Lista e material passam pelo modelo.** Vão o título e até 15 termos, com `domainOptions`; `domainKey` só é lido da saída nesse caso. Nas demais o código fixa o objetivo.
- **Card gera, modal lê.** `resolveCardSuggestion` refaz o agregado em código (o gravado era do fim da primeira rodada, sem os erros da revisão), gera e grava. O diagnóstico não é refeito ali: seria uma terceira chamada com a pessoa esperando. Com `activitySuggestedAt` preenchido, `isSuggestionCurrent` ignora `diagnosisGeneratedAt`, porque o arquivamento refaz o diagnóstico e trocaria um título já visto. No toque vale sempre a gravada.
- **Limite de 15 s no card.** Medido em 30 execuções locais: 3,1 a 6,1 s somando sugestão e moderação. Passou do limite, sai o card sem título e `saveLateSuggestion` grava em `after()`, só se ninguém tiver gravado outra. Se já existia uma gravada, o card mostra ela e a atrasada é descartada. A pausa entre feedback e card desconta o tempo da geração.
- **Exemplos no agregado, não no diagnóstico.** O diagnóstico só devolve enums, então a sugestão nunca via o que a pessoa escreveu. `aggregates.errorSamples` (versão 4) guarda até 10 erros por atividade, um por termo, com resposta e correção (`feedbackText`, senão `answerKeys[0]`), 80 caracteres cada, lidos também dos snapshots. Ficar no agregado evita reler as perguntas das atividades anteriores. Agregado antigo não tem o campo e conta como vazio.
- **Entrada de tamanho estável.** Tetos: 15 exemplos, 15 candidatos, 30 assuntos praticados. A trava de assunto repetido em código segue contra o histórico inteiro.
- **Padrão em texto livre.** `errorPattern.description` não é enum: uma lista fixa limitaria o que dá para achar. O modelo aponta os exemplos por número e `resolveErrorPattern` exige 2 termos diferentes. Calibrado com in/on/at, this/that/these/those, before/after/between/behind, make/do, some/any e terceira pessoa, mais casos sem padrão (erros sem relação, um erro só, palavras desconhecidas).
- **Itens do padrão saem da geração de conteúdo.** `generateFocusContent` recebe o padrão na mensagem do usuário e devolve `patternItems` à parte, para o código poder contar e espalhar. Na criação normal a lista vem vazia e é ignorada.
- **3 em 10 no código.** `mixErrorItems` corta em `resolveErrorItemCap` (30% do total) e espalha com passo mínimo de 10/3, o que garante a janela de 10. Vale para a ordem da primeira rodada; na revisão quem ordena é o SM-2. Termo errado que a geração repetir sai do gerado e só entra pela cota.
- **Foco não repete o padrão.** No teste local a IA escolheu o foco de preposições junto do padrão de preposições, e mais da metade da atividade virou o erro. O prompt da sugestão proíbe foco do mesmo ponto; não há trava em código, porque o padrão é texto livre.
- **Não revistos saíram.** Termo acertado e sem segunda passada não é erro nem é novo, então não cabe nos 3 nem nos 7.
- **Título é o tema.** `topic` (até 6 palavras, recusado em `title_too_long`) é também o recorte passado à geração e o título do Doc e da atividade. Os subtópicos da moderação seguem gravados no Doc, para quem escolher o mesmo assunto à mão depois.
- **"Recomendado" virou "Feito pra você".** A troca nunca tinha sido implementada: o texto não existia em nenhum commit.
