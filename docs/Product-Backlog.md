# Fluizer - Product Backlog
 
> Ideias e features que impactam estrategicamente o produto. Não é lista de bugs nem ajustes pequenos.
> Cada item segue a estrutura abaixo. Exemplo dentro de cada bloco quando ajudar a tornar o abstrato concreto, principalmente em Como.
> Numeração é só referência rápida entre conversas, não indica prioridade.
> Backlog é intenção não implementada. Assim que um item vira produto real, o conteúdo migra para Product-Brief.md (o que existe, por que existe) e Product-Rules.md (regra de negócio que passa a valer), e o item sai daqui. Nenhum item deve viver duplicado entre backlog e os dois documentos de referência, senão viram fonte de verdade errada para prompts futuros de Claude Code.
 
---
 
## Ordem de ataque decidida (02/dez/2026)
 
Esta seção é a única parte do documento que indica prioridade. A numeração dos itens continua sendo só referência de conversa.
 
1. **Item 9, estrutura de conteúdo em JSON.** Primeiro porque o custo de migração cresce enquanto não existe, e porque destrava o item 5 e parte do item 1.
2. **Item 10, trilha CEFR com nivelamento.** Depende do item 9 para taguear o complemento de língua por item.
 
O item 7, janela de dúvida, foi entregue em 05/dez/2026 e saiu do backlog (Product-Rules Seção 8.7).
 
---
 
## [Nome da feature em linguagem de produto, não técnico]
 
**Contexto**
 
Onde isso apareceu, o que estava sendo feito quando a necessidade surgiu.
 
**Problema**
 
O que não funciona hoje e por que isso importa pro produto, não só tecnicamente.
*Exemplo:* caso real que ilustra a falha, se houver.
 
**Solução**
 
O que vai existir quando isso estiver pronto, em uma frase, sem detalhe de implementação.
 
**Como**
 
Os blocos de decisão necessários, sem aprofundar em cada um. Nível de plano macro, não de execução.
*Exemplo:* cada bloco de decisão acompanhado de um caso concreto que mostra como funciona na prática.
 
**Objeção** *(opcional)*
 
Risco e observações importantes que podem inviabilizar ou causar dano colateral em outra parte do produto.
 
---
 
## 1) Suporte ao aprendizado por estrutura fixa com slot variável
 
**Contexto**
 
Durante debug do pipeline de classificação de seção (doc-extraction), ao analisar material de Instagram com padrão repetido tipo "I'm ___" (10 frases: I'm happy, I'm tired, I'm late, I'm hungry), identificamos que o sistema só reconhece 3 tipos de conteúdo hoje: vocabulary, text, exercise. Nenhum cobre estrutura gramatical com slot variável.

Ajuste paliativo de 03/dez/2026: com foco gramatical, o conteúdo gerado gerava frase inteira no `term` ("This boss is harder than the others"). O `gen-content` passou a pedir o recorte da estrutura ("harder than", "the fastest") e o `hint` passou a trazer a função gramatical. Isso só evita a frase como item, não ensina o padrão nem testa aplicação a contexto novo. Este item continua sendo a solução de longo prazo para conteúdo gramatical.
 
**Problema**
 
vocabulary trata cada frase como par termo-significado isolado, gerando recall solto por instância e perdendo o ponto pedagógico real: o aluno aprende o padrão, não decora frases separadas que compartilham a mesma raiz estrutural. text não serve porque os exemplos são paralelos, não narrativa contínua. Quase todo curso estruturado (Wizard, Cultura Inglesa, livros didáticos) ensina dessa forma em algum estágio, principalmente em níveis básico e intermediário. Sem reconhecer isso, o Fluizer descarta ou maltrata uma fração grande do material real que professor e aluno vão subir.
*Exemplo:* "I'm ___" com I'm happy, I'm tired, I'm late, I'm hungry classificado hoje teria que cair em vocabulary, gerando 4 perguntas de recall desconectadas, sem testar se o aluno consegue aplicar o padrão a um contexto novo.
 
**Solução**
 
Novo sectionType `structure`, que reconhece padrão fixo com slot variável e gera pergunta de aplicação a contexto novo, testando generalização em vez de memorização.
 
**Como**
 
Critério de classificação no doc-extraction: 2+ itens compartilham trecho fixo idêntico, e esse trecho isolado não se sustenta como frase completa (teste: remover o slot quebra a frase ou não).
*Exemplo:* "I'm ___" quebra sem o slot, então é structure. "happy" sozinho não quebra, então é vocabulary, mesmo estando ao lado de tired, late, hungry numa lista temática.
 
Schema: a definir. A tabela Section foi removida; o molde (`fixedPattern`, ex: "I'm ___") e a classe gramatical do slot (`slotHint`, ex: "adjetivo de sentimento ou estado") cabem como chaves novas no item de `Doc.contentData` (JSON, sem migração), ao lado de `term`, `termVariants` e `meaningVariants`. Não confundir com `DocItem`, que é o pedaço cru de cada arquivo enviado. `answerKey` da Question muda de string fixa para regra (padrão + restrição do slot + contexto da pergunta).
 
Formato de pergunta: um só, nome `structure` (sem necessidade de nome separado do sectionType, mesma lógica de text e exercise que têm formato único). Dá situação nova em PT, pede a frase em EN aplicando o padrão.
*Exemplo:* fixedPattern "I'm ___", slotHint "adjetivo de estado". Pergunta gerada: "Você está com muito sono agora, como diz isso em inglês?". Resposta esperada: qualquer frase que respeite "I'm" + adjetivo de estado compatível com a situação, ex: "I'm sleepy" ou "I'm tired".
 
Avaliação em dois estágios via LLM, não dá pra fazer por regra fixa: primeiro estrutural (usou o padrão certo?), depois semântico (o slot preenchido responde à situação pedida?).
*Exemplo:* resposta "I'm happy" pro contexto de sono: estrutura certa, semântica errada, wrong. Resposta "I sleepy" pro mesmo contexto: estrutura errada (faltou o "am"), wrong direto, sem avaliar semântica. Resposta "I'm tired": estrutura e semântica certas, right.
 
**Objeção**
 
Avaliação em dois estágios é mais cara que a avaliação atual de vocabulary, porque exige LLM julgando duas dimensões ao mesmo tempo (estrutura e semântica) em vez de match simples. Risco de classificação ambígua em seções com poucos exemplos (2-3 itens) permanece mesmo com o critério definido, exige teste com material real antes de confiar no doc-extraction sem revisão.
 
Depende deste item a possibilidade de o catálogo de foco linguístico do fluxo de nova atividade (Product-Rules Seção 15) oferecer um ponto do tipo padrão fixo com slot variável como opção de geração, hoje fora de escopo até `structure` existir.
 
---
 
## 2) TTS como benefício de tier superior (pool diário separado)
 
**Contexto**
 
Áudio no feedback já está em produção como rollout parcial e uniforme, controlado por fração configurável (Product-Rules Seção 6.1, Product-Brief Seção 4 e 9). Fora do que já foi entregue, restava a ideia de usar frequência de áudio como alavanca comercial.
 
**Problema**
 
Hoje a fração de áudio é a mesma para qualquer usuário, sem diferenciação entre trial/Pro nem gatilho de upgrade vinculado ao formato. O produto tem um recurso de listening validado sem monetização própria associada a ele.
 
**Solução**
 
Usuário em tier superior recebe áudio com frequência maior que o padrão, funcionando como benefício percebido de upgrade, com um pool diário de áudio próprio, separado do rollout padrão.
 
**Como**
 
Pool diário de áudio segregado por tier: usuário padrão mantém a fração já validada, tier superior recebe fração maior.
*Exemplo:* padrão gera áudio em 1 a cada X respostas, tier superior em 1 a cada Y respostas, com Y menor que X.
 
Escopo aberto só depois que o pipeline atual de geração e envio de áudio estiver estabilizado, não é prioridade imediata.
 
**Objeção**
 
Só faz sentido investir nisso depois de confirmar, com taxa de reprodução real (não só de entrega), que o rollout atual já gera percepção de valor. Segmentar por tier antes dessa validação é otimizar sobre um sinal ainda não comprovado (ver nota de revisão em Product-Brief Seção 10).
 
---
 
## 3) Classificação de objetivo, eixo e tema para material de upload
 
**Contexto**
 
O fluxo de nova atividade (Product-Rules Seção 15) grava objetivo, assunto e ponto no material com origem `generated`, porque esses dados já chegam como parâmetro de entrada da geração. Material de upload (`origin: upload`) não tem esse metadado hoje, o doc-extraction só extrai título.
 
**Problema**
 
Sem esse dado para upload, não é possível ter visão agregada de que tipo de conteúdo os usuários trazem por conta própria (quantos % de material de trabalho, viagem, etc.), nem comparar esse padrão com o que é escolhido no fluxo de geração. A informação existe implicitamente no conteúdo do material, mas não é capturada em lugar nenhum.
 
**Solução**
 
Doc-extraction passa a inferir objetivo e eixo aproximados (e, quando fizer sentido, um tema) a partir do conteúdo do material enviado, gravando no mesmo campo `metadata` já usado pelo material `generated`.
 
**Como**
 
Diferente da geração (onde o LLM recebe objetivo e eixo como restrição e valida o tema contra eles), aqui o LLM precisa classificar livremente a partir do conteúdo, sem restrição prévia. É inferência, não validação, prompt e critério de acerto diferentes do fluxo de nova atividade.
 
Tema aberto pode não fazer sentido no caso de upload da mesma forma que faz no caso gerado, já que não existe uma intenção verbalizada antes do envio, só o conteúdo do material em si. Objetivo e eixo aproximados são o valor mais claro aqui, tema fica em aberto até haver um uso concreto que justifique a inferência.
 
**Objeção**
 
Nenhuma feature hoje consome essa informação para material de upload, é dado puramente analítico neste momento. Baixa prioridade até que uma decisão de produto concreta dependa dele.
 
---
 
## 5) Imagem só para itens que dá para ilustrar
 
**Contexto**
 
Nos testes de `image_recognition` com rollout em 100%, várias rodadas passaram sem nenhuma pergunta com imagem. Hoje a tentativa que não gera imagem já conta como aparição na rotação, então o formato não é mais tentado em toda pergunta, e existe a transcrição de imagem, com critério mais amplo. Mas a decisão de "dá para ilustrar" ainda acontece só depois que o formato já foi escolhido.
 
**Problema**
 
O item da pergunta é fixo pela posição no material e só o LLM de geração diz se ele é ilustrável. Em material com muita expressão ou phrasal verb, cada tentativa de imagem que cai para outro formato ainda gasta uma geração extra.
*Exemplo:* lista com "break the ice", "look forward to", "suitcase": a imagem pode cair na vez dos dois primeiros, falhar, e só sair numa rodada seguinte.
*Dado de teste:* "happy" caiu em tradução de áudio enquanto "quiet morning" caiu em transcrição de imagem. Item e formato são escolhidos sem se conhecerem, então item ilustrável e formato de imagem raramente coincidem. O critério de imagem já foi afrouxado (núcleo visual, pergunta guia, equivalentes); falta a seleção do item, que hoje é o próximo item ainda não usado da lista `Doc.contentData`, sem olhar o formato.
 
**Solução**
 
Cada item do material já sabe, desde o processamento, se pode virar pergunta com imagem.
 
**Como**
 
O doc-extraction marca imageabilidade por item com o mesmo critério do bloco de exemplos de `image_recognition`: objeto, ação, estado, sentimento ou lugar em que o sentido literal da cena é o sentido real do termo.
*Exemplo:* "suitcase" é marcado ilustrável; "break the ice" não, porque gelo quebrando mostra outro sentido.
 
O sorteio de formato só oferece imagem quando o item da vez é ilustrável.
*Exemplo:* chegou a vez de "suitcase" e a imagem está atrasada na rotação: sai pergunta com imagem. Chegou a vez de "break the ice": a imagem nem entra no sorteio.
 
**Objeção**
 
A marca mora no item de `Doc.contentData`, como chave nova do JSON, sem migração. Material já processado não tem a marca (sem backfill, vale só para material novo ou reprocessado). O critério passa a viver em dois prompts (extração e exemplo de formato) e pode divergir.
 
---
 
## 6) Canal de suporte dentro do app
 
**Contexto**
 
O suporte hoje é acionado pelo comando `/suporte` enviado no próprio chat de prática. Com a assinatura recorrente, ele passou a ser também o caminho para renovar ou cancelar acesso pago fora da Stripe (Pix, cortesia), indicado na página de planos.
 
**Problema**
 
O pedido de suporte se mistura com a conversa de prática, fica solto no histórico e não tem um lugar próprio para o usuário descrever o problema e acompanhar a resposta.
*Exemplo:* o usuário envia `/suporte` no meio de uma rodada de perguntas para cancelar um acesso pago por Pix; a resposta chega horas depois, entre perguntas e feedbacks, e ele não sabe se o pedido foi recebido.
 
**Solução**
 
Uma janela própria no app para o usuário enviar uma mensagem ao suporte, separada do chat de prática.
 
**Como**
 
Onde a janela fica acessível: um ponto de entrada fixo, sem depender de comando digitado.
*Exemplo:* item "Suporte" no menu da conta e um link na página de planos para quem tem acesso pago por fora.
 
O que o usuário envia: texto livre e, se fizer sentido, um anexo para mostrar o problema.
*Exemplo:* "Paguei por Pix e quero cancelar", com o comprovante anexado.
 
Como a mensagem chega ao suporte: um destino único e rastreável, com o contexto do usuário junto (plano, data de expiração, última assinatura).
*Exemplo:* o pedido entra numa fila de atendimento já mostrando que o acesso é pago por fora e vence em 12/11.
 
Como a resposta volta ao usuário: dentro da mesma janela, com aviso de resposta nova, sem passar pelo chat de prática.
*Exemplo:* o usuário abre o app, vê um indicador no item "Suporte" e lê a resposta no histórico daquele pedido.
 
**Objeção**
 
Durante a transição, `/suporte` no chat e a janela própria convivem, e os pedidos podem se dividir entre os dois canais. Também exige uma rotina de atendimento para responder dentro do app, que hoje não existe.
 
---
 
## 8) Formatos de pergunta como módulos isolados
 
**Contexto**
 
Surgiu ao adicionar o formato `image_transcription` (usuário descreve uma imagem ou cena em inglês). Com vários formatos convivendo, manter prompts e código de cada um ficou pesado.
 
**Problema**
 
Prompts e código dos formatos estão misturados. Mudar um formato pode afetar outro, cada formato novo espalha alterações por vários pontos do sistema e fica difícil saber qual trecho pertence a qual formato. O custo de adicionar ou ajustar formato cresce a cada formato novo.
*Exemplo:* para criar `image_transcription` é preciso mexer em prompts e trechos de código compartilhados com os outros formatos, com risco de quebrar `image_recognition` ou os formatos de texto.
 
**Solução**
 
Cada formato vive na própria pasta, com seus prompts e seu código seguindo o mesmo modelo, e o núcleo carrega só o formato da vez. Criar um formato novo passa a ser criar uma pasta nova a partir do modelo.
 
**Como**
 
Prompts: uma pasta por formato, com o prompt quebrado em partes menores (geração, exemplos, avaliação, feedback). O que é comum a todos fica num lugar compartilhado.
*Exemplo:* `prompts/formats/image_transcription/` com `generate`, `examples` e `evaluate`, reaproveitando o tom de feedback da pasta compartilhada.
 
Código: a mesma quebra por formato. Todo formato expõe o mesmo contrato: como gera a pergunta, como avalia a resposta, como é exibido e do que depende (imagem, áudio, item ilustrável).
*Exemplo:* `image_transcription` declara que precisa de imagem, gera a cena, avalia a descrição e usa o componente de exibição com imagem.
 
Núcleo: um registro de formatos. Rotação, SM-2, persistência e envio não conhecem detalhes de nenhum formato, só consultam o registro.
*Exemplo:* a rotação pergunta ao registro quais formatos são elegíveis para o item da vez (encaixa com o item 5, imagem só para itens ilustráveis).
 
Migração: formato por formato, mantendo o comportamento idêntico, começando pelo mais simples. Se o `image_transcription` ainda não estiver pronto, ele pode ser o primeiro a nascer no modelo novo.
 
**Objeção**
 
Refatoração sem ganho visível para o usuário, com o desenvolvimento pausado e foco em vender. Risco de regressão em formatos que hoje funcionam, então cada um precisa ser testado na migração. Fazer junto com o próximo formato, não como projeto separado. Cuidado com abstração prematura: o contrato deve sair dos formatos que já existem, não de formatos imaginados para o futuro (como vídeo).
 
---
 
## 9) Conteúdo da atividade como lista estruturada em vez de texto por linha

> **Implementado em 03/12/2026 (`Doc.contentData`, `Question.contentItemId`), aguardando produção.** Regra em Product-Rules Seções 2, 3, 6 e 6.2; decisão em Technical-Decisions. O item sai daqui quando estiver em produção. O texto abaixo é o desenho original: o leitor com fallback, `contentItems`, `aliases` e `tags[]` foram substituídos por backfill completo, `contentData`, `termVariants`/`meaningVariants` e nenhum campo de tags.
 
**Contexto**
 
Levantado em 02/dez, ao desenhar a trilha (item 10). Hoje `Doc.content` é texto corrido, um item por bloco separado por linha em branco, e o item da pergunta é escolhido por posição em `generateQuestionIfPoolNotFull`: `blocks[activity.questionCount % blocks.length]`, com `splitContentIntoBlocks` fazendo o parsing.
 
**Problema**
 
Três coisas saem disso. O parsing é frágil e o formato de linha é irregular de propósito (distinção entre parênteses, traduções equivalentes por vírgula). O item não tem identidade, então entrada de item novo pelo `mergeDoc` desloca a posição de todo mundo e o módulo passa a apontar para outro item. E as variações aceitas não existem no conteúdo: são inventadas pelo `gen-vocabulary` a cada geração, então o mesmo item aceita conjuntos diferentes de resposta em rodadas diferentes.
*Exemplo:* `buildRegeneratedContent` remonta o bloco como `${term} - ${meaning}${hint}` a partir da `Question` em vez de ler o item original, e perde o que o bloco tinha além disso. E `questionLimit = max(blocks.length, 10)` com o módulo faz item repetir na primeira rodada quando a geração devolve menos de 10 itens.
 
**Solução**
 
O conteúdo gerado ou extraído passa a ser uma lista de objetos com campos próprios e id estável por item, continuando a ser conteúdo de leitura: a interação segue em `Question`.
 
**Como**
 
Coluna nova `contentItems Json?` **ao lado** de `content`, não no lugar dela. O leitor prefere `contentItems` e cai no `splitContentIntoBlocks` atual quando for null. Doc novo nasce estruturado, doc antigo continua funcionando, rollback é de graça e o backfill sai do caminho crítico.
 
Campos por item: `id` (ulid), `order`, `term`, `meaning`, `aliases[]`, `hint` (a distinção, que hoje virava `termHint`), `raw` (a linha original, para o backfill nunca perder nada quando o parser errar) e `tags[]` vazio por enquanto, que é onde o complemento de língua do Core Inventory entra no item 10 sem nova migração.
 
`Question.contentItemId` como string simples, sem foreign key. Serve para referência estável quando entra item no meio e para a regeneração ler o item original em vez de remontar a string. Não serve para consulta de item fraco ou cobertura, que já saem de `Question` (`term`, `status`, `score`).
 
`aliases` deixa de ser decisão por pergunta e passa a ser propriedade do conteúdo, gerada uma vez. Melhora consistência de avaliação entre rodadas, encurta o bloco de regras de variações do `gen-vocabulary` e sai mais barato.
 
`questionLimit` passa a ser `min(items.length, 25)` e o seletor anda por item ainda não usado, sem módulo e sem dar a volta.
 
`gen-content.md` e `doc-extraction.md` passam a devolver a lista em vez de `content: string`. Nos dois casos o prompt **encurta**, porque metade das regras de formatação de linha deixa de existir.
 
**Objeção**
 
O backfill de doc antigo vai errar em alguns casos pela irregularidade do formato de linha, daí o campo `raw`. Doc de atividade ativa no meio da prática é o único caso em que a conversão tem que preservar posição e contagem, e é mais um motivo para o leitor com fallback em vez de conversão em massa. Não criar tabela: os itens são 25 por doc, sempre lidos juntos, sempre no escopo de uma atividade. E não reaproveitar o nome `DocItem`, que já existe e significa o pedaço cru de cada arquivo enviado.
 
Destrava o item 5 (a marca de imageabilidade por item passa a ter onde morar) e parte do item 1 (`fixedPattern` e `slotHint` passam a caber no item).
 
---
 
## 10) Trilha CEFR com nivelamento
 
**Contexto**
 
Desenhado em 02/dez, consolidando as decisões de 30/nov e 01/dez: a maioria de quem entra é básico e intermediário, o foco é A1 a B2, C1 e C2 ficam fora, cada item da trilha é um can-do que vira uma atividade, a estrutura tem dono igual à do professor, e a trilha oficial é cadastrada numa conta do próprio Fluizer a partir do CEFR can-do mais o Core Inventory do British Council/EAQUALS.
 
**Problema**
 
Hoje o usuário escolhe o que estudar e isso virou problema em vez de liberdade: ele não sabe o que estudar, acerta a primeira atividade e não sabe qual é a próxima, não vê começo, meio e fim, e o trial de 7 dias passa sem direcionamento. Sem cronograma claro que começa num clique e vai até o fim, ele não avança nem paga.
 
**Solução**
 
Uma trilha ordenada de can-do por nível, em que concluir uma atividade abre a próxima automaticamente, e um nivelamento curto que coloca a pessoa no ponto certo da trilha.
 
**Como**
 
O achado que define o tamanho da mudança: a unidade de SM-2 hoje não é a pergunta, é o item de conteúdo. A `Question` é a roupa que o item veste naquela rodada, e `reopenForSending` com `regenerate` já prova isso ao gerar outra pergunta para o mesmo `term`. Então a trilha entra **só na cabeça do pipeline**. Formato, avaliação, SM-2, score, resumo e gráficos continuam rodando como estão.
 
O que o Core Inventory resolve: o CEFR can-do diz o que a pessoa consegue fazer e não diz qual inglês ela precisa para isso. O Core Inventory é a lista que preenche esse buraco, em funções, gramática e léxico por nível. O `FOCUS_ENUM` atual já é um Core Inventory tosco; a diferença é que o foco para de ser escolha do usuário e passa a vir do item da trilha.
 
Banco: `Track` (dono, título, visibilidade), `TrackItem` (`order`, `cefrLevel`, `canDo`, situação, objetivo, complemento de língua em JSON com funções, gramática, léxico e `focusKeys`, mais `domainKey` para reaproveitar os 4 objetivos já usados em imagem, copy e URL), `UserTrack` (posição da pessoa) e `Activity.trackItemId` **nullable**. O nullable é a garantia de não quebrar nada: atividade sem `trackItemId` é a atividade livre de hoje, incluindo material enviado pelo usuário.
 
Nível: nova coluna `User.cefrLevel`, sem mexer no enum `Level`, que continua sendo a alavanca de dificuldade em todos os prompts, no TTS pace e nos blocos de exemplo. A1 e A2 derivam `basic`, B1 deriva `intermediate`, B2 deriva `advanced`. O `cefrLevel` manda e o `Level` é calculado.
 
Geração: novo prompt `gen-track-content.md`, irmão do `gen-content.md`, que recebe can-do, situação e complemento de língua em vez de tema e foco, e devolve a **mesma** lista de itens do item 9. O `Doc` nasce igual, `source: generated`, com `trackItemId` no metadata.
 
Seed: a trilha oficial é editada como JSON versionado no repo e carregada por script, no padrão dos `scripts/generate-*`. O banco é só o destino.
 
Avanço automático: reaproveita `isActivitySuggestionEligible` (score médio 7) e `maybeSendActivitySuggestion`. Com `trackItemId` presente, a sugestão deixa de ser "troque de atividade" e passa a ser "você concluiu este can-do, seguir para o próximo", com botão que cria a próxima atividade e move `UserTrack.currentItemId`.
 
Nivelamento: tabela `Placement` separada, **nunca** reaproveitando `Question`, senão contamina SM-2, score da atividade e gráficos. Refazer cria outro registro. Perguntas de banco fixo, não geradas por LLM, por dois motivos: calibração (resultado só é comparável se todos responderem os mesmos itens) e custo/latência no momento em que a pessoa está mais perto de desistir. Reaproveita os formatos `choice` e `gap_fill` que já são renderizados. Avançado não leva recusa seca: cai na atividade livre que já existe, que passa a ser o modo de quem está fora da trilha.
 
Visão de trilha no app: lista de can-dos com concluído, atual e próximos, mais indicador de progresso. É o artefato de venda e o que mata o "não sei o que estudar".
 
Ordem interna sugerida: trilha em banco invisível, atividade a partir do can-do, avanço automático, nivelamento, visão de trilha.
 
**Objeção**
 
O conflito com a Seção 16 do Product-Rules, que proibia copy de módulo, nível desbloqueado ou etapa concluída, foi resolvido em 06/12/2026: a proibição de linguagem de percurso caiu, a trilha guiada passou a ser o modo padrão e a atividade livre e o material do usuário ficaram como modo alternativo. A Seção 16 já foi reescrita e o risco 2 do Product-Brief também. O que continua valendo para a trilha: progresso e avanço dito em linguagem de uso real, derivada do can-do, sem jargão de curso ("módulo", "aula", "lição", "unidade", "capítulo", "nível desbloqueado", "curso").
 
O nivelamento devolve fricção exatamente onde ela acabou de ser removida: a descoberta de 26/out foi que o campo de telefone no login matava cadastro, e a reação foi tirar fricção da entrada. Teto de 6 perguntas, enquadrado como prática e não como prova, com "escolher meu nível" visível.
 
Não prometer prazo para chegar a um nível. A trilha permite vender resultado esperado por can-do com base no CEFR, que é verificável, e não promessa de tempo, que queima credibilidade.
 
---
 
## 11) Aposentadoria do formato cenário e possível substituto de produção
 
**Contexto**
 
Levantado em 03/dez, ao corrigir a apresentação do cenário. A situação vinha terminada em dois pontos com o significado em português colado depois, como etiqueta solta, e o feedback repetia a pergunta inteira com o termo após os dois pontos, violando as regras da Seção 6 (proibido repetir ou parafrasear a pergunta; no cenário a frase deve resumir a situação). Ao desenhar a correção, ficou claro que o problema não era de formatação.
 
**Problema**
 
O cenário está espremido entre dois formatos que já fazem o trabalho dele. Se usa o significado em português para desambiguar, o contexto em inglês vira enfeite, porque a pergunta já entregou a resposta, e o formato colapsa em recall com uma frase decorativa na frente. Se tira o português para o contexto voltar a ter função, a pergunta fica vaga e a situação precisa crescer para compensar, o que aumenta o atrito de leitura no celular, onde a prática acontece. Não existe ponto confortável entre os dois extremos, e é por isso que cada tentativa de ajuste até agora resultou em algo redundante ou esquisito.
 
**Solução**
 
O cenário sai do sorteio e, confirmado que não faz falta, sai do código. Se um formato de produção mais exigente fizer falta depois, ele nasce como formato novo, não como conserto do cenário.
 
**Como**
 
Primeiro passo, já executado em 03/dez: `scenario` comentado na lista de formatos sorteáveis, sem apagar código, sem migração e sem mexer no enum. Pergunta de cenário já gerada continua funcionando em reexibição e revisão, só param de sair novas. O sorteio redistribui o peso sozinho entre os oito formatos restantes.
 
Remoção definitiva depois de confirmar que a cobertura de vocabulário não piorou: o valor do enum fica, porque existe dado antigo apontando para ele, e saem o bloco de exemplos, o trecho de geração, a formatação determinística do fechamento e a entrada em `EVAL_TIP_ALTERNATIVE_FORMATS`.
 
Possível substituto, só se a falta aparecer: dar o termo em inglês e pedir que o usuário escreva uma frase usando ele numa situação dada. Pergunta curta e inequívoca, e genuinamente diferente de tudo que existe hoje, porque pede frase e não palavra.
*Exemplo:* termo `customer service`, situação "an angry client calls about a late delivery". Resposta esperada: qualquer frase em inglês que use o termo corretamente e faça sentido na situação.
 
**Objeção**
 
O substituto tem custo real: digitação longa no celular e avaliação semântica, que é mais cara e mais ruidosa que a avaliação de vocabulário de hoje. Com o desenvolvimento pausado e o foco em vender e reter, não há motivo para construir isso agora. Se nascer, que nasça junto do item 8, já no modelo de formato como módulo isolado, e não como mais um formato espalhado pelo código atual.
 
---
 
## 12) Prática por nível e tier de formato, com formatos novos
 
**Contexto**
 
Desenhado em 08/dez/2026, ao discutir como a trilha (item 10) atenderia iniciante. A conversa começou pelo público A1 e terminou num problema mais geral: o sorteio de formato (Product-Rules Seção 4) é balanceado entre todos os formatos permitidos, igual para qualquer usuário e qualquer termo, e a única diferença real entre básico e avançado hoje é o idioma do enunciado (Seção 5).
 
**Problema**
 
Os formatos centrais exigem produção fria em inglês: recall pede o termo de cabeça, gap fill pede completar a frase, transcrição de áudio avalia palavra a palavra. Quem está começando erra tudo e sai, e isso trava o maior público do produto. No outro extremo, a revisão espaçada traz o termo sempre no mesmo formato, ou gera pergunta nova, que custa LLM, em vez de variar a exigência.
*Exemplo:* termo "waiting" aparece pela primeira vez para um usuário básico e sai como recall. Ele nunca viu a palavra escrita, erra, e o SM-2 reagenda para o dia seguinte, onde pode sair recall de novo.
 
**Solução**
 
Cada formato ganha um `tier` fixo por exigência, e cada termo guarda em que tier está. O nível do usuário define teto e piso. A revisão volta no mesmo termo, mas em formato diferente, sempre dentro da faixa que a pessoa consegue responder.
 
**Como**
 
`tier` do formato é constante no código, como o próprio `QuestionFormat`. Critério: quanto a pessoa precisa produzir em inglês de cabeça, ou reconstruir a partir do áudio.
 
- **Tier 1, reconhecimento, zero produção:** múltipla escolha, reconhecimento por imagem, ouvir e escolher *(novo)*.
- **Tier 2, responde sem produzir inglês livre:** recall invertido, tradução de áudio, montar a frase com peças *(novo)*.
- **Tier 3, produção curta em inglês ou reconstrução a partir do áudio:** gap fill, recall, ouvir e montar a frase *(novo)*.
- **Tier 4, produção livre ou exata:** transcrição de imagem, transcrição de áudio.
 
`tier` do termo é um inteiro guardado junto do estado de SM-2 do item. Acerto sobe um, erro e parcial mantêm, independente de ser o mesmo dia ou não. Descer foi descartado: só sobe quem acerta, então quem não sabe para de subir sozinho, e descer prenderia a pessoa nos tiers baixos mesmo repetindo muito.
 
Nível define teto e piso: iniciante começa no 1 e vai até o 3, intermediário começa no 2 e vai até o 4, avançado começa no 3 e vai até o 4.
 
Sorteio: antes da rotação balanceada que já existe, filtra os formatos cujo tier é igual ao tier atual do termo. A rotação roda dentro do grupo filtrado, então a variação que tira a mesmice continua igual.
*Exemplo:* "waiting" entra no tier 1 e sai como reconhecimento por imagem. Acerta, vai para o 2, e na volta sai como tradução de áudio. Acerta, vai para o 3, sai como recall e erra. Fica no 3, e na volta sai como gap fill, que é o outro formato do mesmo tier.
 
Fallback desce, nunca sobe. Termo não ilustrável no tier 1 cai para múltipla escolha; se nenhum formato do tier funcionar, desce um tier. Subir entregaria pergunta que a pessoa ainda não tem condição de responder.
 
`tier` é independente do SM-2. O SM-2 decide **quando** o termo volta, o tier decide **como** ele volta. O tier nunca mexe em `interval`, `easeFactor` ou `nextRevisionAt`.
 
Formatos novos, nesta ordem:
 
1. **Montar a frase com peças** (tier 2). As palavras da frase embaralhadas, o usuário ordena. Usa a frase de demonstração que já é gerada, sem chamada nova de LLM e sem mídia. É o único formato que trata ordem das palavras, que hoje nenhum formato cobre.
2. **Ouvir e montar a frase** (tier 3). Mesma interface do anterior, mas o enunciado é o áudio em vez do texto. É o degrau que falta entre tradução de áudio (ouve e responde em português) e transcrição de áudio (ouve e escreve exato). Precisa de 1 ou 2 palavras distratoras fora da frase, senão a pessoa monta pela gramática sem ouvir.
3. **Ouvir e escolher** (tier 1). Ouve a frase e escolhe entre 4 opções. Reaproveita o áudio de pergunta e o mecanismo de escolha que já existem. Tira o iniciante do silêncio, já que hoje os dois formatos de escuta são tier 2 e tier 4.
 
Ordem de implementação: `tier` primeiro, sobre os formatos que já existem, depois os três formatos novos nessa ordem. Os dois primeiros compartilham a mesma interface.
 
**Objeção**
 
`tier` sozinho deixa o iniciante com 2 formatos no tier 1 e 2 no tier 2, e a regra de não repetir o formato anterior transforma isso em alternância previsível. Por isso os formatos novos vêm na sequência, não depois. Ainda assim, `tier` sozinho já é melhor que hoje para o iniciante, que hoje recebe recall e transcrição de áudio sem condição de responder, então dá para cortar escopo aí sem quebrar nada.
 
Onde o `tier` do termo mora depende de onde o estado de SM-2 vive. O SM-2 é descrito por pergunta (`easeFactor`, `interval`, `nextRevisionAt`, `revisionCount`), mas o item 10 registra que a unidade real é o item de conteúdo. O tier é do termo, não da pergunta, então essa indefinição precisa ser resolvida antes de implementar, senão o tier reinicia a cada pergunta nova gerada para o mesmo termo.
 
Três formatos novos é exatamente o gatilho do item 8 (formatos como módulos isolados), cuja própria objeção diz para fazer junto do próximo formato e não como projeto separado. Fazer os três no modelo atual é espalhar código por vários pontos três vezes seguidas.
 
O iniciante fica pesado em imagem e áudio, que são os formatos caros, e é o público que menos paga. Não é motivo para não fazer, é motivo para o pool do iniciante ser menor, com mais repetição sobre os mesmos termos.
 
**Ouvir e repetir ficou fora desta leva.** Seria TTS fala, usuário repete, Whisper transcreve e compara palavra a palavra. Não fecha buraco nenhum (o tier 2 já fica cheio sem ele), é o mais caro dos quatro (gravação, Whisper, comparação tolerante, falso negativo por sotaque) e é o menos confiável, porque o Whisper conserta pronúncia ruim em palavra certa. Se nascer, nunca pode ser apresentado como avaliação de pronúncia, e a avaliação tem que ser folgada e nunca travar a progressão.
 
Nomenclatura: `tier` nos dois lados, formato e item, nunca `level`, que já existe no enum `Level` (basic, intermediate, advanced) e causaria confusão permanente.
