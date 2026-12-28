# Fluizer - Product Backlog

> Ideias e features que impactam estrategicamente o produto. Não é lista de bugs nem ajustes pequenos.
> Cada item segue a estrutura abaixo. Exemplo dentro de cada bloco quando ajudar a tornar o abstrato concreto, principalmente em Como.
> Numeração é só referência rápida entre conversas, não indica prioridade.
> Backlog é intenção não implementada. Assim que um item vira produto real, o conteúdo migra para Product-Brief.md (o que existe, por que existe) e Product-Rules.md (regra de negócio que passa a valer), e o item sai daqui. Nenhum item deve viver duplicado entre backlog e os dois documentos de referência, senão viram fonte de verdade errada para prompts futuros de Claude Code.

---

## Ordem de ataque decidida (10/dez/2026)

Esta seção é a única parte do documento que indica prioridade. A numeração dos itens continua sendo só referência de conversa.

1. **Item 13, criação de atividade por nível com cards de situação.** Primeiro porque entrega o nível, que é o que falta para o conteúdo parar de sair muito básico ou muito avançado, e porque corta duas perguntas da entrada sem depender de nada novo.
2. **Item 14, sequência assistida por IA.** Entra junto do 13 e vai para produção com ele. É o item que toca todo usuário em toda atividade, e é dele que sai o reposicionamento.
3. **Item 15, atividade de nivelamento.** Só depois dos dois no ar, porque ele substitui a escolha manual de nível do item 13 e precisa do item 14 para o resultado ter onde aterrissar.

Saíram do backlog por terem virado produto: item 7 (janela de dúvida, 05/dez, Product-Rules Seção 8.7), item 9 (conteúdo da atividade como lista estruturada, `Doc.contentData` e `Question.contentItemId`, Product-Rules Seções 2, 3, 6 e 6.2) e item 12 (tier de formato e os três formatos novos, 09/dez).

Saiu do backlog por ter sido substituído: item 10, trilha CEFR com nivelamento. A trilha ordenada e curada foi descartada em 10/dez porque exigia curadoria, criava teto e empurrava o produto para território de curso. O que resolve o mesmo problema sem isso são os itens 14 e 15. O nivelamento sobrevive, em outra forma, no item 15.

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

## 13) Criação de atividade por nível, com cards de situação

**Contexto**

Desenhado em 10/dez/2026, usando o onboarding de três entradas (objetivo, lista e doc) que já está em produção. Lista e doc funcionam porque o usuário já traz o dado e sabe o que está fazendo. A entrada por objetivo não: ele escolhe um objetivo, depois escolhe um item entre vários ou escreve o assunto, e ainda responde o foco.

**Problema**

Duas coisas, e as duas machucam no mesmo lugar. A entrada por objetivo tem escolha demais para quem ainda não sabe o que quer, e isso acontece bem na janela do dia 0 ao dia 3, onde a desistência está concentrada. E não existe nível em lugar nenhum, então o conteúdo sai calibrado no escuro.
*Exemplo:* oferecer "cumprimentar alguém" para quem já é intermediário, ou "conduzir uma reunião" para quem está começando. Nos dois casos a primeira atividade, que é a única chance real de prender a pessoa, sai errada.

**Solução**

A entrada por objetivo vira uma lista curta de situações concretas filtradas pelo nível da pessoa, com o nível perguntado uma vez só, e um toque já começa a atividade.

**Como**

Nível perguntado uma única vez e gravado no usuário. Quem já informou nunca mais vê essa pergunta: vai direto para a lista de situações do nível dele.

As situações vêm de um JSON seed versionado no repo, no padrão dos `scripts/generate-*`, escritas em linguagem de uso real derivada do can-do, com nível em cada uma. Não é catálogo, não tem busca, não tem ordem e não precisa ser exaustivo. São dezenas de frases escritas à mão, e a geração que roda depois é a mesma de hoje.
*Exemplo:* "pedir comida e fechar a conta no restaurante", "fazer check-in no hotel e resolver um problema no quarto", "se apresentar numa reunião e explicar o que você faz", "escrever um e-mail pedindo mais prazo", "passar pela imigração no aeroporto", "puxar conversa sobre o fim de semana com um colega".

Mostrar de 6 a 8 por vez, misturando contextos, para a pessoa enxergar o alcance do produto sem voltar a ter excesso de escolha.

Objetivo e foco deixam de ser perguntados. O objetivo é deduzido do card tocado, e o foco passa a ser derivado da situação na geração, não respondido pelo usuário.

O campo livre de assunto continua existindo, como link secundário, porque o usuário pode querer algo que não vai estar na lista. É o mesmo fluxo de hoje, só deixa de ser o caminho principal.

Quem vem de anúncio chega com o parâmetro de URL (mesmo mecanismo do `?domain=`, Product-Rules Seção 15) e vê só os cards daquele contexto, sem passar por tela de escolha.

Com isso rodando, a tela de escolha sai do onboarding e passa a existir só quando o usuário vai criar uma atividade nova.

**Objeção**

Nível declarado pelo próprio usuário é pouco confiável, e em geral errado para baixo. Ele é provisório de propósito: o item 14 corrige com o tempo, sem a pessoa refazer nada, e o item 15 substitui a declaração por medição. Não congelar esse valor.

Não criar tabela nem estrutura de banco para as situações agora. JSON sorteado resolve, e se der certo migra depois.

A lista não precisa ser boa demais. Ela só precisa aguentar o primeiro toque, porque da segunda atividade em diante quem conduz é o item 14.

---

## 14) Sequência assistida por IA, com resumo de aprendizado

**Contexto**

Desenhado em 10/dez/2026, no lugar da trilha curada do antigo item 10. O gatilho foi perceber que o problema da escolha é diferente nas duas pontas: no dia 0 perguntar é ruim porque a pessoa não tem a resposta, e na atividade 5 perguntar é ruim porque o produto já sabe a resposta.

**Problema**

Terminada a atividade, o usuário passa por toda a escolha de novo, nos três modos. Isso é fricção de volta justamente no momento em que ele estava engajado, e é onde o churn come a base. A alternativa óbvia, uma trilha ordenada de can-do, foi descartada porque exige curadoria, ensino e sequência pensada, tem teto, e empurra o produto para competir com curso.

**Solução**

Cada atividade termina com a próxima já pronta, montada por IA a partir do que a pessoa acertou e errou, sem lista ordenada e sem curadoria.

**Como**

Resumo de aprendizado por usuário, atualizado uma vez no fechamento de cada atividade, quando já existe trabalho de fechamento rodando. Ele guarda, em forma compacta, o que precisa melhorar e o que dá para avançar. A IA nunca lê o histórico cru na hora do clique: é uma chamada por atividade, de tamanho estável, em vez de uma chamada que cresce conforme a pessoa usa mais.

O momento em que o card de sugestão aparece continua sendo decidido por cálculo (segunda rodada completa, `maybeSendActivitySuggestion`).

O que o card oferece: começar a próxima atividade sugerida ou escolher outra pelo fluxo do item 13. A IA roda uma vez, quando o card aparece, e não mais no clique (decisão de 28/dez/2026): sem isso o card não tinha título próprio e podia mostrar uma coisa e criar outra. A sugestão fica gravada e a modal reaproveita a mesma. O custo passa a existir para quem completa a segunda rodada, mesmo sem clicar, e segue sendo de tamanho estável.

Existe um tipo só de sugestão: um assunto novo e próximo, no nível atual, com mais uma chance no que a pessoa errou. No máximo 3 de cada 10 itens vêm dos erros, como o termo errado ou como itens que treinam um padrão que se repete. Não existe ordem fixa, então não há nada para curar. Regras em Product-Rules Seção 6.3.

O mesmo resumo alimenta duas coisas de graça: a correção do nível ao longo do tempo, sem refazer teste, e uma tela de "o que você já consegue fazer", que é artefato de venda e de retenção.

**Objeção**

Próxima atividade escolhida errada é pior do que pedir para escolher. Tem que ser um default óbvio e visível, com saída fácil para outra coisa, nunca avanço automático escondido.

Linguagem de percurso é permitida (Product-Rules Seção 16), mas sem jargão de curso: nada de módulo, aula, lição, unidade, capítulo ou nível desbloqueado, e nada de prometer prazo para chegar a um nível.

Esse é o item que sustenta o reposicionamento (a IA monta a jornada de cada um conforme o aprendizado individual), então ele não pode ficar atrás de refatoração nenhuma.

---

## 15) Atividade de nivelamento

**Contexto**

Desenhado em 10/dez/2026, como terceiro passo, depois dos itens 13 e 14 no ar. Substitui o nivelamento que estava desenhado dentro do antigo item 10, que previa tabela `Placement` separada e fluxo próprio.

**Problema**

Enquanto o nível for declarado pelo próprio usuário, ou não existir, os cards do item 13 e a calibração do item 14 trabalham sobre um dado ruim. E um teste de nivelamento tradicional devolve fricção exatamente onde ela acabou de ser removida.

**Solução**

A primeira atividade do usuário é uma atividade de nivelamento normal, avisada como tal, em que ele já entra respondendo e sai com o nível medido.

**Como**

Usa todo o fluxo atual de atividade, sem condição nova, para não criar caminho paralelo. A única diferença é uma flag de nivelamento na atividade.

Com a flag, a atividade é desconsiderada por tudo que usa histórico. Os quatro pontos a garantir, explicitamente, no prompt de implementação: SM-2 (os termos do teste não podem entrar na fila de revisão, senão a pessoa passa dias revisando palavra que nunca escolheu), score da atividade (o teste sobe até ela errar, então o score é baixo por construção), elegibilidade de sugestão e gráficos.

Nível medido por degrau, não por árvore. Guarda só a posição, um inteiro, com um pool de perguntas por degrau. Acerto sobe um, erro desce um, encerra depois de um número fixo de respostas, em torno de 8, e nunca termina num degrau que acabou de errar.

Começa no meio, no pré-intermediário, não no básico. Quem é básico desce em duas perguntas e quem é avançado sobe em duas, em vez de só um dos lados pagar o pedágio de responder pergunta óbvia e concluir que o produto é infantil.

Perguntas de JSON seed versionado, com várias possibilidades por degrau, sorteadas na criação da atividade. Isso resolve a decoreba de quem refaz o teste e mantém a comparabilidade entre usuários, que é o que permite calibrar a lista de situações do item 13 depois. Enriquecer o JSON em lote, fora do fluxo, se faltar variedade. Banco só depois, se precisar.

Formatos: reaproveita os já renderizados de reconhecimento e os que não exigem produção livre (escolha, reconhecimento por imagem, recall invertido, montar a frase).

Fechamento: uma linha dizendo o nível, com a próxima atividade já pronta ali e um link discreto para mudar o nível. O usuário pode refazer o teste quando quiser.

Quem clica em criar atividade sem ter nível medido escolhe o nível na mão, como no item 13, ou faz o teste.

**Objeção**

O fechamento não pode virar pergunta obrigatória do tipo "você concorda com essa avaliação?". Como feedback é ótimo, mas se travar reintroduz a fricção que o item 13 acabou de tirar. Confirmação implícita, com saída visível.

Não gerar as perguntas por LLM na hora. Latência e custo caem no pior momento possível, que é a primeira tela de um desconhecido, e perguntas diferentes por pessoa matam a comparabilidade.

O nível medido também não congela: o resumo de aprendizado do item 14 continua corrigindo depois. Nivelamento mede uso, não vocabulário, e alguém com vocabulário grande e uso ruim pode sair rotulado errado.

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

Schema: o molde (`fixedPattern`, ex: "I'm ___") e a classe gramatical do slot (`slotHint`, ex: "adjetivo de sentimento ou estado") entram como chaves novas no item de `Doc.contentData` (JSON, sem migração), ao lado de `term`, `termVariants` e `meaningVariants`. Não confundir com `DocItem`, que é o pedaço cru de cada arquivo enviado. `answerKey` da Question muda de string fixa para regra (padrão + restrição do slot + contexto da pergunta).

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

Usuário em plano superior recebe áudio com frequência maior que o padrão, funcionando como benefício percebido de upgrade, com um pool diário de áudio próprio, separado do rollout padrão.

**Como**

Pool diário de áudio segregado por plano: usuário padrão mantém a fração já validada, plano superior recebe fração maior.
*Exemplo:* padrão gera áudio em 1 a cada X respostas, plano superior em 1 a cada Y respostas, com Y menor que X.

Escopo aberto só depois que o pipeline atual de geração e envio de áudio estiver estabilizado, não é prioridade imediata.

**Objeção**

Só faz sentido investir nisso depois de confirmar, com taxa de reprodução real (não só de entrega), que o rollout atual já gera percepção de valor. Segmentar por plano antes dessa validação é otimizar sobre um sinal ainda não comprovado (ver nota de revisão em Product-Brief Seção 10).

Nomenclatura: aqui é **plano** de assinatura, nunca `tier`, para não confundir com o tier de formato que existiu até 10/dez (Technical-Decisions).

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
*Dado de teste:* "happy" caiu em tradução de áudio enquanto "quiet morning" caiu em transcrição de imagem. Item e formato são escolhidos sem se conhecerem, então item ilustrável e formato de imagem raramente coincidem. O critério de imagem já foi afrouxado (núcleo visual, pergunta guia, equivalentes); falta a seleção do item.

**Solução**

Cada item do material já sabe, desde o processamento, se pode virar pergunta com imagem.

**Como**

O doc-extraction marca imageabilidade por item com o mesmo critério do bloco de exemplos de `image_recognition`: objeto, ação, estado, sentimento ou lugar em que o sentido literal da cena é o sentido real do termo.
*Exemplo:* "suitcase" é marcado ilustrável; "break the ice" não, porque gelo quebrando mostra outro sentido.

O sorteio de formato só oferece imagem quando o item da vez é ilustrável. Isso entra depois do filtro de formatos do nível, que já está em produção, não antes.
*Exemplo:* chegou a vez de "suitcase", a imagem está atrasada na rotação: sai pergunta com imagem. Chegou a vez de "break the ice": a imagem nem entra no sorteio.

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

Surgiu ao adicionar o formato `image_transcription`. A objeção original dizia para fazer isso junto do próximo formato novo, não como projeto separado. Esse gatilho passou: os três formatos do item 12 (montar a frase com peças, ouvir e montar a frase, ouvir e escolher) foram entregues em 09/dez/2026 no modelo atual, espalhados pelo código como os anteriores.

**Problema**

Prompts e código dos formatos estão misturados. Mudar um formato pode afetar outro, cada formato novo espalha alterações por vários pontos do sistema e fica difícil saber qual trecho pertence a qual formato. Com onze formatos convivendo, o custo de ajustar qualquer um deles é maior do que era quando o item nasceu.

**Solução**

Cada formato vive na própria pasta, com seus prompts e seu código seguindo o mesmo modelo, e o núcleo carrega só o formato da vez. Criar um formato novo passa a ser criar uma pasta nova a partir do modelo.

**Como**

Prompts: uma pasta por formato, com o prompt quebrado em partes menores (geração, exemplos, avaliação, feedback). O que é comum a todos fica num lugar compartilhado.
*Exemplo:* `prompts/formats/image_transcription/` com `generate`, `examples` e `evaluate`, reaproveitando o tom de feedback da pasta compartilhada.

Código: a mesma quebra por formato. Todo formato expõe o mesmo contrato: como gera a pergunta, como avalia a resposta, como é exibido, em quais níveis entra e do que depende (imagem, áudio, item ilustrável).

Núcleo: um registro de formatos. Rotação, filtro por nível, SM-2, persistência e envio não conhecem detalhes de nenhum formato, só consultam o registro.
*Exemplo:* a rotação pergunta ao registro quais formatos são elegíveis para o item da vez, considerando o nível e, quando o item 5 existir, imageabilidade.

Migração: formato por formato, mantendo o comportamento idêntico, começando pelo mais simples.

**Objeção**

Refatoração sem ganho visível para o usuário, com o foco em vender e reter. Risco de regressão em formatos que hoje funcionam, então cada um precisa ser testado na migração. Como o gatilho do próximo formato já passou, isso agora só se justifica quando um formato novo voltar à mesa, ou quando o custo de mexer nos existentes virar problema concreto. Cuidado com abstração prematura: o contrato deve sair dos onze formatos que já existem, não de formatos imaginados para o futuro.

---

## 11) Remoção definitiva do formato cenário

**Contexto**

Em 03/dez/2026 o `scenario` foi comentado na lista de formatos sorteáveis, sem apagar código, sem migração e sem mexer no enum. Pergunta de cenário já gerada continua funcionando em reexibição e revisão, só pararam de sair novas. O sorteio redistribuiu o peso sozinho entre os formatos restantes.

**Problema**

O cenário estava espremido entre dois formatos que já faziam o trabalho dele. Com o significado em português para desambiguar, o contexto em inglês virava enfeite e o formato colapsava em recall com uma frase decorativa na frente. Sem o português, a pergunta ficava vaga e a situação precisava crescer, aumentando o atrito de leitura no celular. Não existia ponto confortável entre os dois extremos.

**Solução**

Confirmado que não faz falta, o código sai.

**Como**

Remoção depois de confirmar que a cobertura de vocabulário não piorou. O valor do enum fica, porque existe dado antigo apontando para ele, e saem o bloco de exemplos, o trecho de geração, a formatação determinística do fechamento e a entrada em `EVAL_TIP_ALTERNATIVE_FORMATS`.

**Objeção**

Limpeza, não feature. Só vale a pena junto de outra mexida na mesma área, nunca como tarefa própria.

A ideia de substituto (dar o termo em inglês e pedir uma frase usando ele numa situação dada) foi coberta pelos formatos de produção entregues em 09/dez (recall, transcrição de imagem e de áudio). Se voltar à mesa, que nasça junto do item 8 e já no modelo de módulo isolado.