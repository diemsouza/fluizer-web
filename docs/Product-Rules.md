# Fluizer - Product Rules

> Regras de comportamento do produto e decisões de negócio.
> Sem código, sem referência de implementação. Para entender o que o sistema faz e por quê.

**Sobre a natureza deste documento:** este arquivo registra regras de negócio, não copy nem código. Qualquer texto de mensagem, nome de comando ou trecho ilustrativo aqui presente é exemplo de como a regra se manifesta hoje, não especificação a ser mantida palavra por palavra. Copy muda com frequência conforme o produto evolui, regra de negócio muda raramente e com decisão deliberada. Quando um exemplo for crítico o suficiente para não poder variar sem quebrar a regra, isso é sinalizado explicitamente como exceção dentro da seção correspondente.

---

## 1. Activity

Um ciclo de prática vinculado a um material ou conteúdo específico. Começa quando o usuário sobe novo material ou conclui o fluxo de nova atividade, termina por substituição. Não tem duração fixa.

Uma activity pode nascer de duas origens: material enviado pelo usuário (upload) ou conteúdo gerado a partir do fluxo de nova atividade (Seção 15). As regras de estado e transição desta seção valem igualmente para as duas origens.

**Engajamento** é definido por ao menos 1 resposta a uma pergunta de prática. Comandos não contam.

### Estados

| Status | Quando ocorre |
| ------ | ------------- |
| `active` | Atividade ativa, prática em andamento |
| `archived` | Substituído por nova atividade com ao menos 1 resposta |
| `cancelled` | Substituído por nova atividade sem nenhuma resposta |

Cada mudança de status é registrada com a data em que ocorreu, permitindo saber precisamente há quanto tempo uma activity está em determinado status, sem depender de qualquer campo técnico genérico de atualização, que pode mudar por motivos não relacionados ao status (ex: uma edição pontual de título não deve ser confundida com uma transição de status).

Activity nunca encerra por inatividade. Só muda de status por ação do usuário, envio de novo material, ou conclusão do fluxo de nova atividade. O lembrete diário e o reengajamento (Seção 12) cuidam de trazer o usuário de volta enquanto a activity permanece `active`.

### Recebimento de material

Material entra só pela modal de nova atividade (Seção 15, "Material"). O usuário escolhe até 3 arquivos (imagem, PDF, TXT ou MD) e o nível. Cada arquivo é lido e validado na própria modal assim que é adicionado. Ao continuar, os arquivos formam um único material, a modal fecha e o processamento segue no chat, sem janela de espera. Fechar a modal antes de continuar não cria nada e não deixa rastro no chat.

### Transições ao subir novo material ou concluir o fluxo de nova atividade

- Atividade anterior teve resposta: vai para `archived`, novo ciclo começa como `active`
- Atividade anterior não teve resposta: vai para `cancelled`, novo ciclo começa como `active`

Completar todas as perguntas não altera o status. A activity permanece `active` indefinidamente até o usuário enviar outro material ou concluir o fluxo de nova atividade.

### Resumo ao trocar de atividade

Quando o usuário sobe um novo material ou conclui o fluxo de nova atividade, é criada uma nova atividade e, se a anterior teve ao menos 1 resposta, o sistema gera e envia um resumo do ciclo anterior antes da primeira pergunta do novo. O resumo é gerado uma única vez por activity, se já foi gerado, não gera novamente.

**Formato do resumo:**

```
📊 Resumo da atividade: *{título}*

Em {duração}, você respondeu {respondidas} de {total} perguntas, {%}% de acerto entre as respondidas ({certas}, {parciais} e {erradas}), sendo {n} delas revisadas mais de uma vez antes de fixar. Ficaram {n} perguntas sem resposta.

{linha de leitura} {dica} Score: {score}
```

Certas, parciais e erradas aparecem com singular/plural certos; parciais e erradas só quando houver.

**Linha de leitura**, determinística, sem IA, tom seco:

- Menos de 5 respondidas: "Ainda no início dessa atividade." + "Não deu tempo de fixar esse conteúdo antes da troca de atividade."
- 100% de acerto: "Todas as respostas saíram certas." + "Você fixou a maior parte desse conteúdo antes de trocar de atividade."
- 80 a 99% de acerto: "Poucas respostas saíram erradas." + mesma dica do 100%.
- 50 a 79% de acerto: "Resultado dividido entre certo e errado." + "Parte relevante desse conteúdo ficou sem fixar antes da troca."
- Abaixo de 50%: "A maioria das respostas ainda saiu errada." + "A maior parte desse conteúdo ficou sem fixar antes da troca."

Sem emoji na linha de leitura (o 📊 fica só no cabeçalho). Sem elogio. Leitura de resultado.

**Camada de imagem (pentágono de desempenho):** junto do texto do resumo vai uma imagem, um gráfico de radar de 5 eixos gerado por template (sem IA, sem custo de LLM por envio). Os eixos são os componentes que alimentam o cálculo de score (Seção 6.3), não o score em si; o score entra só como número na legenda. Eixos, todos normalizados 0 a 1 contra um teto natural:

| Eixo | Fração | Teto |
| --- | --- | --- |
| Respondidas | respondidas / total do pool | `questionLimit` da atividade |
| Acerto | acertos / respondidas | 100% das respondidas |
| Revisadas | revisadas / respondidas | 100% das respondidas |
| Escuta | áudios reproduzidos / áudios enviados | áudios enviados no ciclo |
| Consistência | dias ativos / dias do período | dias do período (piso 1) |

Na Consistência, dia é o de calendário no fuso do usuário, como nos limites diários (Seção 8.2), e o período conta o primeiro e o último dia. Praticar às 20h e às 22h do mesmo dia é 1 dia de 1.

O gráfico compara a atividade encerrada (linha cheia) com a atividade arquivada imediatamente anterior (linha tracejada), quando ela existir. Se a atividade encerrada é a primeira arquivada do usuário, o gráfico renderiza só a camada dela, com legenda única.

O score da atividade (média das notas das perguntas, escala 0 a 10, Seção 6.3) aparece também no texto do resumo, como número solto, não só na legenda da imagem, então some quando a imagem não é gerada.

Regras de dado insuficiente (imagem suprimida, resumo vai só como texto):
- Menos de 5 respostas na atividade encerrada (mesmo corte da linha de leitura acima): pouco dado, o gráfico não tem valor de leitura.
- Nenhum áudio enviado no ciclo (rollout de áudio parcial, Seção 6.1): a métrica de escuta não existe para esse usuário.

A geração da imagem nunca atrasa nem bloqueia o texto: qualquer falha degrada para texto puro (mesmo princípio do áudio de feedback, Seção 6.1).

### Visibilidade ao usuário

O comando `atividade` exibe apenas activities `active` e `archived`. Os demais status são histórico interno.

---

## 2. Perguntas

Geradas na criação da atividade (upload ou fluxo de nova atividade), uma por item de vocabulário extraído do material.

### Estados de uma pergunta

| Status | Significado |
| ------ | ----------- |
| sem status | Gerada, nunca enviada |
| pendente | Enviada, aguardando resposta |
| `right` | Respondida corretamente |
| `partial` | Resposta parcialmente correta |
| `wrong` | Respondida errado |

### Ordem de envio, primeira rodada

O sistema prioriza nessa ordem:

1. Perguntas elegíveis para revisão pelo SM-2 (ver Seção 7)
2. Perguntas ainda não enviadas
3. Perguntas erradas ou parciais
4. Qualquer pergunta por ordem de atualização

Pergunta nova sai sempre do próximo item da lista (Seção 3) que ainda não virou pergunta na atividade, na ordem da lista, um item por pergunta. A atividade tem no máximo uma pergunta por item, até 25: com menos de 25 itens, a rodada tem menos perguntas, e nenhum item se repete dentro dela.

Quando todas as perguntas forem respondidas ao menos uma vez, o sistema avisa e passa para revisão contínua.

### Ordem de envio, revisão contínua

1. Perguntas elegíveis pelo SM-2
2. Erradas e parciais primeiro, depois certas

Sem critério de encerramento, loop infinito natural. Para os marcos de progresso, a primeira passada por cada item dentro da revisão conta como a segunda rodada (ver "Marcos de progresso").

### Conclusão da primeira rodada

Sai no mesmo turno do feedback da última pergunta da rodada, depois da dica e dos avisos, sem esperar o Continuar. O Continuar seguinte já abre a revisão. Se o usuário avaliar negativamente essa última pergunta depois do fechamento, o consolidado e o resumo da atividade são refeitos sem essa tentativa; a mensagem já enviada não muda, porque a nota não depende da avaliação.

Mensagem enviada ao usuário:

> 📊 Você concluiu as {N} perguntas dessa atividade, {X}% de acerto. {leitura} Score: {score}
>
> Continue praticando no seu ritmo.

Com score abaixo da aprovação (`ACTIVITY_ELIGIBLE_SCORE`), a última linha ganha uma frase curta e discreta: "Revisar em outro dia sobe o score, e responder por áudio também ajuda." Motivo: acerto por texto numa passada vale no máximo 6 (Seção 6.3), então acerto alto com score baixo parece erro sem essa explicação.

**Camada de imagem (gauge de score):** junto do texto vai uma imagem, um mostrador circular (anel que fecha conforme a nota, sem ponteiro) com o score da atividade nesse momento (escala 0 a 10, Seção 6.3, só o número, sem percentual, para não competir com o percentual de acerto do texto) e uma marca no anel na nota de aprovação (`ACTIVITY_ELIGIBLE_SCORE`). Sem comparação: a revisão contínua não tem marco de encerramento, só a primeira rodada tem esse ponto. Gerado por template, sem IA.

O score aparece também no texto do resumo, como número solto, não só dentro da imagem. A imagem é suprimida (resumo vai só como texto) quando o pool da atividade tem menos de 5 perguntas geradas: pouco dado, o gauge não tem valor de leitura. Falha na geração também degrada para texto puro, nunca atrasa nem bloqueia o texto.

### Marcos de progresso

O usuário responde ao longo de vários dias sem noção de quanto falta, e a volta dos mesmos termos depois da primeira rodada parece erro em vez de método. Três avisos fixos, sem IA, marcam o percurso. A atividade tem duas rodadas sobre o mesmo conjunto de itens: a primeira rodada e a revisão (a primeira passada por cada item depois que a primeira rodada fecha). O total de cada rodada é o tamanho do pool, conhecido na criação da atividade.

- **Metade da primeira rodada:** "Metade do caminho. Você respondeu {x} de {total}, nessa primeira rodada." Com imagem.
- **Fim da primeira rodada:** "🔁 Primeira rodada fechada. Agora os mesmos termos voltam em outros formatos, porque reconhecer é fácil, mas usar é o que fixa." Sem imagem, logo depois do resumo da conclusão da primeira rodada.
- **Metade da revisão:** "Reta final. Você já revisou {x} de {total}, falta pouco para completar." Com imagem.
- **Contador só de ocorrência base:** na primeira rodada conta a primeira resposta de cada item; na revisão, a primeira resposta de cada item depois do fechamento da primeira rodada. Repetição espaçada (SM-2) e reenvio depois de erro ou parcial não entram na conta: são o mesmo item voltando, e contar cada volta faria o número andar sem o usuário avançar no conjunto.
- **Metade** é o primeiro inteiro igual ou acima de total / 2 (13 de 25). O aviso sai na resposta que leva o contador exatamente a esse número.
- **Mínimo:** os dois avisos de metade só aparecem quando a rodada tem mais de 10 itens (`PROGRESS_HALF_MIN_TOTAL`). Numa lista curta a metade chega logo e o aviso não informa nada. O aviso de fim da primeira rodada aparece sempre.
- **Uma vez por atividade:** cada aviso dispara uma vez. Reabrir o chat não repete. Se uma lista ganha termos e a primeira rodada reabre e fecha de novo, o aviso de fim não volta.
- **Entrega:** sai na mesma leva do feedback da resposta que cruzou o marco, sem parar o fluxo nem pedir clique: depois do bloco completo de feedback (avaliação, áudio de feedback, dica, "Revisão em dia") e antes da próxima mensagem da sequência. O aviso de fim acompanha o resumo da conclusão, que sai no Continuar ou junto do feedback quando o limite diário encerra a sessão (Seção 8.2).
- **Consolidado na metade:** depois do aviso de metade, nas duas rodadas, a nota é recalculada e gravada e o consolidado da atividade (a evidência de acertos, erros e dúvidas) é gravado em segundo plano, sem IA. Serve para a atividade abandonada no meio também deixar evidência. Falha aqui não aparece para o usuário nem trava a prática.
- **Parcial:** o consolidado gravado antes de a primeira rodada fechar sai marcado como parcial, com o número de perguntas respondidas válidas que cobre, para não pesar igual a um completo. Vale também para a atividade arquivada antes desse fechamento. Na metade da revisão ele é atualizado e continua completo.
- **Resposta válida:** todo corte de quantidade ligado ao consolidado conta pergunta respondida válida, nunca pergunta entregue nem tentativa: o mínimo para gravar na metade (`MIN_VALID_QUESTIONS_FOR_MILESTONE`) e o piso para oferecer o caminho guiado (`MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`). Válida é a resposta dada, descontadas pergunta com enunciado que não leva ao termo, imagem que não corresponde, dislike por problema na pergunta (muito fácil e muito difícil não descontam) e acerto por alternativa. A pergunta conta uma vez, com pelo menos uma tentativa válida: repetir não soma.
- **Dúvida no consolidado:** toda dúvida entra. Sai marcada, com os motivos, quando qualquer tentativa da pergunta teve defeito (enunciado que não leva ao termo, imagem que não corresponde, dislike por problema na pergunta), porque o defeito é da pergunta. Acerto por alternativa é resultado de uma tentativa e sozinho não marca.
- **A validade só é conhecida depois da resposta:** o dislike chega depois dela e pode tirar da conta uma resposta que já valia. Por isso o teto da atividade segue em pergunta entregue, os avisos de metade seguem em itens respondidos, e o consolidado guarda os três números: perguntas entregues, perguntas respondidas válidas e tentativas válidas. O fechamento não exige mínimo.
- **Resumo no fechamento:** no fim da primeira rodada e no arquivamento, a IA lê o consolidado e as respostas e grava o que está ok, o que melhorar, os termos a revisar e o que a diferença entre formatos significa. É interno, o usuário não vê nem espera por ele. A confiança é baixa abaixo do piso do caminho guiado (`MIN_VALID_QUESTIONS_FOR_GUIDED_PATH`). Nunca roda agendado na metade nem sem pergunta respondida válida.
- **Consolidado parcial como base da recomendação:** o consolidado gravado na metade da primeira rodada já serve de base para a próxima atividade recomendada (Seção 15, "Recomendado"). Quando a modal de nova atividade abre e a atividade mais recente tem consolidado sem resumo, o resumo roda ali, sob demanda, e depois a sugestão, em segundo plano. Assim existe recomendação desde o meio da primeira rodada, onde está o abandono, sem nenhuma chamada agendada nova.
- **Nada no feedback antes da segunda rodada completa:** com score baixo ou alto, a primeira rodada e o meio da revisão não oferecem atividade nova no feedback. Ali a resposta certa é entrar na revisão, que é o que fixa, e o aviso de fim da primeira rodada já diz isso. O card de sugestão (Seção 6.3) só sai com a segunda rodada completa.
- **Imagem:** ilustração fixa, mesmo personagem nas duas, sem texto dentro (o número fica na mensagem). Só na web; no WhatsApp vai só o texto.

### Revisão em dia

Sinal de que a fila de revisão foi zerada numa sessão. A conclusão da primeira rodada é outro evento e não cobre isso.

- Depois de avaliar uma resposta (certa, errada ou parcial), se a contagem de perguntas elegíveis por SM-2 do usuário (mesma contagem do lembrete diário, `countSm2EligibleQuestionsByUser`) passou de maior que 0 para 0 nessa avaliação, o sistema envia uma mensagem extra.
- Dispara com qualquer quantidade de elegíveis no início, sem piso mínimo. Não depende de a primeira rodada estar completa nem de sobrar pergunta nova no pool.
- Texto fixo, sem IA: `✅ Revisão em dia. Continue praticando.`
- Entra na sequência normal: depois do bloco completo de feedback da resposta que zerou a fila (avaliação, áudio de feedback se houver, dica de erro se houver) e antes da próxima pergunta. Mesma pausa com indicador de digitando entre mensagens da sequência (Seção 19).
- Vale para a cadência e para a sessão intensiva, igualmente.
- Quem começa a sessão com zero elegível não recebe a mensagem (sem dívida de revisão).

### Reexibição de pergunta pendente

Quando o usuário retoma uma atividade, inicia sessão intensiva, ou cai em qualquer fallback estando com uma pergunta já pendente, o sistema reexibe a própria pergunta, não um aviso genérico de que há pergunta pendente. Reaproveita o mesmo mecanismo de envio já usado pela cadência e pela sessão intensiva, então o formato exibido é idêntico ao do primeiro envio.

Antes de reexibir, o estado da atividade é realinhado (pergunta pendente corrente, marcação de aguardando resposta, agendamento da próxima), para que a resposta seguinte seja avaliada como resposta àquela pergunta e não recaia em fallback.

Vale para qualquer canal, não só WhatsApp. A avaliação da resposta dispara sempre que existe pergunta pendente de fato, mesmo que a marcação interna de aguardando resposta tenha ficado dessincronizada do status da pergunta (straggler de conclusão de rodada, duas perguntas pendentes).

### Pergunta nova na revisão

O dislike por um motivo do grupo Problema na pergunta (Seção 8.6) marca a pergunta para voltar nova. Na próxima vez que ela for enviada, em vez de voltar igual, sai uma pergunta nova sobre o mesmo termo, em formato diferente do anterior.

- O enunciado, as respostas esperadas, as opções, o formato e as mídias são trocados. A resposta, o feedback, a dica e a avaliação da tentativa anterior saem da pergunta e ficam só no histórico da tentativa.
- O progresso no SM-2 e os contadores continuam, porque medem o domínio do termo, que não mudou. A nota é refeita na próxima resposta, com o ponto de escuta medido pelo áudio da pergunta nova (Seção 6.3).
- Se a geração falhar, nada é trocado e a marcação continua. O usuário recebe outra pergunta elegível ou, sem outra, a mesma pergunta como está. Não há nova tentativa em sequência: ela volta a tentar só na próxima vez que a pergunta for escolhida. O usuário nunca fica sem como seguir.

### Resposta por voz

Na web, o usuário pode responder por áudio gravado no próprio composer. Com o campo de texto vazio, o botão de enviar dá lugar ao microfone; com texto digitado, volta o enviar. Havendo texto no campo, o botão nunca grava: antes de iniciar a gravação, o valor real do campo é conferido. O botão só aparece quando o navegador grava num formato que o player do produto toca.

- **Dois modos no mesmo botão:** tocar e soltar rápido (menos de 300ms) grava no modo travado, com lixeira e enviar. Segurar 300ms ou mais grava no modo segurar: a barra mostra "Solte para enviar" no lugar da lixeira e do enviar, e soltar em qualquer lugar da tela envia. Não há gesto de cancelar no modo segurar. Enquanto o microfone ainda não foi liberado, o pedido do navegador interrompe o gesto e a gravação segue no modo travado. O gesto não rola a conversa nem abre menu ou seleção de texto.
- **Gravação:** limite de 30 segundos. Aos 20 segundos o cronômetro muda de cor e aparece o aviso "Restam apenas 10s"; aos 30 a gravação para e é enviada sozinha. Gravação com menos de 1 segundo é descartada sem mensagem. A lixeira cancela e descarta. Não há tela de pré-ouvir: enviar é parar e enviar.
- **Interrupção:** se a gravação é interrompida (aba em segundo plano, tela bloqueada, erro do gravador), o que já foi gravado é enviado quando passa de 1 segundo e descartado abaixo disso. A tela nunca fica presa no estado gravando.
- **Gravação sem áudio:** quando a gravação não gera um arquivo de áudio, nada entra no chat nem é enviado: aparece o aviso "Não foi possível gravar o áudio. Tente de novo.". "Tentar de novo" na bolha vale só para falha no envio de um áudio gravado.
- **Envio:** otimista. A bolha do usuário aparece na hora com o player, e "Enviando" fica embaixo até o arquivo ser recebido. Se falhar, a bolha fica apagada com "Não foi enviado." e "Tentar de novo", pelo mesmo mecanismo de reenvio das demais mensagens.
- **Permissão:** o primeiro pedido é sempre o do próprio navegador. A tela do produto ("Libere o microfone", com o passo a passo da plataforma) só aparece quando o acesso é negado. O passo a passo muda por plataforma: iPhone no navegador, iPhone com o app salvo na tela de início (fechar o Fluizer na troca de apps e abrir de novo), Android no navegador, Android com o app instalado (liberar o microfone do site no Chrome e reabrir), Safari no Mac e demais navegadores de computador; "Entendi" fecha e leva ao campo de texto. Sem microfone ou microfone em uso por outro app geram um aviso curto, sem tela.
- **Avaliação:** o áudio é transcrito e a transcrição segue exatamente o caminho de uma resposta digitada: mesma avaliação, mesmo feedback, mesmo SM-2 e mesma nota, com o bônus de resposta por áudio (Seção 6.3).
- **Idioma da transcrição:** a transcrição sai sempre no idioma falado, nunca traduzida, com detecção automática (sem travar em inglês, porque há formatos que esperam português). Com sotaque, a detecção pode errar e devolver a fala já traduzida; por isso, quando o idioma detectado difere do esperado pela pergunta pendente (inclusive um terceiro idioma: em fala curta o Whisper às vezes escreve "Nice to meet you" em coreano), o áudio é transcrito de novo forçando o idioma esperado. Se essa segunda versão é tão provável quanto a primeira, vale ela (o aluno falou o idioma esperado). Se é bem menos provável, a fala estava mesmo no outro idioma e entra na validação de idioma abaixo. O idioma detectado e a comparação ficam registrados junto do áudio.
- **Áudio sem fala ou transcrição inutilizável:** áudio com menos de 1 segundo nem é transcrito. Transcrição sem nenhuma letra (silêncio, ruído), com caractere de outro alfabeto (grego, cirílico, árabe, hebraico, CJK, hangul) ou com frase que o Whisper inventa em silêncio ("Legendas pela comunidade Amara.org", "Obrigado por assistir") não chega à avaliação. A mensagem fica salva com o áudio, volta "Não foi possível ouvir o áudio. Grave novamente ou responda digitando." e a pergunta continua pendente, sem gastar tentativa.
- **Transcrição de áudio:** continua exigindo resposta digitada (Seção 4); voz nela não é avaliada. Tradução de áudio e transcrição de imagem aceitam voz normalmente.
- Fora de uma pergunta pendente, a transcrição é tratada como texto digitado.
- **Voz nunca é comando:** comando exige a barra (Seção 9) e a transcrição não traz barra. Falar "ajuda" é resposta da pergunta, como digitar "ajuda" sem barra.
- **Validação de idioma:** roda junto da avaliação, depois de resolvidos os comandos (que nunca entram nela). O idioma esperado vem do formato da pergunta: português no recall invertido e na tradução de áudio, inglês nos demais; múltipla escolha e reconhecimento por imagem ficam fora. Na voz, vale o idioma confirmado pela transcrição; no texto (e na transcrição que passou), a própria avaliação informa o idioma da resposta. Se ele diverge do esperado, a avaliação é descartada: volta "Essa resposta veio em português. Responda em inglês para continuar." (ou o inverso), a pergunta continua pendente, sem SM-2, contadores ou avanço. Só bloqueia com detecção confiante: resposta curta, mista ou ambígua ("yes", "ok", número) segue para a avaliação, porque bloquear uma resposta certa é pior que deixar passar. Desconhecimento ("não sei", "esqueci", "não lembro", "sei lá", "eu não sei essa" e variantes, digitado ou falado) nunca bloqueia: o usuário talvez nem saiba dizer isso no idioma esperado, então vale como erro, com a resposta certa e sem dica. Teto de 2 bloqueios por tentativa: na terceira, avalia normalmente. Depois de avaliada, o contador zera.
- **Ver transcrição:** abaixo do áudio do usuário, no mesmo formato do "Ver tradução" (abre e fecha), mostra o texto transcrito. Só aparece quando a transcrição fica pronta, sem recarregar a página, e nunca em áudio sem fala.

---

## 3. Extração de vocabulário do material

O material enviado, qualquer que seja o formato de entrada — texto corrido, lista de palavras, lista PT/EN, lista de-para, frase solta, lista de exercícios — é normalizado numa lista única de vocabulário antes de gerar as perguntas, até um teto de aproximadamente 25 termos.

Não existe mais classificação do material em tipos de seção com regras próprias para cada um. Essa era uma fonte real de complexidade: cada tipo tinha sua própria segmentação, mínimo de itens e cálculo de tamanho de pool. Hoje há um único formato de conteúdo canônico, e o restante do pipeline (formatos de pergunta, geração, avaliação) opera sobre ele sem ramificação por tipo.

**Formato canônico: lista estruturada de itens lexicais** (`Doc.contentData`), nunca texto por linha. O item é palavra, expressão, phrasal verb, colocação ou recorte de estrutura, nunca frase de exemplo nem oração com complemento estendido (no máximo cerca de 5 palavras). A frase de uso é montada por cada formato de pergunta, na hora, com a restrição dele. Com foco gramatical:
- foco estrutural (comparativo, superlativo, artigo, possessivo, quantificador, preposição): o item é o recorte da estrutura, sem sujeito ("harder than", "the fastest"), não a frase que a ilustra ("This boss is harder than the others");
- foco verbal (tempo, negação, modal): sujeito e verbo com no máximo um complemento curto ("I am tired", "you should try it");
- nos dois, nunca o marcador isolado ("am", "should", "a").

Cada item tem:
- `id` estável (a pergunta guarda esse id em `Question.contentItemId`) e `order`;
- `term`: sempre o inglês, mesmo quando o material veio em português ou como lista invertida;
- `meaning`: sempre o português, só a tradução. Complemento no fim, entre parênteses ou colchetes ("se (entre duas opções)"), sai do `meaning` e vira `hint` quando o item ainda não tem um, venha do usuário ou da IA. Pergunta com parêntese dentro de parêntese é recusada e gerada de novo;
- `termVariants`: outras formas em inglês que valem como a mesma resposta em qualquer frase. No conteúdo gerado: hífen ou separado, contração, artigo opcional, grafia americana e britânica e sinônimo natural. No material enviado: só grafia, flexão, artigo e contração do próprio termo, sem sinônimo (Seção 6). Nunca outro sentido e nunca o "to" do infinitivo;
- `meaningVariants`: outras traduções em português do **mesmo sentido** do item, correntes naquele contexto, nunca o verbete inteiro (get ready: se preparar, se arrumar). No material enviado, só as traduções que o material sustenta e as variações de flexão, artigo e contração delas. Outros sentidos do termo não entram, porque o item ensina um sentido só e a distinção existe justamente para separar os outros;
- `hint`: em item lexical, a distinção de sentido, só quando o item é ambíguo sozinho (change, troco: "dinheiro que sobrou de um pagamento"); em item de foco gramatical, a função (harder than: "comparativo de superioridade, compara dois elementos"). Vazio quando não há o que distinguir nem explicar;
- `raw`: o trecho de origem real, para auditoria. Existe só no material enviado (o trecho do material de onde o item saiu; item inferido fica sem) e nos itens convertidos do formato antigo. Conteúdo gerado não tem `raw`, porque não existe original.

As variantes são geradas uma vez, junto com o conteúdo, e não mudam entre rodadas (ver Seção 6).

Conteúdo gerado pelo fluxo de nova atividade (Seção 15) segue o mesmo formato de lista de vocabulário.

---

## 4. Formatos de pergunta

Oito formatos em uso ativo, todos de vocabulário: hoje todo material vira uma lista de vocabulário (Seção 3), então são os únicos que entram em jogo. O sorteio de formato acontece antes de gerar, o modelo executa, não decide. A única decisão que cabe ao modelo é se o item pode virar imagem nos dois formatos de imagem (ver abaixo); nos formatos de escuta, o modelo escreve a frase do áudio.

**Cenário desativado.** Desde 03/12/2026 o cenário está fora do sorteio e não saem perguntas novas nesse formato. As já geradas continuam funcionando em reexibição e revisão, com as regras desta seção; só a que for gerada de novo após avaliação do usuário volta em outro formato. A remoção definitiva está no item 11 do Product-Backlog.md.

**Formatos por nível.** O nível (Seção 5) só tira formatos do sorteio: o básico fica sem transcrição e tradução de áudio, porque ouvir uma frase para escrever ou traduzir ainda não cabe nele; intermediário e avançado usam todos. A dificuldade de cada formato vem do nível no prompt (idioma do enunciado, tamanho e vocabulário da frase), não da escolha do formato.

**Troca de formato no acerto.** Quando o usuário acerta, inclusive acerto aceito por equivalência (Seção 6), a pergunta é gerada de novo no próximo envio, para o mesmo item, num formato que o termo ainda não teve, e substitui a anterior, como na avaliação negativa (Seção 2). Se o termo já passou por todos os formatos do nível, qualquer um serve. Erro e parcial reenviam a mesma pergunta, sem nova geração: tentar de novo não custa geração. A troca no acerto é parte normal do ciclo e não marca a pergunta como problemática: essa marca é só para problema real (imagem ou enunciado que não leva ao termo, ou voto com motivo do grupo Problema na pergunta). A revisão espaçada (Seção 7) decide quando o termo volta; a troca decide como.

**Sorteio de formato.** O sorteio parte dos formatos do nível. Depois tira os que o termo já teve e a família do formato anterior (escolha: múltipla escolha e reconhecimento por imagem; áudio: todos os de escuta), cada restrição cedendo se não sobrar nenhum formato. Do que sobra, vale a rotação balanceada: o formato sai só entre os que menos apareceram na atividade, todos com o mesmo peso. Uma tentativa de formato com mídia (imagem ou áudio) que não conseguiu gerar a pergunta conta como aparição, para o formato não ser tentado de novo logo em seguida só por estar atrasado. A pergunta seguinte nunca tem o mesmo formato da anterior, inclusive quando a anterior foi uma revisão, salvo quando não sobra outro. Se o formato sorteado não servir para o item (item que não vira imagem, frase que não dá para montar), sai outro formato sem mídia nem montar a frase, sem aviso ao usuário.

| Formato | O que faz |
| ------- | --------- |
| gap fill | Frase com lacuna cobrindo o termo. Sempre em inglês, significado em PT entre parênteses |
| recall | Dado o significado, trazer o termo |
| recall invertido | Dado o termo, trazer o significado ou uso |
| cenário (desativado no sorteio desde 03/12/2026) | Situação realista que leva ao uso do termo |
| múltipla escolha | 2 a 5 opções, embaralhadas antes de salvar |
| reconhecimento por imagem | Uma imagem ilustra o termo e o usuário escolhe, entre 4 opções embaralhadas antes de salvar, qual termo ela representa |
| transcrição de áudio | O usuário ouve uma frase em inglês com o termo e escreve exatamente o que ouviu, em inglês |
| tradução de áudio | O usuário ouve uma frase em inglês com o termo e escreve em português o que ela quer dizer |
| transcrição de imagem | Uma cena mostra o termo como elemento central e o usuário responde em inglês o que vê, guiado por uma pergunta |

O prefixo "Complete:" do gap fill e a pergunta de fechamento do cenário não vêm mais do modelo — são aplicados depois, de forma determinística. Isso elimina falha de formatação (prefixo esquecido, fechamento reformulado ou fora do padrão). O fechamento do cenário hoje sorteia entre 4 variações em português e 4 em inglês, em vez de repetir sempre a mesma frase.

**Enunciado determinístico na web.** Os trechos aplicados em código (prefixo "Complete:" do gap fill, instrução da transcrição de imagem e instrução dos dois formatos de escuta) continuam sendo aplicados e salvos no texto da mensagem, que é o que o WhatsApp e o histórico usam. Na web, quem mostra essa instrução é o cabeçalho de formato (Seção 19), e o card desenha só a pergunta. Na múltipla escolha, no reconhecimento por imagem e no cenário o enunciado é a própria pergunta e aparece inteiro.

**Cenário: parêntese no fim.** No cenário, o parêntese é o último elemento do texto, sem nada depois dele além de pontuação. Com texto depois do parêntese, o fechamento ("como você diria essa parte") fica ambíguo: só o parêntese ou o parêntese mais o resto. A regra é validada na geração, e a pergunta que a quebra é gerada de novo. O termo pode ficar no meio do parêntese, que pode trazer a fala inteira, o que permite termos que pedem complemento (ex: "Você explica por que não vai à festa: (não vou, a menos que você vá comigo)").

**Cenário: situação sem ordem de fala.** O cenário descreve uma situação e termina na fala, nunca dá uma ordem de fala ao usuário. O fechamento já é uma instrução, e o cenário não pode empilhar outra.
- Bom: "O sistema bloqueou você e você fala com o suporte: (eu preciso de acesso)"
- Bom: "Você está preso no trânsito e avisa seu chefe: (estou atrasado)"
- Ruim: "Diga (eu preciso de acesso) ao suporte"

### Reconhecimento por imagem

Existe para quebrar o ritmo textual de pergunta, resposta e feedback. A mecânica é de escolha, como a múltipla escolha, mas é um formato próprio.

- **Sorteio:** entra no sorteio com o mesmo peso dos demais, sem prioridade própria, mas nunca sai imediatamente antes nem imediatamente depois da múltipla escolha, porque os dois são de escolha e não devem sair em sequência. Tentativa que não gerou imagem conta como aparição (ver "Sorteio de formato" acima). Fica atrás de uma fração configurável de rollout, no mesmo princípio do áudio de feedback (Seção 6.1), compartilhada com a transcrição de imagem: fora da fração, os dois formatos de imagem simplesmente não entram no sorteio daquela geração.
- **Critério de imagem (`imageable`):** decidido na própria geração da pergunta, sobre o núcleo visual do item (mesma regra da transcrição de imagem, abaixo), com motivo registrado. Vale para termos que uma cena sem texto mostra de forma que o sentido literal da imagem é o sentido real do termo: objeto, ação, estado, sentimento ou lugar. Expressões idiomáticas, phrasal verbs e termos abstratos ou gramaticais ficam de fora, porque a imagem literal de uma expressão reforça o erro de interpretar ao pé da letra (ex: "break the ice" mostraria gelo quebrando).
- **Imagem:** gerada no momento em que a pergunta é gerada, a partir de uma descrição da cena em inglês produzida na mesma chamada, depois das opções: um sujeito em destaque, sem texto dentro da imagem e sem nada que represente os distratores, para servir a uma única opção. Quando o termo depende de lugar ou situação, a cena mostra o que o torna evidente ("waiting" vira uma pessoa no ponto de ônibus olhando o relógio, com o ônibus chegando); quando ele se mostra sozinho, o ambiente é simples. O lugar é escolhido para que seus objetos típicos, que o gerador de imagem acrescenta por conta própria, não sirvam a nenhuma opção. Cada distrator vem de uma situação distante da do termo, não só de um termo diferente.
- **Fallback:** se o item não pode virar imagem, ou qualquer etapa falha (geração da pergunta, da imagem ou armazenamento), a pergunta é gerada em outro formato elegível para o mesmo item, sem nenhuma indicação ao usuário. O motivo fica registrado em log.
- **Enunciado:** não vem do modelo. É sorteado na geração da pergunta entre 4 variações em português no nível básico e 4 em inglês nos níveis intermediário e avançado, e fica salvo na pergunta, então reexibição e revisão mostram o mesmo texto. Opções numeradas.
- **Avaliação:** igual à múltipla escolha, binária, aceitando o toque no botão, o número ou o texto da opção. Áudio de feedback, dica de erro, SM-2 e nota seguem as regras atuais.
- **Feedback:** a frase em inglês descreve o que aparece na imagem usando o termo, com sujeito neutro. A avaliação recebe a descrição da cena e o item de origem; o resto do item entra na frase só quando couber na cena, e a cena prevalece (na cena do ônibus, "I am waiting for an answer" vira "The person is waiting for the bus at the stop.").

### Transcrição de imagem

O usuário vê uma cena (pessoas, objetos, cenário, ação, sem diálogo) e responde em inglês o que vê, guiado por uma pergunta. Diferente do reconhecimento por imagem, o termo não precisa ser a imagem inteira: basta ser o elemento central da cena (ex: "horror movie" vira pessoas num cinema se assustando com a tela, com a pergunta "O que essas pessoas estão assistindo?").

- **Alvo:** o núcleo visual do item, a menor parte dele que uma cena mostra mantendo o sentido ("I am tired" vira "tired", "she's sharing a post" vira "sharing a post", "quiet morning" fica inteiro). O item original continua registrado na pergunta.
- **Critério de imagem:** decidido na própria geração da pergunta. Olhando a cena com a pergunta guia, a pessoa responde o núcleo ou um equivalente aceito, e não um termo de sentido diferente? Ter mais de uma forma de dizer a mesma coisa não reprova, porque os equivalentes entram nas respostas válidas; só reprova quando a cena leva a outro sentido ou quando o termo não aparece em destaque na imagem e só é deduzido dela (a cena mostra a TV, o fone ou o lugar, mas não o filme, a música ou o programa). O aparelho nunca entra como resposta válida no lugar do termo. A pergunta guia também precisa pedir o termo inteiro: se ela aceita parte dele como resposta completa ("O que essa pessoa está fazendo?" para "playing with toys" aceita "playing"), aponta também para a parte que falta, sem dizê-la. Como orientação, costumam servir objeto, lugar, sentimento e estado visíveis, característica, momento do dia ou clima, preposição de lugar e ação em andamento; costumam não servir negação, passado, futuro, preposição de tempo, expressão idiomática, conector e palavra abstrata. Se não passa, a pergunta sai em outro formato, sem nova tentativa. A decisão vem sempre com um motivo curto, registrado para acompanhamento.
- **Pergunta:** só aponta para onde olhar, nunca entrega conteúdo: sem o termo, sem frase em português para traduzir, sem o verbo ou o tempo verbal da resposta. Sujeito neutro ("a pessoa", nunca "o homem"). Vem depois de uma instrução sorteada entre variantes, como no reconhecimento por imagem: no básico, em português pedindo resposta em inglês ("Veja a imagem e responda em inglês: como essa pessoa está se sentindo?"), aceitando palavra ou expressão; do intermediário para cima, em inglês pedindo frase completa ("Look at the picture and answer with a full sentence: how is this person feeling?").
- **Imagem:** gerada junto com a pergunta, a partir de uma descrição da cena: um sujeito principal, uma ação, poucos elementos, fundo limpo, sem nenhum texto, letra, placa, legenda ou número. Quando o termo depende de lugar ou situação, a cena mostra o que o torna evidente. Guardada como a do reconhecimento por imagem e reaproveitada em toda reexibição e revisão.
- **Respostas válidas:** a geração devolve o termo e os equivalentes aceitos (ex: horror movie, scary movie, horror film).
- **Sorteio e fallback:** mesmo peso dos demais, mesma fração de rollout do reconhecimento por imagem, sem restrição de vizinhança além da regra geral. Qualquer falha (item que não vira imagem, geração, imagem ou armazenamento) gera a pergunta em outro formato para o mesmo item, sem indicação ao usuário, e conta como aparição.
- **Avaliação:** pelo mesmo fluxo e modelo dos demais formatos, com o avaliador vendo a imagem. Certo ou errado depende do termo ou de um equivalente válido e do resto da frase, e é isso que vai para o SM-2 e a nota. Com o termo certo, qualquer erro no resto da frase (palavra trocada, artigo, preposição, verbo, tempo, ordem) deixa a resposta parcial, em qualquer nível: acerto com erro na frase não é acerto para o usuário. No básico, o termo solto basta; do intermediário para cima, quando a frase completa foi pedida, termo solto também deixa a resposta parcial. No parcial por erro na frase, o feedback traz a frase do usuário corrigida e a dica explica o erro (erro de digitação segue sem dica). No parcial por termo solto, o feedback não repete o termo depois da abertura (o usuário já o escreveu): mostra só a frase modelo, e a dica explica que era para responder com frase completa, com outra frase de exemplo, diferente da do feedback. Exceção: quando o avaliador julga que a imagem ou a pergunta não leva ao termo (ver "Imagem que não leva ao termo", abaixo) e a resposta nomeia corretamente o que a imagem mostra, a resposta conta como acerto, porque o erro é da imagem, e a dica apresenta o termo esperado.
- **Feedback:** abertura de sempre e uma frase em inglês descrevendo a cena com o termo, com a descrição da cena e o item de origem como apoio do avaliador (em acerto ou parcial por erro na frase, a frase do usuário corrigida; nos demais erros, uma frase modelo; quando a resposta é só a palavra ou só sujeito e verbo, a frase ganha um detalhe real da cena, para frase e áudio serem úteis), sem nenhuma linha de correção ou explicação: explicar é papel da dica. Tradução, áudio de feedback e dica de erro seguem as regras atuais; a dica em acerto só vale no acerto por imagem ou pergunta ambígua (Seção 6.2).
- **Resposta:** digitada ou por voz (Seção 2, Resposta por voz), pelo mesmo caminho.
- **Imagem que não leva ao termo:** quando o avaliador julga que a imagem, junto com a pergunta guia, não leva ao termo inteiro (mostra outra coisa, aceita outra resposta igualmente plausível ou aceita só parte do termo), a pergunta fica marcada com o motivo e é descartada: no próximo envio sai uma pergunta nova para o mesmo item, em outro formato, como na avaliação negativa (Seção 2). A marca nunca é desfeita por uma avaliação posterior da mesma imagem.

### Escuta: transcrição e tradução de áudio

Prática de escuta ativa, para tirar a prática do ritmo só de leitura e escrita. São dois formatos próprios, não um formato com duas saídas: na transcrição o usuário escreve em inglês exatamente o que ouviu; na tradução, escreve em português o que a frase quer dizer. As regras abaixo valem para os dois, salvo indicação.

- **Frase:** uma frase natural em inglês que usa o termo do item, no estilo da frase de demonstração do feedback, nunca uma situação de cenário. No básico, curta (5 a 8 palavras), presente simples, vocabulário elementar, com o termo como única palavra possivelmente difícil. Intermediário e avançado podem ser mais longos e naturais, com contrações e formas fracas da fala. Na transcrição, a resposta esperada é a própria frase. Na tradução, a geração devolve também de 1 a 3 traduções de referência em português da frase inteira, a mais natural primeiro.
- **Áudio:** gerado no momento em que a pergunta é gerada, uma única vez por pergunta, reaproveitado em toda reexibição e revisão (como a imagem). A frase nunca aparece no texto da mensagem; fica guardada junto do áudio como auditoria (Seção 17).
- **Sorteio:** entra na rotação balanceada com os demais, atrás de uma fração configurável de rollout própria, separada da fração do áudio de feedback. Os dois formatos de áudio dividem essa fração e nunca saem em sequência, nem um seguido do outro.
- **Fallback:** qualquer falha (geração da frase, voz, armazenamento) gera a pergunta em outro formato sem mídia para o mesmo item, sem indicação ao usuário. O motivo fica em log.
- **Enunciado:** aplicado depois, de forma determinística, com 3 variações em português no básico e 3 em inglês nos demais níveis. Na web, a instrução e o player ficam num card só, instrução em cima, sem texto abaixo do player e nunca com "Ver tradução".
- **Resposta:** na transcrição, sempre digitada, porque falar seria só repetir o áudio. Nota de voz numa pergunta de transcrição não é avaliada: volta um aviso curto pedindo a resposta digitada e a pergunta continua pendente. Na tradução vale responder por voz, em português, pelo mesmo caminho da resposta digitada (Seção 2, Resposta por voz).
- **Avaliação da transcrição:** pelo mesmo fluxo de avaliação dos demais formatos, com regra estrita definida no bloco de exemplos do formato. A comparação ignora só maiúsculas, pontuação, espaços, apóstrofo, contração contra forma expandida (I'm = I am) e número por extenso contra dígito. Qualquer palavra diferente, faltando ou sobrando conta como erro, inclusive erro de digitação e palavra de mesmo som. Certo: nenhuma diferença. Parcial: 1 palavra errada numa frase de 6 ou mais palavras. Errado: o resto. Nota, SM-2 e score seguem as regras atuais.
- **Avaliação da tradução:** semântica, pelo mesmo fluxo. Vale qualquer tradução em português que dê o mesmo sentido, não literal, sem precisar bater com as traduções de referência; grafia e acentuação em português não contam. Parcial: sentido central certo, mas perdeu ou trocou uma parte relevante (quem, quando, negação, quantidade). Errado: sentido central errado, outra frase ou resposta em inglês. Nota, SM-2 e score seguem as regras atuais.
- **Feedback:** mesmo padrão nos dois, numa linha só: abertura de sempre, a resposta correta entre aspas e a outra língua em itálico entre parênteses. Na transcrição, a frase em inglês entre aspas, limpa, sem marcação do erro em nenhum status, e a tradução em português entre parênteses. O erro só aparece na dica, quando houver classe de escuta aplicável (Seção 6.2), explicado de forma pontual, nunca como a frase corrigida. Na tradução, a tradução de referência em português entre aspas (a primeira resposta esperada) e a frase em inglês entre parênteses. A montagem é feita em código, a partir da frase de demonstração e da sua tradução, sem depender da formatação do modelo.
- Nenhum dos dois gera áudio de feedback (seria a mesma frase).
- **Velocidade da voz:** no nível básico a frase é falada mais devagar que a fala natural, como quem fala com iniciante, mantendo a pronúncia de nativo; intermediário e avançado em ritmo calmo e natural de nativo, constante, sem acelerar. Mesma regra do áudio de feedback (Seção 6.1).

`pergunta aberta` e `pergunta direta` (usadas antes para material de texto corrido e de exercício, respectivamente) ficaram sem uso desde que esses tipos de conteúdo deixaram de existir (Seção 3) — formatos legados, fora do fluxo ativo hoje.

---

## 5. Nível e idioma das perguntas

O nível pode vir de duas fontes: informado pelo usuário ou detectado automaticamente no material enviado.

O nível do perfil é o declarado pelo usuário e vale para qualquer atividade futura, com prioridade sobre o nível do material. Não existe pergunta de nível no onboarding: a modal de nova atividade (Seção 15) abre com o nível do perfil, ou Básico quando ainda não há nenhum, e a escolha feita nela atualiza o perfil. Nível escrito explicitamente no texto do pedido ("nível avançado", "sou iniciante") vale só para aquela atividade, sem alterar o perfil.

O nível do perfil também é trocado na modal de nível, aberta pelo comando `nivel` (como qualquer comando, a resposta é uma mensagem de comando, Seção 19, sem balão no chat) ou direto pelo item "Nível" do menu da conta. A modal mostra as três opções já marcadas com o nível atual e avisa que a troca vale para as próximas atividades criadas; a atividade atual continua no nível dela. Salvar fecha a modal com um toast de confirmação. A modal de nível e o combo de nível da modal de nova atividade leem e gravam o mesmo valor do perfil: o que muda num lugar já aparece no outro. Fechar ou cancelar não gera mensagem.

Cada atividade guarda o nível que foi usado para gerar suas perguntas, então o histórico permanece consistente mesmo se o usuário trocar de nível depois.

**Formatos do nível.** O nível da atividade define quais formatos entram no sorteio (Seção 4): o básico fica sem transcrição e tradução de áudio; intermediário e avançado usam todos. Troca de nível depois não mexe em pergunta existente.

| Nível | Idioma da pergunta |
| ----- | ------------------- |
| Básico | Pergunta em PT, termo em EN |
| Intermediário | Misto PT/EN natural |
| Avançado | Majoritariamente em EN |

Se nenhum nível for identificado (nem do usuário, nem do material), assume básico.

---

## 6. Feedback

Avaliado contra as respostas esperadas da pergunta. Tom direto, sem rodeios.

**De onde vêm as respostas esperadas.** A resposta principal é a que a pergunta pede (o termo, ou o significado no recall invertido). As variações aceitas vêm do item do conteúdo (Seção 3), não da geração da pergunta: nos formatos em que a resposta é o termo (recall, gap fill, cenário, múltipla escolha) entram as `termVariants`; no recall invertido, as `meaningVariants`. Assim o mesmo item aceita o mesmo conjunto de respostas em toda rodada. Nos formatos de imagem e de escuta a resposta é o núcleo visual ou a frase do áudio, não o item, e as variantes do conteúdo não entram. No recall, verbo com ou sem o "to" do infinitivo é a mesma resposta.

**Aceitação por origem do conteúdo** (formatos de resposta livre):
- Atividade gerada pelo sistema a partir de um tema (Seção 15): as respostas esperadas são a preferida, não a única. Vale como certo qualquer termo que um falante nativo usaria naturalmente na frase, com o mesmo sentido pedido (ex: "get results" quando o esperado era "achieve results"). O termo precisa carregar a ideia pedida, não basta caber na frase sem erro. Motivo: o conteúdo foi escrito pela IA, o usuário não tem como saber qual dos sinônimos naturais ela escolheu, e marcar erro numa resposta correta em inglês ensina errado.
- Material enviado pelo usuário: só as respostas esperadas e suas variações de grafia, flexão, artigo e contração. Outro termo, mesmo correto em inglês, é erro. Motivo: o usuário está estudando aquele material, e o termo do material é o que ele precisa fixar.
- Formatos de escolha entre opções (múltipla escolha, reconhecimento por imagem) seguem exatos em qualquer origem: só a opção correta vale.

**Pergunta que pede menos que o termo** (formatos de resposta livre com texto: recall, recall invertido, gap fill, cenário): a resposta é medida contra o que o enunciado, como foi mostrado, de fato pediu. Quando o avaliador julga que o enunciado aceita como resposta completa algo menor ou diferente do termo esperado (ex: "Como se diz "desenhar" em inglês?" com resposta esperada "draw pictures" aceita "draw"), e a resposta responde certo o que foi pedido, ela conta como acerto, com a dica apresentando o termo esperado (Seção 6.2) e a revisão espaçada tratando como acerto por alternativa (Seção 7). Em qualquer resultado, a pergunta fica marcada com o motivo e é descartada: no próximo envio sai uma pergunta nova para o mesmo item, em outro formato, como na imagem que não leva ao termo (Seção 4) e na avaliação negativa (Seção 2). Na origem, o significado de cada item cobre o termo inteiro ("draw pictures" é "desenhar figuras", nunca "desenhar"), e o recall completa o significado que traduz só parte do termo.

**Falha na avaliação:** se a avaliação não sai (erro do provedor ou resposta inválida), o usuário recebe "Não foi possível avaliar essa resposta. Envie de novo." e nada é gravado como tentativa: a pergunta segue pendente, sem status, revisão espaçada, pontuação ou contador do dia, e as opções da lista continuam livres. Motivo: a falha é do sistema, não do usuário.

**Abertura por resultado:** sorteada pelo código, nunca escrita pelo modelo. A fonte de verdade é o código (`STATUS_OPENINGS` e as listas vizinhas em `src/core/formatters.ts`); as listas abaixo são um espelho ilustrativo. Se divergirem, vale o código, e o documento é que se corrige.

| Resultado | Básico e intermediário | Avançado |
| --- | --- | --- |
| Certo | "Exato!", "Correto!", "Perfeito!", "Boa!", "Isso!" | "Nice!", "Correct!", "Perfect!", "That's it!", "Exactly!" |
| Errado | "Errado!", "Infelizmente não!", "Ops, errado!", "Ops, não é isso!", "Hmm, errou!", "Hmm, não!" | "Wrong!", "Nope!", "That's not it!", "Hmm, wrong!" |
| Parcial | "Quase!", "Quase lá!", "Por pouco!" | "Almost!", "So close!", "Not quite there!" |
| Não sabe ("não sei") | "Tudo bem!", "Acontece!", "Sem problema!", "Tranquilo!", "Não se preocupe!" | "No worries!", "It happens!", "No problem!", "That's okay!", "Don't worry!" |

**Nível da frase:** no básico, a frase do feedback é curta, com até 8 palavras, vocabulário elementar e um só detalhe, inclusive no áudio. No cenário, ela resume a situação da pergunta em vez de traduzir todos os detalhes. No gap fill e nos formatos de áudio, a frase é a própria da pergunta ou do áudio, então o nível vem da geração. Nos formatos com imagem, a descrição da cena diz o que aparece, mas a frase não repete as palavras dela.

**Proibido em qualquer feedback:**
- Explicar o significado óbvio do termo
- Traduzir o termo
- Repetir ou parafrasear a pergunta
- Traduzir o enunciado ou repetir a instrução dada ao usuário: a frase de uso nunca é imperativa dirigida ao usuário, narra a situação com o termo em uso real
- Encerrar com pergunta
- Usar travessão como separador

### 6.1 Áudio no feedback

Feedback pode ser acompanhado de uma versão em áudio (AAC/MP4, ver Seção 17), enviada como mensagem separada logo após o feedback em texto. Só o conteúdo de demonstração vai para o áudio, sem a abertura de resultado e sem emoji, informação redundante em áudio, já carregada pela entonação da fala.

No nível básico a voz fala mais devagar que a fala natural, como quem fala com iniciante, sem perder a pronúncia de nativo; intermediário e avançado ouvem em ritmo calmo e natural de nativo, um pouco abaixo da fala corrida, sem acelerar. Vale para toda voz gerada (áudio de feedback e áudio da pergunta de escuta).

Envio de áudio é parcial, não em toda resposta, controlado por uma fração configurável do total. Falha na geração ou envio do áudio nunca atrasa nem impede o feedback em texto, que segue as regras desta seção normalmente, sem nenhuma indicação de erro visível ao usuário.

A frase de demonstração usada no feedback e no áudio (`feedback_text`) e sua tradução em português (`feedback_translation`) são persistidas por pergunta, junto com o resultado de cada avaliação. A tradução não é enviada como mensagem separada em nenhum canal: na superfície web, quando disponível, fica atrás de um toggle oculto por padrão ("Ver tradução") logo abaixo do player de áudio, revelado só depois do áudio terminar de carregar e nunca junto de um erro de carregamento. No WhatsApp não há equivalente.

Legado (o WhatsApp não entrega mais áudio de prática): no WhatsApp, o áudio era enviado como nota de voz reconhecida pelo canal, não como anexo de áudio comum: é essa forma de envio que habilita o webhook de status de reprodução, um áudio enviado como anexo genérico não gera esse evento.

Reprodução do áudio pelo usuário é rastreada, mas a origem do evento depende do canal: no WhatsApp vem do webhook de status da mensagem, na superfície web vem de um evento do próprio player no client. Qualquer que seja a origem, o evento converge para o mesmo registro por pergunta, que alimenta o bônus de prática passiva (Seção 6.3), e é idempotente por pergunta: uma segunda notificação de reprodução da mesma pergunta não duplica o efeito (ver Seção 18).

### 6.2 Dica (evalTip)

O feedback pode ser acompanhado de uma dica curta, enviada como mensagem separada logo após o feedback (e depois do áudio, quando houver). A dica nunca reformula a resposta certa como explicação nem funciona como definição de dicionário. É a única exceção deliberada às proibições desta seção, restrita ao próprio campo da dica, sem afetar o texto do feedback em si.

**Em erro ou parcial**, a dica pode apontar a causa específica do erro. A causa é classificada em uma de dez categorias: calque (tradução literal de estrutura), sinônimo próximo incorreto, estrutura (padrão gramatical confundido, ou resposta que traz só parte do termo, como "name" no lugar de "full name"), colocação (combinação de palavras que não se usa junto em inglês), expressão interpretada ao pé da letra, registro (formal/informal fora de lugar), forma da palavra (ideia ou raiz certa na forma errada para a frase, como "bored" no lugar de "boring"), palavra parecida (outra palavra do inglês com grafia parecida e sentido diferente, como "hi" no lugar de "he" ou "form" no lugar de "from"), ortografia, ou sem classificação. Ortografia aqui é só erro de digitação que não forma outra palavra do inglês, sem regra a aprender; a troca por uma palavra que existe é palavra parecida e gera dica, porque o erro de uma letra é sutil e, sem explicação, parece falha do sistema; forma escrita que segue regra fixa do inglês ("can not" no lugar de "cannot", junto ou separado, forma curta) conta como estrutura e gera dica, podendo citar as outras formas válidas da mesma regra ("cannot" e "can't"). Ortografia e sem classificação não geram dica, o campo fica vazio nesses casos, não só no caso de chute sem padrão identificável.

**Em acerto**, a frase de uso do feedback usa a forma que o usuário escreveu, nunca a troca pela forma esperada. Quando existe uma resposta esperada diferente dessa forma, a dica a apresenta: em inglês, com um uso diferente da frase do feedback; em português, sozinha ("Você também poderia usar **voltar**"). Isso cobre dois casos: o usuário respondeu uma das respostas esperadas e a pergunta tem outra, ou a resposta foi aceita por equivalência e a esperada é outra forma. É complemento, nunca ressalva sobre a resposta dada. Só vale quando:

- o formato é de resposta digitada (recall, recall invertido, gap fill e cenário), nunca em múltipla escolha ou reconhecimento por imagem, que já têm opções fechadas, nem nos formatos de escuta (transcrição e tradução de áudio). Na transcrição de imagem, só no acerto por imagem ou pergunta ambígua (Seção 2), em que a dica diz que a resposta descreve a imagem e apresenta o termo esperado;
- a alternativa vem das respostas esperadas da própria pergunta, citada literalmente, nunca inventada na avaliação;
- a alternativa é um termo realmente diferente do que o usuário escreveu, não só variação de flexão, artigo, contração ou grafia (color e colour). Como as variantes de forma do conteúdo também estão nas respostas esperadas (Seção 6), sem essa regra todo acerto viraria dica trivial.

Sem alternativa assim, o acerto segue sem dica.

**Na transcrição de áudio**, a dica de erro usa só duas classes próprias de escuta: palavra de mesmo som (trocou por outra com o mesmo som, como "their" por "there") e fala ligada (omitiu uma forma fraca como "to", "of", "a", "have", ou não separou palavras que se ligam na fala). As demais classes não se aplicam e ortografia continua sem dica. Sem classe aplicável, sem dica. As classes de escuta não valem para os outros formatos.

**Na tradução de áudio**, valem só as classes que fazem sentido de inglês para português: calque, sinônimo próximo, expressão ao pé da letra, registro e estrutura. Colocação e forma da palavra ficam de fora, junto com as classes de escuta; ortografia e sem classificação seguem sem dica. O filtro por formato fica no código, como o da dica em acerto. O objetivo é que a dica em acerto seja pontual, não presença em toda resposta certa.

O prompt de avaliação não conhece o formato nem decide sozinho o envio: o filtro final fica no código. Em acerto, a dica só é enviada se a classe retornada for alternativa, o formato for um dos quatro de resposta digitada ou a transcrição de imagem e o texto da dica citar uma resposta esperada diferente da que o usuário escreveu. Fora disso a dica é descartada, inclusive o texto. A dica em acerto não altera status nem nota da pergunta, e a ordem de envio é a mesma: feedback, áudio (se houver) e dica. O acerto com termo fora das respostas esperadas tem efeito próprio no agendamento de revisão, descrito na Seção 7, independente de a dica ser enviada.

**Uso em inglês na dica:** quando a dica traz um uso ("como em ..."), ele mostra a mesma construção em outro contexto (outro verbo, outra situação), nunca repete o termo que a dica já cita, a resposta do usuário ou a pergunta. Sem variação útil, a dica sai sem o uso. Toda frase completa em inglês na dica vem seguida da tradução em português, no mesmo padrão do feedback de áudio: "She hasn't decided whether to stay." (_Ela ainda não decidiu se vai ficar._). Termo ou expressão curta não recebe tradução.

**Nível da dica:** a redação da dica acompanha o nível do usuário (Seção 5). No básico, a dica não usa termos de análise gramatical (objeto, substantivo, verbo, sujeito, predicado, preposição) e explica pelo uso. Ex: em vez de "como verbo, access precisa de um objeto; aqui, access é o substantivo", o básico recebe "access sozinho já quer dizer acesso; com to access você precisa dizer acessar o quê". Intermediário e avançado seguem com linguagem de aluno, sem nomenclatura gramatical.

O texto da dica segue uma marcação própria: negrito para a forma contrastada, itálico para um termo curto em inglês, aspas duplas para uma frase completa em inglês, itálico entre parênteses para a tradução dessa frase, riscado só para uma forma que não existe em inglês. Cada dica usa só a marcação que fizer sentido para o caso.

Vale tanto para cadência quanto para sessão intensiva. Em sessão intensiva, a dica não atrasa nem bloqueia o disparo da próxima pergunta, é enviada em sequência imediata.

### 6.3 Sugestão de troca de atividade

Quando a segunda rodada da atividade ativa está completa, o feedback de uma resposta correta pode vir acompanhado do card de sugestão de próxima atividade: avançar com média 7 ou mais, reforçar abaixo disso (casos abaixo).

**Formato do card.** Nesta ordem: imagem fixa (`public/images/progress/activity_suggestion.webp`, 2:1, só na web), frase de destaque, frase da atividade, botão principal "Começar" e o link discreto "Escolher outra", que abre a modal de nova atividade. Sem cabeçalho, sem parágrafo explicando os botões e sem Continuar dentro do card: o Continuar de sempre (Seção 8.5) fica embaixo, com visual secundário enquanto o card for a última mensagem. No WhatsApp sai o texto com os dois botões de resposta; o texto guardado traz o comando `/nova atividade` para canal só de texto.

- **Domínio (média 7 ou mais):** "Você já domina boa parte disso 🎉". Com título: Comece a praticar "{título}", uma nova atividade com base no que você praticou. Sem: Comece uma nova atividade com base no que você praticou.
- **Reforço (abaixo de 7):** "Alguns termos ainda não fixaram 💪". Com título: Comece a reforçar com "{título}", uma nova atividade com base no que você praticou. Sem: Comece uma nova atividade para reforçar o que você praticou.
- **Avanço sem domínio (teto de reforço atingido):** destaque "Que tal um assunto novo?" com a frase do domínio.
- **Sem sugestão (média 7 ou mais, sem base para sugerir):** "Que tal um assunto novo?" e "Escolha o que você quer praticar agora.". Só o "Começar", que abre a modal, sem o link.
- **Título sem IA:** o mesmo da opção Recomendado (subtópico da sugestão; em lista e material, o nome da lista), só quando já existe sugestão gravada e válida com o mesmo propósito do card. Sem ela, a frase sem título. O card nunca chama a IA para mostrar o título. Nunca acompanha feedback de erro ou parcial, para não soar como reação ao erro. A dica de alternativa em acerto (Seção 6.2) pode ser enviada na mesma resposta, como mensagem separada após o feedback, sem influenciar a nota.

**Dois casos, pelo corte de 7.** O 7 decide se o produto sugere avançar; quem está abaixo não precisa avançar, precisa reforçar. Não existe outro corte, nem por percentual.

- **Média 7 ou mais:** o "Começar" cria a próxima atividade pelo aprendizado (Item 14).
- **Abaixo de 7:** o "Começar" cria a atividade de reforço. O reforço fica no mesmo assunto, com os termos que falharam em formatos diferentes. Montado só por código, sem IA. Teto de insistência: no máximo 2 atividades de reforço seguidas no mesmo assunto. Passou disso, o card oferece o avanço (sem dizer que a pessoa domina), mesmo sem domínio, para quem está travado não ficar preso no assunto. Sem termo para reforçar, não sai card.
- **Saída ao lado, sempre:** nos dois casos o link "Escolher outra" (fluxo normal da modal) fica junto. Nunca avanço automático escondido.
- **Custo só depois do toque:** a IA da sugestão só roda quando a pessoa toca no botão. Qualquer falha no caminho (sem sugestão, sugestão que envelheceu, erro de geração) abre a modal de nova atividade, sem tela de erro. Limite do dia e criação em andamento respondem como no fluxo normal.

**A linha do porquê.** Montada por código, sem IA, a partir da sugestão. Descreve o que tem dentro da próxima atividade: nunca dá veredito sobre a pessoa nem manda ela fazer algo, e número de erro não entra (o relatório já mostra o score). Aparece só na opção Recomendado da modal (Seção 15), nunca no card.

- Reforço no mesmo assunto: "Os termos que ainda não fixaram, em outros formatos."
- Assunto novo levando termos: "Um assunto novo, com os pontos que ainda podem melhorar."
- Assunto novo sem reforço: "Um assunto novo dentro do mesmo objetivo."
- Lista ou material: "Os termos da sua lista que ainda não fixaram."
- Leitura por formato de sinal forte (reconhece mas não produz): "Mais prática de escrever, que é onde tem espaço para melhorar."

**Re-semeadura de quem sai no meio.** Quando a atividade é deixada antes de a segunda rodada fechar, os termos respondidos na primeira rodada que não tiveram a segunda passada entram como candidatos a reforço na próxima, depois dos que falharam, dentro do mesmo teto (no máximo 5 e sempre minoria da próxima atividade). Os termos reforçados entram espalhados pela rodada da nova atividade, cada um num formato diferente dos que errou ou já teve. Em lista e material, a próxima atividade é uma cópia da lista com esses termos primeiro.

**Só depois da segunda rodada.** O card exige todas as perguntas da atividade respondidas ao menos uma vez na revisão (mesma contagem dos marcos de progresso, Seção 2). Nunca sai na primeira rodada nem no meio da segunda, mesmo com a média já em 7: revisões repetidas ou respostas por voz em algumas perguntas podem puxar a média enquanto outras ainda não voltaram. Se a resposta que fecha a segunda rodada for errada ou parcial, a sugestão sai no próximo acerto, se a média seguir em 7. Lista que ganha termos espera a revisão dos novos. Sai uma vez por atividade, em qualquer dos dois casos.

Cada pergunta tem uma nota de 0 a 10, calculada a partir de dois eixos independentes.

A nota reflete só a situação atual da pergunta mais os bônus, nunca a soma das tentativas. Errar e depois acertar não vale mais que acertar de primeira, e acertar antes e errar depois derruba a nota.

Qualidade (status atual, único eixo que move a elegibilidade de forma significativa):
- Certa: 5 pontos
- Parcial: 2 pontos
- Errada: 0 pontos
- Resposta atual certa e por voz: +1 ponto

Prática passiva (bônus limitado a 4 pontos por pergunta):
- Revisão espaçada real (dia distinto, mesmo gatilho da Seção 7): +1 cada, até 3
- Ponto de escuta: +1, uma vez

**Ponto de escuta.** Conta o áudio que existe naquela pergunta: o dela mesma, quando o formato tem áudio, ou o do feedback, quando não tem (evento de reprodução confirmado, ver Seção 18). Pergunta sem áudio nenhum, porque o áudio de feedback não saiu naquela resposta (Seção 6.1), recebe o ponto. Motivo: ninguém perde ponto pelo formato que caiu. Quando a pergunta é trocada por uma nova (Seção 2), o áudio é outro e o ponto é medido de novo. O eixo Escuta do pentágono (Seção 1) continua só com o áudio de feedback.

**Bônus de voz sem compensação.** Nos formatos que se respondem por toque, e nos que só aceitam texto (transcrição de áudio e os dois de montar a frase), o máximo fica em 9. Como a nota da atividade é média e o rodízio mistura formatos, o máximo da atividade fica um pouco abaixo de 10.

A nota de cada pergunta é a soma dos dois eixos, com teto de 10.
A nota da atividade é a média das notas de todas as perguntas, com aprovação em 7. A aprovação sozinha não basta para a sugestão: a segunda rodada precisa estar completa.

Propriedades importantes do modelo:
- Erro nunca contribui para elegibilidade. Volume de tentativas erradas não empurra a sugestão.
- Passada única por texto, mesmo gabaritada, não elege (máximo de 6). Por voz uma pergunta chega a 7, mas a atividade só elegeria com quase todas por voz, e parte dos formatos não aceita voz.
- Prática passiva sozinha nunca elege. O bônus máximo de 4 não alcança 7 sem acertos.

Exemplos (com o ponto de escuta):
- Certa de primeira: 6.
- Errada ou parcial, depois certa na revisão: 7, igual a certa duas vezes.
- Certa, depois errada na revisão: 2.
- Certa por voz, com três revisões: 10.
- Acertou tudo numa passada, por texto: média 6. Não elegível.
- Acertou tudo e revisou tudo em outro dia: média 7. Elegível.
- Média 7 com perguntas que ainda não voltaram na revisão: não elegível até a última voltar.
- Errou tudo várias vezes, nunca acertou: média máxima 4. Nunca elegível por volume.

Comportamento esperado: a contagem de áudio ouvido da última pergunta antes do check pode não refletir a reprodução daquele turno, pois o evento de reprodução é assíncrono. Sem impacto relevante, o check seguinte já terá o dado atualizado.

Parâmetros atuais (sujeitos a calibração com dado real de produção):
- Certa 5 | Parcial 2 | Errada 0 | Resposta certa por voz 1
- Revisão em outro dia 1, até 3 | Ponto de escuta 1
- Teto bônus passivo por pergunta: 4
- Teto de nota por pergunta: 10
- Nota de aprovação da atividade (média): 7

Os pesos (os três primeiros itens) ficam em configuração, para calibrar sem mexer em código. Mudar um peso não refaz as notas já gravadas: é preciso rodar o recálculo.

---

## 7. Repetição espaçada (SM-2 adaptado)

Controla quando cada pergunta volta como revisão prioritária. Não controla o ritmo de envio, isso é a cadência. O SM-2 só decide a ordem e o intervalo de elegibilidade.

**Princípio:** quanto mais o usuário erra, mais rápido a pergunta volta. Quanto mais acerta, mais espaço ganha entre revisões. Teto de 3 dias, ajustado ao ciclo curto de troca de material do produto.

**Como o intervalo é calculado a cada resposta:**

- Errou ou parcial: próxima revisão em 1 dia
- Acertou: próxima revisão em `intervalo_anterior * fator_de_facilidade`, máximo 3 dias

O fator de facilidade começa em 2.5, sobe com acertos (+0.1) e cai com erros (-0.2) ou parciais (-0.15). Mínimo de 1.3.

**Acerto com alternativa:** quando a resposta foi aceita como certa por equivalência, com um termo fora das respostas esperadas (Seção 6), o fator de facilidade não muda (+0) e o intervalo avança normalmente. Motivo: a pergunta existe para fixar o termo esperado. Se a alternativa valesse como acerto pleno, o fator subiria e a pergunta se afastaria sem o usuário ter usado o termo-alvo. Assim ela continua avançando, só não acelera. Quem responde uma das respostas esperadas, mesmo havendo outra, conta como acerto pleno.

**Troca de formato:** a troca no acerto (Seção 4) não mexe em intervalo, fator de facilidade, próxima revisão nem contagem de revisões, e o SM-2 não mexe no formato.

**Quando o SM-2 recalcula:**

- Primeira resposta: sempre calcula
- Resposta por elegibilidade SM-2: recalcula
- Resposta pelo fallback (pergunta ainda não estava elegível): não recalcula. O SM-2 permanece inalterado até a pergunta aparecer como elegível

Perguntas respondidas várias vezes no mesmo dia pelo fallback não recalculam o SM-2. Só recalcula no dia seguinte, quando a elegibilidade vencer.

---

## 8. Cadência e sessão intensiva

**Cadência automática pausada.** O envio automático de uma pergunta a cada intervalo fixo, pensado para quando a prática acontecia dentro do chat do WhatsApp, está pausado desde que a prática migrou para a superfície web. Não foi removido, pode voltar quando existir disparo equivalente do lado web. Enquanto isso, a sessão intensiva é o único canal ativo de entrega de pergunta, e o retorno do usuário é estimulado pelo lembrete diário e pelo reengajamento da Seção 12.

**Sessão intensiva** (`/praticar`): perguntas chegam uma após a outra, e cada próxima sai quando o usuário toca em Continuar (Seção 8.5). Não interfere no SM-2.

### 8.1 Supressão de mensagens concorrentes

Enquanto o sistema está processando uma mensagem do usuário e ainda não enviou resposta, qualquer nova mensagem recebida nesse intervalo é ignorada, silenciosamente, sem retorno ao usuário. Isso vale para qualquer tipo de mensagem, resposta de prática ou comando, não só para o par pergunta-resposta, e também para duas abas ou toque duplo chegando ao mesmo tempo: só uma pega o turno.

Objetivo: evitar avaliação duplicada quando o usuário corrige uma resposta digitada errado em sequência rápida, e evitar que um comando enviado durante o processamento de uma resposta anterior gere resposta fora de ordem.

Janela de segurança: o tempo máximo de um turno (o mesmo que esconde o Continuar enquanto o turno roda), que também serve como proteção contra falha silenciosa. Se o processamento de uma mensagem travar ou não retornar, o bloqueio expira sozinho após esse intervalo, liberando o usuário para nova tentativa sem necessidade de intervenção manual.

### 8.2 Limite diário de prática

Controle de volume por custo.

**Limite total:** 60 práticas avaliadas (`right`, `wrong`, `partial`) por usuário por dia.

**Dia:** todo limite e contador diário (prática, 5 atividades, "amanhã tem mais") vira à meia-noite no fuso do usuário, o mesmo do lembrete diário.

**Reserva de cadência sem efeito hoje:** existe uma divisão histórica da cota, com 24 práticas reservadas para a cadência e teto de 36 para o intensivo dentro do total de 60. Com a cadência pausada (Seção 8), o intensivo é o único canal de entrega, e o teto de 36 não é aplicado: vale só o total de 60. Fica registrada para revisão caso a cadência volte, quando o teto do intensivo volta a valer.

**Verificação:** antes de avaliar qualquer resposta, o sistema checa o contador do dia. Se o total já atingiu 60, bloqueia qualquer prática.

**Reset:** automático, pela mesma lógica de chave por usuário e data já usada nos demais contadores diários (atividades, imagens, áudios). Sem cron dedicado.

**Sessão intensiva sem teto de tempo:** o limite de 15 minutos de inatividade deixa de ser o único controle da sessão intensiva. Controle passa a ser por volume, não por duração.

Os 15 minutos de inatividade são medidos a partir do envio de cada pergunta pelo sistema, não da última resposta do usuário. A cada pergunta enviada durante a sessão, o timer se reinicia. Enquanto o usuário responde ativamente, a sessão nunca expira por tempo. Na prática, o único controle efetivo é o volume diário.

**Conclusão de rodada não encerra a sessão intensiva.** Quando todas as perguntas da primeira rodada são respondidas durante uma sessão intensiva, a mensagem de conclusão de rodada sai ao tocar em Continuar, seguida da primeira pergunta da próxima rodada, sem pausa na sessão. Quem não toca não recebe o resumo até voltar. Se o limite diário for atingido nessa resposta, a conclusão sai na hora, antes da mensagem de limite.

**Geração de perguntas sob demanda:** quando o pool de perguntas não está completo, o sistema gera novas perguntas durante a sessão intensiva. Se a geração ainda estiver em processamento no momento em que o usuário responde, o sistema informa que a próxima pergunta está sendo preparada, em vez de aguardar a cadência normal.

**Mensagens:**

Limite atingido:
> Você usou toda sua prática disponível de hoje, mas amanhã tem mais.

**Números sujeitos a revisão:** calibrados por estimativa de custo por resposta avaliada, sem dado real de produção ainda. Revisar após medição real de custo por resposta, e novamente quando a geração de perguntas migrar de lote para sob demanda, o que muda a estrutura de custo por interação.

### 8.3 Banner de revisão pendente

Na página de prática (`/app`), um banner fixo aparece entre a lista de mensagens e o composer quando há pelo menos uma pergunta elegível por SM-2 (mesma contagem usada no lembrete diário da Seção 12) numa Activity ativa do usuário, e ele não está em sessão intensiva no momento do carregamento da página.

A contagem e a checagem de sessão ativa são feitas uma única vez, no carregamento inicial da página, sem verificação reativa contínua.

O botão "Praticar" do banner dispara exatamente o comando `praticar` (Seção 9), o mesmo gatilho usado ao digitar o comando. O banner desaparece assim que a sessão intensiva começa, seja pelo botão ou pelo comando digitado, e só reaparece num novo carregamento da página.

### 8.3.1 Pill "Praticar"

Atalho fixo para o comando `praticar` (Seção 9), independente do banner da Seção 8.3, que segue com a lógica própria.

- **Posição:** no mobile, à direita do header; na sidebar, logo abaixo da atividade ativa (inclusive com a sidebar aberta no mobile). Com a sidebar colapsada no desktop, vira um botão só com ícone de play e tooltip "Praticar". Texto fixo, sem variação de copy.
- **Visibilidade:** só existe com atividade ativa. Sem atividade, não aparece em nenhum lugar.
- **Estados:** inativa (desabilitada, visual neutro) enquanto a sessão intensiva está dentro da janela de 15 minutos desde a última pergunta enviada (Seção 8.2) ou quando o limite diário foi atingido, até o reset. Ativa em qualquer outro caso, incluindo pergunta pendente expirada e ausência de revisão elegível. Dentro da janela, fica inativa também aguardando Continuar, porque é o botão Continuar que segue a prática. Ao tocar em Continuar com a janela expirada, fica inativa até a próxima pergunta renovar a janela.
- **Clique:** dispara exatamente o comando `/praticar`, que é idempotente: reexibe a pergunta pendente se houver (Seção 2), sem gerar outra; aguardando Continuar, faz o mesmo que ele; senão segue a ordem normal de envio. Fora de `/app`, envia o comando e leva o usuário a `/app`.
- **Estado inicial:** calculado no servidor, no layout de `/app`, antes de renderizar (sem flash).
- **Tempo real:** mensagem nova do sistema reconsulta o estado pelo mesmo canal realtime do indicador de digitando (Seção 19); um timer local reativa a pill na expiração da janela, sem depender de evento. O estado também é reconsultado ao voltar para a aba.

### 8.4 Toast de confirmação em ações do app

Ações do usuário em `/app` que dependem de uma chamada ao backend (hoje: salvar preferência de lembrete diário no modal de calendário, salvar o nível na modal de nível e enviar o pedido na modal de suporte) mostram um toast de confirmação de sucesso ou erro após a resposta.

O toast é renderizado acima de qualquer modal aberto no momento (z-index maior que o de Dialog/Sheet/Popover), para não ficar escondido atrás de fluxos que abrem modal.

### 8.5 Continuar

A próxima pergunta não chega sozinha depois do feedback. Assim o usuário absorve o feedback no próprio ritmo. O envio automático pode voltar (`AUTO_QUESTION_ENABLED`).

- **Quando aparece:** no fim do chat, depois de todo o feedback (texto, áudio, dica e "Revisão em dia"), em todo ponto onde há próxima pergunta, nova ou de revisão, inclusive depois que a atividade atinge o limite e começam as revisões, e depois da primeira pergunta da atividade. Na dúvida, aparece: o usuário nunca pode ficar sem como seguir.
- **Quando não aparece:** limite diário atingido ou nada elegível. A mensagem de fim continua a de sempre.
- **Estado:** vem do servidor. Atividade ativa, nenhuma pergunta pendente e a última mensagem de estudo é feedback. Nada é salvo, então o botão continua lá ao recarregar ou voltar depois, e comandos no meio não o tiram do lugar. Pausar a atividade esconde, retomar devolve. Atividade nova ou troca de atividade tira o botão.
- **Toque:** o botão some, aparece o digitando e sai a próxima pergunta, pelo mesmo caminho de sempre. Não aparece mensagem do usuário no chat. Se a rodada acabou, antes vem o resumo da conclusão. Em erro, o botão volta com o mesmo aviso de mensagem não enviada.
- **Comando `/continuar`:** faz o mesmo, e o botão some como se tivesse sido tocado. `/praticar` também, quando está aguardando Continuar.
- **Texto do botão:** sempre "Continuar", curto para caber com o like e o dislike ao lado, mesmo quando entrou mensagem depois do feedback (comando, texto solto, `/nova atividade` cancelada, "Revisão em dia"). O botão fica sempre no fim do chat e nunca some por mensagem nova, porque a pill fica desabilitada aguardando o Continuar.
- **Toque sem pulo:** ao tocar, o botão some de uma vez e o chat não muda de altura: o espaço do botão fica para o digitando e nada aparece nem some na mensagem de feedback até a próxima pergunta chegar.
- **Clique duplo:** travado nas duas pontas. O cliente desabilita no primeiro toque e o servidor só gera sem pergunta pendente.
- **Texto solto aguardando Continuar:** não há pergunta para avaliar, então o texto vira dúvida sobre a última pergunta respondida (Seção 8.7). O botão fica.
- **Janela de 15 minutos:** o Continuar não depende dela e renova a sessão ao enviar a pergunta.

### 8.6 Avaliação da pergunta

Dois ícones discretos, like e dislike, porque o foco é seguir a prática. Valem só para a última pergunta respondida e só enquanto a próxima não aparece. Posição: ao lado do Continuar sempre que ele existe, mesmo com mensagens depois do feedback ou com a janela de dúvida aberta (Seção 8.7); ao tocar em Continuar somem junto com o botão. A janela faz parte do contexto da pergunta: o voto muitas vezes vem de um entendimento errado ou de uma explicação ruim. Sem Continuar (fim do fluxo) ficam embaixo do feedback avaliado, ou da janela de dúvida quando ela existe, até a próxima pergunta surgir. Tocar abre uma modal, e o voto só é gravado ao enviar: cancelar ou fechar não grava nada.

- **Like:** "Feedback positivo", com campo de detalhes opcional. Abaixo do campo, em texto menor, a nota de que o feedback ajuda a melhorar as próximas perguntas, sem citar IA. Enviar sempre habilitado.
- **Dislike:** "Feedback negativo", com seleção obrigatória do motivo e campo de detalhes opcional. Abaixo do campo, em texto menor, a nota sobre erros da IA (Seção 16). Enviar só habilita com motivo.

| Grupo | Motivo | Efeito |
| ----- | ------ | ------ |
| Problema na pergunta | Imagem não combina com a resposta | Pergunta nova na revisão (Seção 2) |
| Problema na pergunta | Pergunta confusa | Pergunta nova na revisão |
| Problema na pergunta | Minha resposta estava certa | Pergunta nova na revisão |
| Problema na pergunta | Erro no áudio ou na explicação | Pergunta nova na revisão |
| Problema na pergunta | Outro motivo | Pergunta nova na revisão |
| Dificuldade | Fácil demais | Só registra |
| Dificuldade | Difícil demais | Só registra |

O like só registra. Ao enviar, like ou dislike, um toast agradece pelo feedback e o ícone fica preenchido.

Depois de enviar, o ícone escolhido fica preenchido e os dois ficam desabilitados, sem nova avaliação, e o Continuar segue disponível. Ao tocar em Continuar, os ícones somem de uma vez, sem mudar a altura do chat (o espaço fica reservado até a próxima pergunta chegar), e aquela pergunta não pode mais ser avaliada. Se houve voto, quando a próxima pergunta chega a mensagem avaliada, a última do feedback, passa a mostrar só o ícone escolhido, menor e em cinza, com "Feedback enviado" ao lado, colado à mensagem e só para leitura. Com janela de dúvida, isso aparece logo depois dela, fora do recuo. Sem voto, nada aparece. O voto fica gravado na própria mensagem, então recarregar ou reconectar mostra o mesmo resultado, e ele continua ali quando a pergunta volta na revisão. Repetir a pergunta nunca traz a mensagem antiga para o fim do chat, e a tentativa nova começa sem voto. O servidor valida que é a última respondida, que ainda não foi avaliada e que a próxima não foi enviada. A avaliação não muda status, nota, contadores nem SM-2 da tentativa. Like e motivos de dificuldade também não desfazem a marca de pergunta com problema nem a troca de formato no acerto (Seção 4).

### 8.7 Dúvida sobre a pergunta

Depois do feedback o usuário pode perguntar sobre aquela pergunta sem que isso seja avaliado como nova resposta. É o momento em que ele mais precisa de ajuda.

- **Quando vale:** só enquanto o Continuar está disponível (Seção 8.5), sobre a última pergunta respondida. Com pergunta pendente, texto continua sendo resposta, inclusive "não sei", que segue avaliado como erro.
- **Entrada:** qualquer texto enviado aguardando Continuar vira dúvida. O botão "Tirar dúvida", discreto, no fim da linha do Continuar e alinhado à borda do card de feedback, abre a conversa com "Escreva sua dúvida sobre essa pergunta.", sem chamada de IA e sem consumir nada. O botão some quando a conversa daquela pergunta já existe. Com a conversa aberta, o campo de texto mostra "Escreva sua dúvida".
- **Conversa:** fica presa ao feedback da pergunta, recuada com uma linha à esquerda, dentro do mesmo chat. Cada mensagem do usuário recebe uma explicação.
- **Explicação:** em português, curta, impessoal, sobre a pergunta, a resposta, o feedback, a dica e o ponto de inglês envolvido. Assunto fora disso recebe recusa curta e volta ao ponto. Nunca termina com pergunta, nunca se despede e nunca reavalia: se o usuário discordar do resultado, compara primeiro a pergunta com a resposta esperada; quando a pergunta não pedia a forma esperada, reconhece isso já na primeira explicação, senão explica o critério, sempre sem prometer revisão. Resposta certa nunca vira erro; dica de alternativa é apresentada como outra forma válida.
- **Teto:** 5 explicações por pergunta e 15 por dia. Só a explicação enviada consome. Na última da pergunta sai um aviso discreto, "Essa foi a última explicação dessa pergunta.". Acima do teto, "O limite de explicações foi atingido.", sem IA. Falha na geração responde "Não foi possível responder agora. Envie de novo ou toque em Continuar para seguir." e não consome.
- **Contabilidade:** dúvida não é prática. Não muda status, nota, SM-2, contadores da pergunta nem o limite diário de prática. Conta como interação para o lembrete (Seção 12).
- **Continuar:** segue no fim do chat durante toda a conversa, com like e dislike ao lado (Seção 8.6); tocar leva à próxima pergunta normalmente.

---

## 9. Comandos disponíveis

| Comando | O que faz |
| ------- | --------- |
| `ajuda` | Lista os comandos disponíveis |
| `praticar` | Inicia sessão intensiva, perguntas chegam uma após a outra até o limite diário (ver Seção 8.2) |
| `continuar` | Recebe a próxima pergunta, igual ao botão Continuar (ver Seção 8.5) |
| `pausar` | Para o envio de perguntas |
| `retomar` | Retoma após pausa. Com a atividade pausada, texto livre e `praticar` respondem que ela está pausada e apontam `retomar` |
| `atividade` | Lista a atividade ativa e as anteriores |
| `nova atividade` | Abre a modal de nova atividade (ver Seção 15). Nada aparece no chat até a atividade ser validada |
| `nivel` | Abre a modal de nível (ver Seção 5). Nada aparece no chat |
| `cancelar` | Sai do fluxo ou ação em andamento |
| `suporte` | Abre a modal de suporte (ver Seção 9.1). Nada aparece no chat |

Todo comando começa com `/` (`/ajuda`, `/praticar`). Sem barra é texto comum: com pergunta pendente, "ajuda" é resposta. Com barra e sem bater em nenhum comando (erro de digitação como `/praticr`), a resposta diz que não é um comando e traz a lista; nunca é avaliado como resposta, e a pergunta pendente continua pendente. Vale também para `sim`, `não` e `cancelar`, e voz nunca é comando (Seção 2). Botões do chat enviam o comando com barra.

Comandos não atualizam o histórico de prática nem contam como interação.

### 9.1 Suporte

O pedido de suporte acontece só na modal de suporte, aberta pelo comando `/suporte` (e aliases, inclusive com plano vencido) ou direto pelo item "Suporte" do menu da conta. A modal tem um campo de texto e o botão Enviar, que só habilita com texto. O pedido vai para a equipe pelo mesmo canal de sempre (e-mail de suporte com os dados da conta) e nunca entra no histórico do chat nem passa pela avaliação de exercício. Ao enviar, a modal fecha e um toast diz por onde a resposta chega: WhatsApp para conta com número, e-mail para conta só com e-mail. Falha no envio aparece dentro da modal, com o texto mantido para tentar de novo. Fechar ou cancelar não gera mensagem.

Usuário sem nenhuma atividade criada recebe, junto da resposta ao comando `ajuda`, orientação sobre como começar a praticar (ver Seção 10). É a mesma orientação usada no onboarding e no fallback de usuário sem atividade (ver Seção 10.1), com uma única fonte de conteúdo para as três situações, evitando que a mesma regra fique escrita de formas diferentes em pontos distintos do produto.

### Superfícies de descoberta

A lista de comandos tem duas superfícies de descoberta, ambas alimentadas pela mesma fonte única de comandos e aliases, sem lista duplicada:

- O comando `ajuda`, que devolve a lista formatada.
- O autocomplete do composer na superfície web: ao digitar `/`, o campo sugere comandos de forma incremental, filtrando por prefixo ou alias conforme o usuário digita, e envia o comando escolhido direto. Sem a barra, só vale o prefixo do nome do comando; alias e trecho no meio do nome só entram com a barra, para texto comum não abrir sugestão à toa.

O comando `ajuda` não aparece na própria lista que gera nem no autocomplete. Comandos de confirmação dentro de um fluxo em andamento (`sim`, `não`, `cancelar`), o comando interno de staff e `praticar` (mesmo efeito de `continuar`, segue valendo digitado e pela pill e pelo banner) também ficam fora das duas superfícies. Alterar a fonte de comandos atualiza as duas ao mesmo tempo.

---

## 10. Onboarding

Sequência fixa de mensagens no primeiro contato. A estrutura, sequência com ordem fixa e prazo de trial declarado antes de qualquer ação, é regra de negócio. A quantidade de mensagens não é regra fixa, pode variar conforme necessidade de copy, desde que a ordem lógica seja preservada: saudação, proposta de valor, instrução da ação (escolher um tema ou enviar material), o que acontece depois, prazo de trial e comandos disponíveis.

A sequência termina com uma mensagem com o botão "Criar atividade", que abre a modal de nova atividade (Seção 15). Nada começa sozinho: não há pergunta de nível nem passo de criação no chat, e a modal não abre sem o toque do usuário. Quem já passou pelo onboarding e abre o app sem nenhuma atividade recebe a mesma mensagem com o botão.

Mensagens da sequência não são enviadas simultaneamente. Existe intervalo deliberado entre uma e outra, simulando envio natural e evitando que o usuário receba um bloco único de texto. O valor exato do intervalo é parâmetro de configuração, não regra de negócio, e pode ser ajustado sem necessidade de atualizar este documento. O indicador de "digitando" entre as mensagens segue a regra da Seção 19: com o intervalo curto atual, a sequência sai sem indicador.

O texto abaixo é exemplo da versão atual, sujeito a revisão de copy sem que isso altere a estrutura:

**Primeiro contato** (exemplo do texto atual, em sequência):

```
Olá 👋 Boas-vindas ao *Fluizer*.

Pratique inglês no seu ritmo, sobre o que fizer sentido pra você.

Só me conta o que quer praticar, ou envie um arquivo de texto, imagem ou
PDF com conteúdo em inglês: página de livro, post nas redes sociais ou
material de aula.

Ao longo do dia, chegam perguntas sobre o que você escolher praticar,
aqui mesmo.

Você tem {TRIAL_DAYS} dias pra praticar sem custo. Use *ajuda* pra ver
os comandos disponíveis.
```

Última mensagem da sequência (exemplo do texto atual, com o botão "Criar atividade"):

```
Crie sua primeira atividade para começar a praticar sobre o que você quiser.
```

### 10.1 Usuário sem atividade ativa

Usuário que envia texto solto sem nenhuma atividade criada (texto nunca é interpretado como material, ver Seção 14), ou aciona `ajuda` nessa mesma condição, recebe a mesma orientação usada no onboarding, adaptada ao contexto de quem já iniciou e ainda não tem atividade. Fonte de conteúdo única com o item de onboarding correspondente, sem redação divergente entre as situações.

Isso vale para a superfície web, onde a prática acontece. No WhatsApp, qualquer mensagem recebida, de usuário com ou sem atividade, recebe a resposta universal com o link de acesso ao app (ver Seção 12, "Resposta universal no WhatsApp").

---

## 11. Planos e acesso

Dois planos: Trial e Pro. Sem tier gratuito permanente.

| Plano | Duração | Acesso |
| ----- | ------- | ------ |
| Trial padrão | 7 dias | Produto completo |
| Trial por campanha sazonal | 30 dias | Produto completo |
| Cortesia permanente | Sem expiração | Produto completo |
| Pro Mensal | 1 mês, renova automaticamente | Produto completo |
| Pro Anual | 1 ano, renova automaticamente | Produto completo |

Após expirar o acesso, trial ou Pro: conta bloqueada até converter. Sem degradação gradual, o produto inteiro ou nada.

A regra de acesso é simples: plano ativo com data de expiração no futuro. O status do plano vira expirado sozinho, numa rotina diária, sem depender de mensagem do usuário; até ela rodar, a data já bloqueia o acesso. Independe do tipo de plano e de como o período foi pago. Acesso cortesia ou manual é concedido direto no usuário (plano e data de expiração), sem precisar de assinatura.

### 11.1 Cobrança e liberação automática

Cobrança é assinatura recorrente no cartão, em dois planos:

- **Mensal:** R$29,90 por mês.
- **Anual:** R$262,80 por ano, exibido como R$21,90/mês (economia de R$96 no ano). É o plano selecionado por padrão.

O trial de 7 dias continua sem cartão. Ao assinar, a primeira cobrança acontece na hora, sem período de teste adicional.

**E-mail no checkout:** se a conta tem e-mail cadastrado, o checkout da Stripe já abre com ele preenchido. Quem já foi cliente na Stripe abre com o e-mail que está no cadastro de lá. Conta sem e-mail preenche no próprio checkout, como antes.

**Acesso fora da assinatura:** cortesia e pagamento recebido por fora (Pix pelo `suporte`, por exemplo) são registrados direto no usuário (plano e data de expiração), sem depender de assinatura no cartão. O pagamento por fora também fica registrado no histórico de pagamentos do usuário.

**Confirmação e renovação:** cada cobrança confirmada (a primeira e cada renovação) deixa o acesso Pro, ativo, até o fim do período pago mais 1 dia de folga, que cobre a cobrança da renovação (feita pela Stripe pouco depois do fim do período) e falhas de rede. A data de renovação mostrada ao usuário é a do período, sem a folga. A mensagem de confirmação sai só na primeira cobrança da assinatura: "Assinatura confirmada", com o plano (mensal ou anual) e a data da próxima renovação. Renovações atualizam o acesso em silêncio. Evento repetido do mesmo pagamento não gera nova confirmação.

**Falha de pagamento:** nenhum bloqueio imediato. A Stripe faz novas tentativas de cobrança e avisa o usuário por e-mail. O acesso segue até o fim do período pago mais a folga de 1 dia; depois disso a conta fica bloqueada e é liberada na hora em que uma nova tentativa for paga. A folga é curta de propósito, para não manter prática (e custo de IA) para quem não pagou. Cancelamento imediato não tem folga.

**Cancelamento:**
- Pelo usuário: em "Assinatura" (menu da conta no app), que abre a página de planos; com assinatura no cartão ativa, o botão "Gerenciar ou alterar plano" leva ao portal de pagamento, onde também troca o cartão e muda de plano. Acesso pago por fora é cancelado pelo `suporte`.
- Cancelamento programado (pelo portal, no fim do período), contratado durante ou depois do trial: a assinatura fica marcada como cancelada no fim do período, e a marcação é desfeita se o usuário reativar pelo portal. O acesso segue até o fim do período pago, sem mudar a data de expiração.
- Cancelamento imediato (forçado pelo painel da Stripe, em geral junto com reembolso):
  - Ainda no trial (menos dias desde o cadastro do que os dias de trial configurados): o acesso passa a valer até a data de cadastro mais os dias de trial.
  - Trial já encerrado: o acesso passa a valer até o momento exato do cancelamento e expira na hora.

**Mensagem de bloqueio:** o texto depende da situação, com o mesmo botão "Continuar" e a mesma orientação de `suporte`:
- Fim do trial: "Escolha um plano para continuar praticando."
- Plano pago expirado ou com pagamento falho: "Atualize seu pagamento ou escolha um plano para continuar praticando."

**Link do bloqueio:** depende da assinatura mais recente:
- Assinatura no cartão, ainda não cancelada: portal de pagamento, para trocar o cartão e quitar a fatura pendente.
- Qualquer outro caso (sem assinatura, cancelada ou paga por fora): página de planos; o botão abre o pagamento do plano escolhido. O link de pagamento de cada plano é reaproveitado enquanto estiver válido.

**Página de planos (app):** acessível a qualquer usuário logado pelo item "Assinatura" do menu, em qualquer situação. O título "Escolha seu plano" abre a página, sem linha de topo no card. Conforme a situação:
- Trial ou sem plano: os planos para assinar, com o alternador Anual / Mensal.
- Assinatura no cartão ativa: alternador travado no plano atual, botão principal desativado como "Plano atual" e o botão "Gerenciar ou alterar plano", que abre o portal. Um novo pagamento nunca é aberto nesse caso, mesmo se a tela for contornada: o pedido devolve o portal.
- Assinatura no cartão com cancelamento programado: mesmo estado de assinante, trocando "Renova automaticamente. Cancele quando quiser." por "Assinatura cancelada. Acesso até {data}.", com data relativa: "hoje", "amanhã" ou dd/mm/aaaa.
- Acesso ativo por pagamento fora da Stripe ou cortesia (sem assinatura no cartão): aviso "Seu acesso está ativo até {data}. Para renovar ou cancelar, envie /suporte no chat." acima dos planos, que continuam disponíveis para assinar no cartão.

**Navegação:** links do próprio app (página de planos e portal) abrem na mesma aba, inclusive o botão da mensagem de bloqueio. Ao concluir o pagamento, o usuário volta ao app com um aviso de pagamento confirmado; ao sair do portal, volta para a página de planos.

**Reembolso:** integral em até 7 dias após cada pagamento, pelo `suporte`.

### 11.2 Login automático via link do WhatsApp

Link enviado pelo WhatsApp que aponta pro app pode carregar um token assinado que
autentica automaticamente quem abre o link no navegador, sem passar pelo formulário
de telefone e código. Sessão já ativa no navegador é sempre respeitada, o token nunca
sobrescreve um login existente. Token expira em 24 horas; expirado, ausente ou sem
conta correspondente, cai no fluxo normal de login, sem nenhum aviso de erro. Conta
com número recebe o link pelo WhatsApp e o token é resolvido pelo número. Conta sem
número recebe o mesmo link no lembrete por e-mail (Seção 12), com o token resolvido
pelo e-mail.

O link efetivamente entregue ao usuário não carrega o token direto na URL: é um
link curto (shortlink) que resolve por redirecionamento pro destino real, com a
mesma validade de 24 horas do token. Link expirado ou inexistente cai na home,
silenciosamente. O mecanismo de shortlink é genérico, reutilizável por qualquer
outro caso que precise de link curto com expiração (ex: link de pagamento,
indicação), não é exclusivo do login por WhatsApp.

### 11.3 Login

O acesso ao app começa em `/login`. A tela inicial tem só o título, o subtítulo e dois botões do mesmo tamanho, um embaixo do outro: "Continuar com Google", no padrão oficial do Google (estilo escuro no tema claro, estilo claro com o "G" colorido no tema escuro), e "Entrar com telefone", só com contorno. O botão de telefone não cita WhatsApp para não parecer login pela Meta. O campo de número só aparece depois do toque em "Entrar com telefone". No rodapé da tela, em todas as etapas do login (opções, telefone e código), em texto pequeno: "Ao continuar, você concorda com os Termos de uso e a Política de privacidade.", com links para `/terms` e `/privacy`. O título e o subtítulo mudam entre visitante novo e quem já entrou antes neste navegador ("Comece agora" / "Entrar").

**Conta:** toda conta tem número, e-mail ou os dois. Um número, uma conta; um e-mail, uma conta. Quem entra por telefone não precisa de e-mail. Conta sem número não recebe nada pelo WhatsApp (lembrete, reengajamento, link de login automático); todo o resto do produto funciona igual. O número é pedido depois, em etapa própria (Seção 11.3.3).

**Destino:** os dois logins voltam para a página que o usuário tentou abrir (`redirect_to`), ou para `/app`.

**Sair:** o menu da conta mostra, acima de "Sair", com o que a pessoa entrou ("Conectado com Google" e o e-mail, ou "Conectado com WhatsApp" e o número), e a confirmação pergunta "Deseja realmente sair da conta {conta}?". Sair encerra só a sessão do Fluizer; no próximo login com Google a pessoa escolhe a conta Google de novo.

**Origem e medição:** o cadastro por qualquer um dos dois grava a mesma origem (campanha, clique de anúncio, referência) e dispara o mesmo evento de cadastro para conta nova e de login para conta existente, com o método usado (`google`, `phone` ou `whatsapp`).

#### 11.3.1 Login com Google

- Pede só a identificação básica da conta Google (e-mail, nome e foto).
- A conta é achada pelo e-mail. Só vale e-mail que o Google confirma como verificado, gravado sempre em minúsculas. Sem conta com esse e-mail, cria uma nova (trial padrão, com nome e foto do Google); com conta, entra nela sem alterar nada.
- Nenhum identificador do usuário no Google é guardado.
- Quem entrou antes por telefone e toca no Google com um e-mail que não está em nenhuma conta ganha uma conta nova, separada.
- Erros, acima dos dois botões da tela inicial:
  - Cancelou na tela do Google: "Login com Google cancelado. Tente de novo."
  - E-mail não verificado: "Seu e-mail do Google não está verificado. Use outra conta ou entre com WhatsApp."
  - Qualquer outra falha: "Não foi possível entrar com o Google. Tente de novo."

#### 11.3.2 Login por telefone

Aberto pelo botão "Entrar com telefone". O número do WhatsApp recebe o código de acesso. A tela tem o campo "Número do WhatsApp", o botão "Enviar código de acesso", um único texto de apoio e, abaixo, o link discreto "Voltar", que retorna aos dois botões. Código pedido há pouco (ainda válido) reabre direto a etapa do código; "Trocar número" volta para o campo.

- **País:** qualquer país, com o Brasil já selecionado. Sem detecção automática. O seletor fica à esquerda, dentro do campo (bandeira e código do país).
- **Formatos aceitos:** digitado, colado ou por preenchimento automático, com ou sem código do país (`+55`, `55`, `0055`), com ou sem o `0` de tronco (`011`), com espaços, traços, pontos, parênteses e os caracteres invisíveis que vêm ao copiar de um contato. Número colado com o código de outro país troca o seletor para esse país.
- **Brasil:** aceita 10 ou 11 dígitos com DDD (fixo, celular com ou sem o nono dígito), sem alterar o nono dígito. Sem o `+`, um `55` no início só é lido como código do país quando o número não fecha como nacional, já que DDD 55 existe.
- **Outros países:** aceita o número válido pelo plano de numeração do país.
- **Botão "Continuar":** sempre clicável. Número incompleto ou inválido mostra "Digite o número com DDD." abaixo do campo.
- **Mesma conta:** o número é gravado num único formato (código do país e número, só dígitos). O mesmo número digitado de qualquer forma cai sempre na mesma conta.
- **Campo:** com foco automático ao abrir o formulário (a escolha pelo telefone já foi feita).
- **Texto de apoio:** abaixo do botão, "Seu número é usado para o acesso e os lembretes da sua prática diária."

#### 11.3.3 Cadastro de número em conta sem telefone

Conta criada pelo Google cadastra o número depois do login, num modal de número e código com as mesmas regras, campo e código do login por telefone (Seção 11.3.2), sem o link "Voltar". Quem abre o modal define o título e o subtítulo.

- **Gravação:** confirmado o código, o número entra na conta logada. Não cria nem abre outra conta, e a sessão continua a mesma. A partir daí o número é identidade da conta: entra por telefone e recebe pelo WhatsApp.
- **Número de outra conta:** confirmado o código, se o número já pertence a outra conta, nada é gravado e aparece "Esse número já está sendo usado por outra conta." A checagem só acontece depois do código, para não revelar a qualquer conta logada se um número tem cadastro.
- **Lembrete sem número:** o item "Lembrete de prática" do menu da conta, em conta sem número, abre sempre primeiro o modal de número com título "Lembrete de prática", subtítulo "Para receber o lembrete pelo WhatsApp, cadastre seu número." e a opção "Prefiro receber por e-mail" embaixo do campo. Confirmado o número, abre em seguida o modal de lembrete com o lembrete ativado e o horário da conta (o padrão do cadastro), com "Salvar" liberado para a pessoa só ajustar e salvar. Tocou em "Prefiro receber por e-mail", abre o modal de lembrete com o estado e o horário atuais da conta, sem preset. Fechou sem confirmar nem escolher, nada muda. Conta com número abre o modal de lembrete direto.
- **Canal no modal de lembrete:** o subtítulo diz por onde o lembrete chega: "Escolha um horário e receba um aviso todo dia pelo WhatsApp pra praticar." com número, e "...pelo e-mail pra praticar." sem número. Desativar o lembrete é sempre pelo mesmo modal.
- **Abertura automática:** em conta sem número, o mesmo fluxo abre sozinho alguns segundos (3 s) depois da mensagem "Você respondeu sua primeira pergunta dessa atividade...", a pausa natural depois do primeiro feedback de uma atividade nova. Se houver áudio tocando nesse momento, espera ele terminar. Se a pessoa tocar em Praticar antes, não abre e fica para a próxima atividade nova.
- **Só uma vez:** a abertura automática fica registrada na conta no momento em que abre. Fechada, não reabre sozinha em nenhuma sessão ou navegador; o número continua disponível pelo item do lembrete.

### 11.4 Navegador dentro de apps

O Google bloqueia login dentro do navegador de apps como Instagram, Facebook, Messenger e TikTok. A checagem acontece só no toque em "Continuar com Google", nunca ao abrir a tela: quem entra por WhatsApp segue no próprio app.

- **Android:** a mesma tela de login abre no navegador padrão do celular.
- **iPhone:** tenta abrir no Safari. Se o app não deixar, mostra uma tela curta:
  - Título: "Abra no Safari para entrar com o Google"
  - Texto: "O Google não permite entrar por este navegador. Toque em ••• e escolha Abrir no navegador, ou copie o link e cole no Safari."
  - O link visível e o botão "Copiar link" (vira "Link copiado").
  - "ou entre com WhatsApp", que abre direto o formulário de telefone.
- **Origem preservada:** o link aberto fora do app leva a página de destino e todos os parâmetros de campanha (UTM, `fbclid`, `gclid`), da URL atual ou, sem eles, da origem já registrada no navegador do app. Sem isso, o cadastro feito no outro navegador perderia a atribuição.

---

## 12. Lembrete diário e reengajamento

Um único fluxo automático de notificação leva o usuário de volta à prática na superfície web (`/app`). Lembrete diário e reengajamento por inatividade não são fluxos separados: a decisão sai só de quantos dias se passaram desde a última resposta de prática do usuário, calculada no momento do disparo, sem estado próprio guardado entre um dia e outro.

Aplica-se só a usuário com ao menos uma Activity ativa. Usuário sem atividade não recebe nada deste fluxo, esse caso é tratado pela Seção 10.1.

**Canal:** WhatsApp é o canal preferido. Conta com número recebe pelo WhatsApp (templates abaixo). Conta sem número (login com Google, Seção 11.3) recebe por e-mail, com as mesmas regras de dia, horário e limite diário, até cadastrar o número (Seção 11.3.3); a partir daí passa a receber só pelo WhatsApp.

### Disparo

Uma vez por dia, no horário configurado pelo usuário nas preferências (padrão: horário do cadastro). No máximo uma mensagem por usuário por dia.

| Dias desde a última resposta de prática | Ação |
| --- | --- |
| 0 a 6 | Lembrete diário, só se o usuário tiver o lembrete ativado nas preferências. Desativado, nada. |
| 7 | Reengajamento de 7 dias, sempre, independente do lembrete estar ativado. |
| 8 a 13 | Nada. |
| 14 | Reengajamento de 14 dias, sempre, independente do lembrete estar ativado. Última mensagem automática. |
| 15 ou mais | Nada, até o usuário responder uma pergunta de prática. |

**Reset:** qualquer resposta de prática (`right`, `wrong`, `partial`) ou explicação de dúvida enviada (Seção 8.7) zera a contagem e reabre o ciclo de lembrete diário, se estiver ativado. Comandos e mensagens soltas não contam. Atividade que ainda não teve nenhuma resposta conta a partir da sua criação.

Dentro da janela de 0 a 6 dias, o lembrete diário sempre é enviado quando ativado, variando só o conteúdo: com pelo menos uma pergunta elegível para revisão (SM-2, Seção 7) numa Activity ativa, o lembrete informa quantas estão pendentes; sem revisão elegível, o lembrete só avisa que a prática está disponível.

### Mensagens

Todas são templates Meta da categoria Utility, com um único botão de resposta rápida (Quick Reply). Nenhuma carrega link, nem no corpo nem no botão: link dentro de template, seja em botão de CTA ou como texto no corpo, abre no navegador embutido da Meta, que quebra o login automático (Seção 11.2). O link chega só na resposta ao toque no botão, que é mensagem de sessão e abre no navegador nativo do dispositivo.

**Lembrete com revisão pendente:**
> Lembrete: você tem perguntas para revisar.
>
> Pendentes: {quantidade}
>
> Toque abaixo para acessar sua prática.

Botão: "Quero acessar"

**Lembrete sem revisão pendente:**
> Lembrete: sua atividade de prática em inglês está disponível.
>
> Toque abaixo para acessar.

Botão: "Quero acessar"

**Reengajamento (7 e 14 dias):**
> Sua prática de inglês está parada há {dias} dias.

Botão: "Quero retomar"

O toque em qualquer um dos botões não tem tratamento próprio por origem: chega como uma mensagem comum e recebe a resposta universal abaixo.

### Mensagens por e-mail

Assunto de todas: "Fluizer: Lembrete de prática de inglês". Cada e-mail tem título, texto, um botão com o link de login automático (Seção 11.2) e o mesmo rodapé.

**Com revisão pendente:** título "Você tem perguntas para revisar"; texto "Você tem perguntas que passaram da data de revisão. Pendentes: {quantidade}. Não deixe a revisão acumular."; botão "Revisar agora".

**Sem revisão pendente:** título "Sua prática de inglês está pendente"; texto "Alguns minutos hoje já mantêm o seu ritmo."; botão "Praticar agora".

**Reengajamento (7 e 14 dias):** título "Sua prática de inglês está parada há {dias} dias"; texto "Sua atividade continua salva. Retome de onde parou."; botão "Retomar prática".

**Rodapé:** "Prefere receber pelo WhatsApp? Cadastre seu número em Lembrete de prática, no menu da sua conta. Lá também dá pra mudar o horário ou desativar o lembrete."

### Resposta universal no WhatsApp

O WhatsApp não é superfície de prática nem de comandos. Qualquer mensagem recebida, de qualquer tipo, incluindo o toque nos botões acima, um "Oi" solto ou um comando, recebe a mesma resposta:

> Pratique inglês todo dia, no seu ritmo. Acesse por aqui:
>
> {link}

O texto é o mesmo em todos os casos, só o link muda:

- **Número de um usuário com conta:** link de login automático (Seção 11.2), que leva direto ao app sem passar pelo formulário de telefone e código. O mesmo link é reaproveitado enquanto estiver válido, em vez de gerar um novo a cada mensagem do mesmo usuário dentro da janela de 24 horas.
- **Número sem conta, ou que não pôde ser identificado:** link fixo do app, que cai no fluxo normal de login por telefone e código, ou entra direto se o navegador já tiver sessão válida.

## 13. Relatório semanal

> **Pendente de implementação.** Recurso importante para retenção e percepção de valor, o usuário vê sua evolução real ao longo do tempo. Não existe ainda.

Quando implementado: gerado aos domingos, agrega todas as interações dos últimos 7 dias independente do status da activity.

Conteúdo planejado: materiais enviados, atividades geradas por tema, trocas totais, percentual de acerto geral, vocabulário que travou mais (top 3 a 5), evolução vs semana anterior.

---

## 14. Processamento de material

Texto solto enviado no chat nunca é interpretado como material. Só arquivo (imagem, PDF, texto em arquivo) dispara o processamento desta seção. Texto no chat tem só duas leituras possíveis: comando, ou resposta a uma pergunta de prática (ou a um passo em andamento, como a troca de nível). Arquivo de material entra só pela modal de nova atividade (Seção 15); o clipe do chat abre a modal na tela de material.

Áudio não faz mais parte do processamento de material: só imagem, PDF e texto em arquivo geram Doc. Nota de voz (áudio) serve exclusivamente para responder a uma pergunta de prática pendente (ver Seção 17). PDF e texto em arquivo são processados em memória e descartados após extração — a imagem é a exceção, ver Seção 14.1 e Seção 17.

**Cap diário: 5 atividades por usuário por dia.** O cap conta atividades criadas, não arquivos enviados: até 3 arquivos enviados juntos pela modal formam um único material e consomem uma única vaga. A modal checa o cap antes de fechar e avisa ali mesmo quando ele já foi atingido. Modal fechada antes de continuar, ou pedido barrado na validação, não consome o cap.

Após o processamento, a primeira pergunta sai sozinha logo depois da confirmação (e do resumo da atividade anterior, quando há), com a pausa normal entre mensagens e sem depender do Continuar. O mesmo vale para a primeira pergunta de uma atividade criada pelo fluxo de nova atividade. Se a primeira pergunta não sai, o usuário recebe "A primeira pergunta não saiu. Use /praticar para tentar de novo.", porque sem feedback anterior o Continuar ainda não existe. Falha ao gerar uma pergunta depois disso responde "A próxima pergunta não saiu. Use /praticar para tentar de novo.", sem prometer envio posterior.

**Origem do material:** cada material grava sua origem, `upload` ou `generated` (ver Seção 15). Material com origem `generated` grava também o objetivo, o assunto, o(s) foco(s) e o subtópico que originaram aquele conteúdo, para rastreabilidade. Material com origem `upload` não grava esses dados por enquanto.

O webhook classifica a mensagem recebida pelo type informado pelo canal antes de decidir o processamento. text, image, audio, document, button e interactive seguem o processamento normal. reaction e sticker são ignorados silenciosamente, sem gerar resposta nem entrar no pipeline de avaliação. video recebe mensagem própria informando que ainda não é suportado. Os demais tipos (location, contacts, order, system, unknown, e qualquer tipo não mapeado) recebem mensagem de comando inválido, orientando o uso de /ajuda.

### 14.1 Processamento de imagem (OCR)

Uma imagem enviada como material passa por três desfechos possíveis:

- **Texto extraído.** A imagem tem um foco textual claro (post, página de caderno, slide, documento) — o texto legível é extraído e vira o material, como antes.
- **Descrição da cena.** A imagem não tem texto predominante, mas mostra uma cena, ambiente ou objeto reconhecível — o sistema gera uma descrição rica em inglês do que aparece, detalhada o suficiente para servir de material de prática. Essa descrição alimenta o pipeline normalmente, como se fosse um texto enviado. Antes, esse caso era descartado com mensagem genérica de que não foi possível identificar texto; hoje vira conteúdo de prática.
- **Bloqueada ou ilegível.** Conteúdo impróprio (nudez, abuso, violência explícita, drogas, armas) é bloqueado com mensagem dedicada, sem gerar atividade. Imagem tecnicamente inutilizável (resolução baixa demais, sem foco identificável) recebe mensagem pedindo reenvio com melhor qualidade, também sem gerar atividade.

---

## 15. Nova atividade (modal)

Toda atividade nasce numa modal única, com três entradas: objetivos (tema escrito ou escolhido), lista própria de termos ou material do usuário. A modal substitui o antigo fluxo de captura em etapas no chat: com as opções todas visíveis de uma vez, o usuário percebe que pode escrever o que quiser, e o início da prática deixa de ser uma sequência de mensagens.

### Abertura

A modal abre pela resposta ao comando `nova atividade`, como qualquer comando do chat: digitado, pelo menu `/`, por qualquer alias, pelo botão "Criar atividade" do convite (Seção 10) ou pelo botão "Nova atividade" da sugestão de troca (Seção 6.3). O pedido fica no histórico como mensagem do usuário, e a resposta é uma mensagem de comando (Seção 19), que não aparece no chat e abre a modal direto. Assim o histórico sempre mostra quem pediu a atividade e como, sem balão repetido de resposta. A detecção é só pelo comando e seus aliases; texto livre ("quero praticar...") não abre a modal.

A modal só abre quando a resposta chega em retorno a uma mensagem enviada nesta aba. Recarregar a página, outra aba ou outro dispositivo nunca abrem a modal. O botão "+ Nova atividade" do menu lateral abre a modal direto, sem mensagem, e o clipe do composer também, na entrada Meu material: abrir e fechar a modal por eles não deixa nada no chat.

O card "Crie sua primeira atividade..." / "Crie uma atividade..." com o botão "Criar atividade" existe só nas mensagens que o sistema inicia: o fim do onboarding e a conversa aberta sem nenhuma atividade. O toque no botão envia "Criar atividade" como mensagem do usuário, que segue o caminho acima.

**Entrada e nível pela URL.** O `/app` aceita `?mode=domain|list|doc`, que abre a modal sozinha, uma vez, na entrada correspondente (Objetivos, Minha lista, Meu material), e `?level=basic|intermediate|advanced`, que pré-seleciona o nível da modal em vez do nível do perfil. Os dois são opcionais, valor inválido é ignorado sem aviso e, sem `mode`, o `domain` e o `level` só pré-selecionam quando a modal abrir por outro caminho. Sem parâmetro, a modal abre em Objetivos. Como o `domain`, são de uso único: a primeira atividade criada descarta os três da URL e da memória da página.

**Objetivo pela URL.** O `/app` aceita `?domain=` com o id de um dos 4 objetivos (`daily_life`, `travel`, `education`, `work`). Com um valor válido, a entrada Objetivo abre direto nas situações desse objetivo, pulando a lista de objetivos, por qualquer caminho de abertura (comando, botão do convite do onboarding, menu lateral); o voltar leva à lista de objetivos normalmente. Valor inválido ou desconhecido é ignorado sem aviso. O parâmetro sobrevive ao login (telefone, link do WhatsApp e Google), porque vai inteiro no `redirect_to`. É de uso único: a primeira atividade criada, por tema ou material, descarta o parâmetro da URL e da memória da página, e as próximas aberturas voltam ao padrão. Na home, os botões de começar levam o objetivo da aba do simulador que o usuário tocou; sem toque, levam para `/app` puro. Os CTAs do blog levam o objetivo da matéria.

Fechar ou cancelar a modal não gera nenhuma mensagem. A resposta visível ao pedido passa a ser o fluxo de criação ("Tudo pronto!", primeira pergunta), quando a atividade é criada. Não existe estado pendente de criação no chat.

### Estrutura da modal

Título "Nova atividade", uma linha com três botões (Objetivo, Minha lista, Meu material) e, abaixo, o corpo da entrada escolhida. Trocar de entrada troca o subtítulo e o corpo, sem perder o que foi digitado ou enviado nas outras. O botão "Criar atividade" vale para as três. O rodapé tem o **Nível** na mesma linha do botão (Básico, Intermediário, Avançado), vindo do perfil (Seção 5) e usado em avaliação, feedback e dica, em todas as entradas. O **Foco** só aparece no campo livre da entrada Objetivo, na linha do voltar, fora do rodapé: é onde está quem quer escolher um ponto de gramática; nas situações prontas, em Minha lista e em Meu material não há Foco. A entrada selecionada tem fundo preenchido; as outras, borda.

### Entrada Objetivos

Dois passos dentro da própria entrada, para não pedir escolha demais antes de o usuário saber o que quer.

- **Passo 1: objetivos.** Cinco cards, cada um com nome, uma linha de subtítulo com exemplos do que tem dentro e uma seta: os 4 objetivos (Dia a Dia e Lazer, Viagens Internacionais, Educação e Intercâmbio, Mercado de Trabalho) e "Outros assuntos". Acima deles pode vir a opção Recomendado (abaixo). Se não couber, a lista rola. Tocar num objetivo leva ao passo 2; "Outros assuntos" abre o campo livre.
- **Recomendado.** Opção acima dos cinco cards com a próxima atividade montada pelo aprendizado (Item 14, Seção 6.3). Tem uma pílula pequena e neutra "Recomendado", o assunto que será criado (o subtópico da sugestão, o recorte real; em lista e material, o nome da lista) e a linha do porquê (Seção 6.3). Sem seta, porque seta sugere que há mais para ver e leva a criar sem querer, e mais baixa que os cards de objetivo. Tocar marca a opção, e "Criar atividade" cria a partir dela com o nível do rodapé. Aparece sempre que existe sugestão não usada, sem exigência de score: quem abriu a modal já decidiu criar, então a recomendação só evita escolher no escuro, e é o único caminho de quem vai mal, que nunca alcança o card do feedback. Vale a atividade mais recente com sugestão pronta e ainda não usada: quem cria uma atividade antes de a nova ter sugestão própria segue vendo a da anterior até a nova gerar a dela.
  - **Geração:** abrir a modal na entrada Objetivo pede a sugestão em segundo plano e reserva o espaço da opção com um indicador de carregamento. Chegou, aparece; falhou, veio vazia ou demorou demais, o espaço some e fica a lista normal. A tela nunca espera por ela.
  - **Revalidação no uso:** a sugestão pode ter envelhecido (ex.: a pessoa criou na mão uma atividade do mesmo assunto). As travas (assunto já praticado, assunto repetido, foco das duas últimas) são checadas de novo ao mostrar e ao criar. Reprovou, a sugestão é dada como usada e a opção some, sem erro.
- **Passo 2: situações.** No topo, voltar com o nome do objetivo, que retorna ao passo 1. Abaixo, em área rolável, todas as situações daquele objetivo que servem para o nível do rodapé, na ordem do arquivo, da mais fácil para a mais difícil, sem sorteio. Tocar numa situação a marca; trocar de objetivo limpa a marca, e trocar o nível para um em que a situação não aparece também. A situação marcada é o assunto da geração, e o objetivo é o do passo 1. Nada é gravado sobre quais situações já apareceram.
- **Campo livre**, até 200 caracteres. No topo, o mesmo voltar do passo 2, com "Outros assuntos" no lugar do nome do objetivo, e à direita dele o **Foco** (até 3, do catálogo de foco linguístico, agrupado por seção; sem escolha, a prática usa o vocabulário e as estruturas naturais da situação). Texto trazido por comando (prefill) abre direto no campo livre. Sem objetivo escolhido antes, o objetivo vem do texto.
- "Criar atividade" só habilita com uma situação marcada no passo 2 ou texto no campo livre.

**Situações.** Lista fixa no repositório, sem banco. Cada situação tem o objetivo, os níveis em que aparece (de um a três) e o texto em português, curto para caber numa linha no celular. A mesma cena vale para mais de um nível quando só muda a exigência (ex.: "Conduzir uma reunião e manter o rumo da conversa" aparece no intermediário e no avançado, nunca no básico). Cada combinação de objetivo e nível tem no mínimo 10 situações.

### Entrada Minha lista

Campo de texto com um termo por linha, em inglês ou em português. O significado é opcional, no formato `invoice - cobrança`; só o hífen cercado de espaços separa termo e significado, então `check-in` continua sendo um termo. Linhas vazias e repetidas são ignoradas. Contador abaixo do campo: "N de 50 itens", com "(mínimo 5)" enquanto N for menor que 5.

**Validação da lista.** A lista é digitada sem supervisão, então passa por uma chamada de LLM (`list-validation.md`) antes de virar conteúdo, por linha:

- Linha toda em português: gera o termo em inglês.
- Linha toda em inglês: gera o significado em português.
- Significado informado pelo usuário: usado como veio, nunca substituído.
- Texto corrido ou frase longa em vez de termo: não entra.
- Linha sem sentido, fora de contexto de estudo de idioma ou com conteúdo proibido: descartada, com motivo curto.

Ao tocar em "Criar atividade", a modal mostra o que entrou e o que não entrou (com o motivo), e só a confirmação cria a atividade. Nada é gravado antes disso. Se entrarem menos de 5 itens, a criação fica bloqueada e o usuário volta a editar. Itens repetidos pelo termo contam uma vez.

**Atividade de lista.** Nasce com `Doc.source = list`, o texto digitado preservado em `raw` item a item, e `questionLimit` igual ao número de itens ativos (sem o teto de 25 das atividades geradas, até 50). Na avaliação, vale a regra do conteúdo enviado: só as chaves de resposta e suas variações de grafia, flexão, artigo e contração (Seção 6). Cada item tem `Question`, histórico de revisão e de respostas, então **não existe excluir item**; item fora da rotação fica marcado como inativo (`isActive: false` no item), preservando o histórico, e deixa de ser sorteado e de contar no limite. Hoje não há tela para desativar.

### Adicionar termos durante a prática

Só para atividade com `Doc.source = list`. O botão "Adicionar termos" fica na barra lateral, abaixo da atividade atual e acima do "Praticar". Abre a mesma caixa de texto da Minha lista, com os itens já cadastrados à vista, e passa pela mesma validação. Regras:

- No máximo 20 termos por adição e 50 itens no total da atividade (inativos contam). Ao atingir o teto, a caixa orienta a criar outra atividade e oferece o atalho.
- Termo que já está na lista é descartado com o motivo "Já está na lista".
- O limite de perguntas da atividade sobe pelo número de termos adicionados, para a atividade não terminar antes de usá-los. Se a primeira rodada já tinha terminado, ela reabre e os termos novos são perguntados primeiro.

### Validação dentro da modal

Ao continuar, a validação acontece na própria modal, antes de fechar. Erro de validação nunca vai para o chat.

1. **Acesso e cap**: plano ativo, cap diário (Seção 14) e nenhuma outra criação em andamento.
2. **Pedido** (uma chamada de LLM): conteúdo proibido (pornografia, sexualização, qualquer conteúdo sexual envolvendo criança ou adolescente, drogas, armas, violência, discurso de ódio, xenofobia, racismo ou equivalente), informação suficiente para gerar uma atividade e extração de objetivo, assunto, nível e foco do texto. Conteúdo proibido recebe aviso curto e genérico, sem revelar o motivo. Falta de informação mostra o que falta e 2 ou 3 exemplos clicáveis que completam o texto.
3. **Situação pronta escolhida** pula a chamada do passo 2, porque já carrega objetivo e assunto.

### Coerência entre texto e controles

Sem bloquear nem perguntar ao usuário:

- Foco escrito no texto e nada selecionado: usa o do texto.
- Focos selecionados mais os escritos passando de 3: os selecionados primeiro, completando com os do texto até 3.
- Nível explícito no texto diferente do selecionado: o do texto vale para esta atividade; o perfil fica com o selecionado.
- Objetivo: o que o texto indica; sem indicação, o escolhido no passo 1.

A mensagem "Tudo pronto!" no chat traz a imagem fixa do objetivo, a frase fixa do objetivo, e objetivo, assunto e foco aplicados. Não cita nível nem a primeira pergunta. Frases e imagens são uma por objetivo, sem LLM, iguais às do simulador da home. Os avisos de limite diário de atividades continuam no fim da legenda. No WhatsApp vai só o texto. Material enviado não tem objetivo, então a mensagem é "Tudo pronto!" com o nível, sem imagem e sem frase.

### Depois de validar

A modal fecha e o chat segue com o fluxo de sempre: indicador de digitando durante a geração, "Tudo pronto!" com o que foi aplicado, resumo da atividade anterior (Seção 1) e primeira pergunta. Falha na geração aparece no chat com o botão "Tentar de novo". O toque vai pelo chat como mensagem do usuário e repete a geração com o mesmo pedido, sem reabrir a modal; sem pedido guardado, a resposta é a mesma do comando `nova atividade` (abre a modal). Com o cap diário atingido ou outra criação em andamento, a resposta avisa no chat.

### Entrada Meu material

Envio de até 3 arquivos (imagem, PDF, TXT ou MD) e nível no rodapé. A copy não fala em arrastar arquivo, porque no celular isso não existe. Não há campo de colar texto. Cada arquivo é lido ao ser adicionado e erros aparecem no próprio arquivo: imagem bloqueada ou ilegível (Seção 14.1), arquivo sem conteúdo, formato não aceito ou acima do tamanho máximo. Ao continuar, a modal checa o cap e o mínimo de conteúdo; validou, fecha, os arquivos aparecem no chat e o processamento é acompanhado ali (Seção 14), incluindo a recusa de conteúdo proibido pela extração, que roda depois.

### Geração de conteúdo

Depois que a modal fecha, duas chamadas de LLM em sequência:

1. **Subtópicos.** Revalida o assunto contra conteúdo proibido e gera 5 subtópicos, recortes específicos dentro do assunto.
2. **Geração.** O sistema sorteia um dos 5 subtópicos, excluindo o último usado por aquele usuário na geração mais recente com o mesmo objetivo e assunto, e gera 25 itens de vocabulário ancorados nesse subtópico e filtrados pelos focos resolvidos (quantidade de config, sujeita a revisão), no mesmo formato de lista do processamento de material (Seção 3). O sorteio é interno; na prática, repetir o mesmo assunto não repete o vocabulário.

Objetivo, assunto, foco e subtópico ficam gravados separados no material gerado, para rastreabilidade (Seção 14).

### Catálogo de foco linguístico

Foco é escolhido de um catálogo fixo de aspectos da língua: vocabulário geral, classes de palavra (substantivos, adjetivos), tempos verbais, conectores, phrasal verbs, estruturas gramaticais, entre outros. O catálogo vale para os três níveis, sem restrição por nível. Uma atividade combina até 3 focos. Novo item só entra no catálogo por decisão deliberada.

### Sem compartilhamento entre usuários

Conteúdo gerado é individual: sem pool compartilhado entre usuários, sem versionamento. O custo de geração escala por usuário e por troca de atividade. Sem revisão humana prévia; a moderação na modal e na geração reduz risco, mas não substitui auditoria amostral do conteúdo já entregue.

### Criação da atividade

Atividade criada pela modal segue as mesmas regras de transição e visibilidade da Seção 1 (arquiva ou cancela conforme a anterior teve resposta) e conta para o mesmo cap diário de 5 atividades (Seção 14). A atividade anterior só é arquivada depois que o novo conteúdo existe: falha na geração mantém a atividade atual. Na troca, toda atividade ainda aberta (ativa ou pausada) é arquivada ou cancelada, nunca sobra mais de uma ativa.

---

## 16. Princípios de produto

- Produto focado em inglês. A arquitetura suporta expansão para outros idiomas e matérias, mas expansão só após validação e churn controlado.
- Janela de 24h do WhatsApp é regra de ouro. Mais de 85% das mensagens devem ser enviadas dentro dela.
- A prática acontece na superfície web própria (`/app`), não dentro do chat do WhatsApp (Seção 19). WhatsApp segue como canal de aquisição, autenticação (código e login automático, Seções 10 e 11.2) e notificação — onboarding, lembrete diário e reengajamento (Seção 12) e confirmação da assinatura na primeira cobrança (Seção 11.1) — levando o usuário de volta ao app, não como superfície de prática em si.
- Nenhuma mensagem do sistema deve terminar com pergunta quando a resposta esperada é a de uma pergunta de prática pendente.
- Copy pode mencionar "IA" como qualificador funcional (o que o produto faz), nunca como identidade declarada em primeira pessoa ("eu sou uma IA", "sou um bot"). "Bot" e "agente" seguem fora de uso em qualquer copy. Personificação em primeira pessoa continua proibida independente de menção à IA, essa é regra separada e já coberta acima. Uso hoje: mensagem 2 do onboarding, bio Instagram, bio WhatsApp Business, texto do hero e SEO da home.
- Posicionamento de complemento: o produto trabalha junto do professor, não disputa o lugar dele. Aluno de escola de idiomas, de professor particular e autodidata cabem todos.
- **Linguagem de percurso é permitida desde dez/2026, com a trilha guiada.** A regra anterior proibia qualquer copy de módulo, nível desbloqueado ou etapa concluída, inclusive no fluxo de nova atividade (Seção 15). **Essa proibição foi derrubada** e não vale mais: sem caminho visível o usuário não sabe o que fazer depois da primeira atividade, não tem confiança no amanhã, e o churn come a base antes da conversão. Passa a valer:
  - **Permitido:** dizer onde a pessoa está na trilha, o que ela já concluiu e o que vem a seguir, sempre em linguagem de uso real, derivada do can-do ("você já consegue pedir comida em inglês", "próximo: marcar uma consulta por telefone").
  - **Proibido:** jargão de curso. "Módulo", "aula", "lição", "unidade", "capítulo", "nível desbloqueado" e "curso" seguem fora de qualquer copy, porque empurram o produto para o território de quem substitui professor (Parlai, ChatClass).
  - **Proibido:** prometer prazo para chegar a um nível. O resultado é vendido por can-do, que é verificável, nunca por tempo, que queima credibilidade.
  - A atividade livre e o material próprio do usuário continuam existindo como modo alternativo, e seguem sendo o caminho reforçado nas parcerias com professor.
  - Decisão registrada no risco 2 do Product-Brief e no item 10 do Product-Backlog.
- Texto solto no chat nunca é interpretado como material de estudo (ver Seção 14). Só arquivo pode virar atividade, texto é sempre comando ou resposta.
- O sistema orienta ativamente o usuário sobre o que fazer, seja no primeiro contato ou sempre que algo crítico de entendimento acontecer no meio do uso. Silêncio ou resposta genérica em ponto de ambiguidade real é falha de produto, não neutralidade. Onde já aplicado: mensagem que orienta o uso de um comando usa imperativo direto ("Use *praticar* para..."), nunca fraseado condicional ("se quiser", "quando quiser"), porque fraseado condicional convida resposta em linguagem natural que o sistema não reconhece como comando.
- **Exceção registrada, sem virar precedente:** a nota abaixo do campo de detalhes do dislike (Seção 8.6), "A IA pode cometer erros. Seu feedback ajuda a melhorar as próximas perguntas.", usa linguagem de IA de forma consciente, para explicar por que o aviso existe. Não vale como modelo para outra copy.
- **O sistema nunca se personifica.** Copy não usa framing de agente em primeira pessoa ("eu vou avaliar seu material", "eu te ajudo", "eu aviso"), nem trata o produto como personagem com vontade própria. Mensagens descrevem o que acontece, não o que "eu" faço. Essa regra já existia em relação a "eu paro", "eu pauso" no contexto de comandos, passa a cobrir qualquer construção de primeira pessoa em qualquer mensagem do sistema, não só as ligadas a comandos.
- **Verbo padrão para envio de conteúdo é "enviar", não "mandar".** "Mandar" é registro mais informal e não é usado em nenhuma copy do produto. Vale para qualquer mensagem do sistema, onboarding, comandos ou fallback.
- Emoji só é usado em mensagens formatadas diretamente no código, nunca em texto gerado por LLM (feedback de avaliação, resumo de atividade quando tiver componente gerado, qualquer resposta que passe por geração de texto livre). Dentro das mensagens de código, emoji é estratégico, não decorativo, cada um carrega um significado fixo e reconhecível. Vocabulário atual: 📘 início de atividade ou seção, 📊 resumo numérico, ⚠️ limite, bloqueio ou pergunta em aberto, ✅ fechamento positivo (revisão em dia, assinatura confirmada, material recebido), ✅/⚠️/❌ abertura do feedback (certo, parcial, errado), 💡 dica de avaliação, 👋 boas-vindas do onboarding, ⏳ fim do teste grátis, 🔒 acesso encerrado. Novo emoji só entra no vocabulário quando resolve ambiguidade real de leitura rápida, não para variar visual ou suavizar tom. Isso não quer dizer que é rigorosamente proibido, só não pode ser usado como identidade de comunicação principal do produto. Marcações como acima são bem vindos quando realmente agregarem uma melhor leitura, também pra evitar só um monte de texto corrido.
- **Convenção de exibição de comando.** Comando mencionado em qualquer mensagem do sistema aparece em monoespaçado, para garantir contraste visual independente de tema claro ou escuro do canal, o que negrito isolado não garante. Comando de ação espontânea do usuário (`ajuda`, `praticar`, `nova atividade`, `cancelar` fora de fluxo de confirmação) é exibido com prefixo `/`. Comando de confirmação dentro de um estado que o sistema abriu (`sim`, `não`, `cancelar` dentro do fluxo de nova atividade) é exibido sem prefixo. Entrada do usuário aceita o comando com ou sem prefixo, independente de como foi exibido, o prefixo não é sintaxe obrigatória.

---

## 17. Mídia armazenada

Nem toda mídia é descartada após uso. PDF e texto em arquivo continuam sendo processados em memória e descartados após extração (Seção 14). As exceções armazenadas:

- **Áudio de feedback**, gerado pelo sistema (Seção 6.1). AAC em MP4 (m4a) é o formato de geração, com a duração exata no cabeçalho: o Ogg/Opus pulava trecho perto do fim no Safari do iOS. Quando o provedor reserva gera, o áudio sai em MP3. Os Ogg/Opus e MP3 já gravados continuam tocando, sem migração. No WhatsApp o áudio chega como arquivo de áudio, não como nota de voz (que só aceita Ogg/Opus).
- **Áudio de resposta**: o áudio gravado pelo usuário (Seção 2, Resposta por voz) é armazenado como mídia da própria mensagem, com a transcrição e a duração, e aparece na conversa no mesmo player dos demais áudios. Quando responde uma pergunta pendente, a pergunta referencia o mesmo registro e ele entra no cálculo da nota (Seção 6.3). Ogg/Opus é o formato preferido; o navegador que só grava AAC (Safari antes do 18.4) gera m4a, sem conversão.
- **Imagem original de OCR**: a imagem enviada como material é armazenada junto com o texto (ou descrição) extraído dela (Seção 14.1), independente do desfecho ser texto, descrição, bloqueio ou imagem ilegível.
- **Charts de resumo**: as imagens de pentágono (Seção 1) e gauge (Seção 2) geradas junto dos resumos. Cada atividade referencia os seus: um chart de conclusão (pentágono) e um de rodada (gauge).
- **Imagem de pergunta**: a imagem gerada para o reconhecimento por imagem e para a transcrição de imagem (Seção 4), guardada com a descrição da cena que a originou.
- **Áudio de pergunta**: o áudio da frase das perguntas de escuta (Seção 4), no mesmo formato do áudio de feedback, guardado com a frase que o originou. Gerado uma única vez por pergunta e reaproveitado sempre que ela volta.

**Organização do armazenamento:** toda mídia nova é salva em `<pasta>/<id da mídia>`, com uma pasta por tipo e o nome do arquivo igual ao identificador do próprio registro de mídia: `feedback-audio` (áudio de feedback), `question-audio` (áudio de pergunta), `answer-audio` (áudio de resposta), `ocr-image` (imagem original de OCR), `question-image` (imagem de pergunta) e `chart` (pentágono e gauge). Mídia ligada a uma entidade (pergunta, atividade) é referenciada por ela diretamente, nunca localizada pelo caminho do arquivo. Mídias gravadas antes dessa convenção permanecem nas pastas antigas (`feedback/`, `answer/`, `ocr/`, `charts/...`), sem migração.

Em todos os casos, o conteúdo de origem (texto do feedback falado, transcrição da resposta em áudio, transcrição ou descrição da imagem, descrição da cena da imagem de pergunta) é guardado junto ao arquivo, servindo de auditoria do que foi de fato produzido ou extraído, e permitindo reenvio em texto sem necessidade de gerar áudio novo, caso necessário no futuro.

O áudio de feedback armazenado é reaproveitado quando a mesma pergunta volta, seja por revisão espaçada (Seção 7) ou por reenvio dentro da sessão intensiva, e a nova avaliação gera a mesma frase de demonstração (`feedback_text`) já persistida para aquela pergunta (Seção 6.1) — nesse caso não gera áudio de novo. Regeneração ocorre quando a frase de demonstração muda entre uma resposta e outra, mesmo pra mesma pergunta, ou quando o áudio original não existe mais no armazenamento.

**Remoção suspensa.** Hoje nenhuma mídia é removida: áudio e imagem passaram a compor as próprias perguntas (imagem dos formatos de imagem, áudio das perguntas de escuta, Seção 4) e são reaproveitados na revisão, então apagá-los quebraria perguntas ainda em uso. O processo de remoção continua existindo, mas está inativo por decisão estratégica (ver Technical-Decisions, "Limpeza de mídia pausada"). As regras abaixo ficam como referência para quando for reativado.

Áudio associado a uma pergunta (áudio de feedback, áudio de resposta) é removido do armazenamento (não o registro em si, que permanece como histórico) quando a atividade correspondente está `archived` ou `cancelled` há mais de 30 dias. Atividade `active` nunca tem mídia removida, independente de quanto tempo estiver parada. Imagens (original de OCR, charts de resumo e imagem de pergunta) são removidas após 90 dias, contados a partir do próprio registro de mídia, sem depender de status de activity (o pentágono referencia duas atividades e o gauge é gerado no meio de uma atividade ainda `active`, então amarrar a status de activity seria ambíguo). A remoção roda automaticamente, uma vez por dia, em lotes, sem necessidade de intervenção manual.

A imagem de pergunta é reaproveitada sempre que a mesma pergunta volta (revisão espaçada, reexibição de pergunta pendente, sessão intensiva), e uma pergunta que já tem imagem nunca gera outra.

---

## 18. Rastreio de entrega e reprodução

Mensagens enviadas pelo sistema guardam o identificador que o canal de envio atribui a cada mensagem, permitindo cruzar com eventos de status enviados por esse canal depois (entregue, lido, reproduzido).

Cada canal (hoje: WhatsApp e a superfície web) traduz seu próprio formato de evento de status para um conjunto de valores canônico antes de persistir, para que a lógica de negócio nunca dependa do formato específico de um canal. Isso vale igualmente para qualquer canal adicionado no futuro (ver Seção 7 do Product-Brief, arquitetura multicanal).

Reprodução de mídia (ex: áudio de feedback) é um evento à parte, diferente do status de entrega geral da mensagem. A reprodução é registrada para qualquer áudio, e o ponto de escuta (Seção 6.3) usa a do áudio atual da pergunta: o dela ou, sem ele, o do feedback. O eixo Escuta usa só a do áudio de feedback. Uma mensagem pode estar entregue ou lida sem nunca ter sido reproduzida, são duas informações independentes.

A origem do evento de reprodução é responsabilidade de cada canal, pelo meio que ele tiver: o WhatsApp reporta pelo webhook de status da mensagem, a superfície web reporta por um evento do player no client enviado a um endpoint próprio autenticado. Todos convergem para o mesmo registro de reproduzido por mensagem e pergunta, que é o que a Seção 6.3 consome. O registro é idempotente: a primeira notificação de reprodução marca o evento e dispara o efeito no bônus de prática passiva, notificações seguintes para a mesma pergunta são ignoradas.

---

## 19. Mensagens formatadas e suporte a canal interativo

Toda mensagem enviada pelo sistema é representada por um `FormattedMessage`: um texto (`text`) sempre presente, e quatro camadas opcionais de apresentação: `audioMediaId`, `imageMediaId`, `templateName` e `interactive` (corpo com botões). O `text` é a representação canônica: é o que fica salvo no histórico (`Message.content`) e o que qualquer canal sem suporte às camadas opcionais usa para enviar.

`imageMediaId` difere do `audioMediaId`: a imagem e o texto vão juntos, na mesma mensagem, com o `text` como legenda (caption) da imagem, não como mensagem separada. Se a geração da imagem falhar, cai para o `text` puro sem `imageMediaId` (mesmo princípio do áudio, Seção 6.1).

Cada canal decide sozinho, ao enviar, o que fazer com as camadas opcionais. Hoje:

- **WhatsApp**: usa `imageMediaId` se presente (envia a imagem com o `text` como caption); senão `audioMediaId` se presente (envia o áudio); senão `templateName` se presente (envia via template aprovado da Meta, necessário fora da janela de 24h); senão `interactive` se presente (envia com botões); senão `text` puro.
- **Superfície web** (`/app`): usa `imageMediaId` se presente, renderizando a imagem com o `text` como legenda e permitindo abrir a imagem em tela cheia com zoom ao clicar (pentágono e gauge, Seções 1 e 2); usa `audioMediaId` com `<audio>` nativo do navegador (AAC/MP4, ver Seção 17), com decoder próprio no client só para os Ogg/Opus antigos quando o navegador não reproduz Ogg nativamente. Sem geração de mídia duplicada por canal.

Na pergunta de escuta (Seção 4), o `text` é só a instrução e o `audioMediaId` é o áudio da pergunta. Na web, a instrução fica no cabeçalho de formato e o card mostra só o cabeçalho e o player, sem "Ver tradução" e sem texto abaixo do player. Pergunta de escuta anterior ao cabeçalho mostra a instrução em cima, um divisor e o player. O WhatsApp envia só o áudio (o canal não entrega prática hoje).

**Card da pergunta (web).** Só a mensagem de pergunta ganha um cabeçalho de formato dentro do card, acima do conteúdo: ícone de linha do formato num quadrado de 32px com cantos arredondados (nunca círculo) e fundo azul leve e transparente (o mesmo tamanho e fundo para todos, a diferença é só o ícone; recall e recall invertido usam o mesmo ícone de idioma e a direção fica no rótulo) e o rótulo. A linha de apoio só aparece onde diz algo que a pergunta não diz: reconhecimento de imagem ("Escolha uma opção"), transcrição de imagem ("Responda em inglês") e os dois formatos de escuta, onde é obrigatória porque o card não tem mais enunciado; nos demais o cabeçalho é de uma linha, com o rótulo na cor secundária (a mesma da linha de apoio) para pesar menos que a pergunta. Nos formatos com imagem, a imagem vem logo abaixo do cabeçalho, na largura inteira do card, seguida do enunciado. O enunciado da pergunta é maior que o texto das demais mensagens. Feedback, dica, avisos, resumos e mensagens de comando ficam sem cabeçalho: é o contraste que marca onde a pergunta começa.

O cabeçalho é só apresentação da web: o `text` canônico continua completo, com o enunciado determinístico e o prefixo "Complete:" (Seção 4). A mensagem salva também a pergunta sem esse trecho, e é ela que a web desenha abaixo do cabeçalho; mensagem sem esse campo desenha o `text` completo. O formato vai salvo na própria mensagem no envio; pergunta anterior a essa regra fica sem cabeçalho e com o `text` completo (sem backfill). O horário fica no rodapé de toda mensagem, pequeno e em cor secundária (no áudio, na linha do player); nas mensagens com lista de opções vem depois da última opção, alinhado à direita. O WhatsApp não muda.

**Composer da web.** Tocar no play, no pause ou na barra de progresso de um áudio não tira o foco do campo de resposta: com o teclado aberto, ele continua aberto, para o usuário ouvir a pergunta quantas vezes quiser enquanto escreve. Tocar em qualquer outro lugar fecha o teclado. O campo cresce com o texto até 4 linhas e, passando disso, rola por dentro; depois do envio volta a uma linha. Nada da conversa fica escondido atrás dele ou do botão "ir para o final".

**Rolagem do chat (web).** Uma única chave de auto scroll, ligada por padrão, decide se mensagem nova rola a conversa até o fim:

- Mensagens de estudo são pergunta, feedback (texto e áudio) e dica: mensagem do sistema com `intent` `practice_question`, `practice_feedback` ou `eval_tip` e com `questionId`. Avisos, respostas a comandos e mensagens do usuário não são de estudo.
- Chave ligada: toda mensagem nova rola até o fim.
- Mensagem de estudo que chega quando a última mensagem do chat não era de estudo rola até o fim (a mensagem inteira visível, com o espaço do digitando abaixo) e desliga a chave. Se a mensagem for maior que a área visível, a rolagem para com o topo dela logo abaixo do topo da lista, para ler de cima para baixo. A mensagem nasce no lugar, só com fade, e a rolagem anima em velocidade média (cerca de 0,3 a 0,55 s), sem salto. Pergunta de estudo sempre conta como início de bloco, mesmo logo após um feedback (caso do Continuar).
- Feedback que será seguido de áudio já rola deixando, entre ele e o espaço do digitando, um espaço vazio do tamanho do card de áudio. O áudio entra nesse espaço e o Continuar no lugar do digitando, sem mover a tela, para não interromper a leitura; quem estava no fim continua no fim. O espaço vale só enquanto o feedback é a última mensagem e some quando o áudio chega. A dica não tem espaço reservado: entra abaixo sem rolar. Feedback sem áudio não reserva nada, nem o histórico recarregado, nem quando o usuário subiu o chat.
- Chave desligada: mensagem nova do sistema não rola. Se ficar fora da tela, aparece o botão "ir para o final" com a bolinha azul.
- O usuário enviar qualquer mensagem (resposta, comando, opção) religa a chave e rola até o fim.
- Se o usuário rolou para cima, nada rola sozinho, nem com a chave ligada; só aparece o botão.
- O botão aparece só quando há mensagem fora da tela abaixo e some quando o usuário chega ao fim.
- O "digitando" nunca rola a conversa. Ele vive num espaço fixo no fim da lista, o mesmo onde ficam o Continuar e a avaliação (um some e o outro aparece no mesmo lugar), que continua lá vazio quando ninguém está digitando, para a altura da conversa não mudar.
- Mensagem já nasce com a altura final: imagem com a proporção conhecida antes de aparecer e player de áudio com altura fixa enquanto carrega.

`imageMediaId` e `interactive` podem vir juntos na mesma mensagem (hoje: pergunta de reconhecimento por imagem, Seção 4, com um botão por opção). A transcrição de imagem usa só `imageMediaId`, com a pergunta como legenda e resposta livre (digitada ou por voz). A superfície web mostra a imagem, o texto como legenda e as opções como botões. O WhatsApp segue a prioridade acima: envia a imagem com o `text` como legenda e acrescenta as opções numeradas à legenda no envio, sem botões.

**Listas de opções.** Toda mensagem com lista de opções (`choice` e `image_recognition`) segue o mesmo padrão: o `text` leva só o enunciado, neutro de canal, sem opções numeradas nem instrução de responder por número; as opções vivem no `interactive`, que é persistido com a lista completa; cada canal monta a apresentação a partir dele. A web renderiza a lista a partir do `interactive`, inclusive ao recarregar: cada opção mostra o seu número (a partir de 1, a mesma numeração que a resposta digitada aceita e que o WhatsApp usa), só com contorno, para o card da pergunta ser o único bloco sólido; a opção escolhida destaca o número. O WhatsApp pode acrescentar as opções numeradas ao texto no envio. O que é salvo no histórico é o `text` canônico, não o texto montado pelo canal.

**Mensagem de comando.** Além das mensagens com texto, o sistema envia mensagens de comando: instruções para a interface que nunca aparecem como balão. Cada uma tem uma ação e dados opcionais (hoje: "abrir a modal de nova atividade", Seção 15, com um texto pré-preenchido opcional ainda não usado; "abrir a modal de suporte", Seção 9.1; "abrir a modal de nível", Seção 5). Ficam salvas no histórico como as demais, para manter o registro de pergunta e resposta, mas a interface só executa a que chega ao vivo em resposta a uma mensagem enviada naquela aba, uma única vez. Histórico carregado, outra aba, outro dispositivo e recarregar a página nunca executam um comando. Canal sem interface para executar o comando o ignora. Uma ação nova entra sem mudar o formato.

Um canal novo pode nascer só com suporte a `text` e ganhar as camadas opcionais depois, sem quebrar nada que já existe (ver Seção 7 do Product-Brief, arquitetura multicanal).

Dentro de `interactive`, um botão pode ser de dois tipos: ação (resposta rápida nativa do canal, ex: "Nova atividade") ou link (abre uma URL, ex: link do bloqueio de acesso para a página de planos ou o portal de pagamento, Seção 11.1). Link do próprio app navega na mesma aba; link externo abre em nova aba. Mensagem com botão de link sempre inclui a mesma URL também no `text` puro, como fallback para quem recebe só a camada canônica.

`Message.templateName` e `Message.interactive` são persistidos junto do envio (colunas nullable, preenchidas só quando aplicável), como registro de auditoria do que foi de fato enviado ao usuário, não só o texto equivalente. O `interactive` em produção cobre hoje quatro casos: a sugestão de troca de atividade (Seção 6.3), botão de ação "Nova atividade" e, fora do modo intensivo, "Continuar"; o link de pagamento do bloqueio de acesso (Seção 11.1), botão de link que abre a página de planos ou o portal de pagamento e aparece como link clicável dentro do próprio texto em qualquer canal sem suporte a botão; os botões "Criar atividade" (convite do sistema) e "Tentar de novo" da criação de atividade (Seção 15); e as perguntas `choice` e de reconhecimento por imagem (Seção 4), com um botão por opção.

Nas listas de opções, o `interactive` guarda também o estado da seleção: `disabled` (todas as opções travadas) e `selectedId` (id da opção escolhida, destacada). Ausentes, a lista está pendente. Quem grava é a avaliação da resposta (`choice` e `image_recognition`), na mensagem mais recente e ainda livre daquela pergunta; a opção vem do botão clicado, senão do número ou do texto digitado, e sem correspondência grava só `disabled`. Cards de nível do antigo fluxo no chat continuam no histórico, sempre travados.

Comandos e respostas barradas (limite, supressão) não alteram a mensagem; a gravação só acontece depois que a mensagem é aceita para processamento. A superfície web antecipa localmente a seleção no clique e volta ao pendente se o envio falhar ou se o servidor não avaliar a mensagem como resposta. Mensagens anteriores a essa regra ficam sem estado (sem backfill).

**Indicador de digitando.** O servidor é a única fonte de quando o "digitando" aparece; o cliente não deduz nada a partir do histórico. Assim como as camadas opcionais acima, cada canal decide como mostrar o aviso:

- **Superfície web**: o indicador acende ao receber o aviso de início do servidor pelo canal em tempo real da conversa.
- **WhatsApp**: indicador nativo, que só existe ligado a uma mensagem recebida do usuário (e marca essa mensagem como lida). Envios iniciados pelo sistema, sem mensagem do usuário por trás (lembrete, processamento de material em fila, cadência), não mostram indicador nesse canal.

Quando aparece:

- Logo antes de qualquer preparo de duração incerta: avaliação da resposta (incluindo o áudio de feedback que vem junto), geração da próxima pergunta (incluindo a imagem), subtópicos e geração do conteúdo depois da modal de nova atividade (Seção 15), processamento de material (Seção 14), resumo de conclusão da rodada (Seção 2) e resumo ao retomar uma atividade (Seção 1). Quando o preparo tem várias etapas lentas (pergunta com imagem, e o novo formato quando a imagem falha), o aviso é renovado antes de cada etapa, para o indicador não sumir no meio.
- Nos segundos finais de uma pausa deliberada entre duas mensagens da mesma sequência (ex: entre o feedback e o áudio, entre a dica e a próxima pergunta, depois de `praticar`, entre um cancelamento e a orientação que vem em seguida). Mensagens de uma mesma sequência nunca saem coladas, sempre com pausa entre elas. Pausas curtas saem em silêncio, como as do onboarding, sem indicador, para ele não piscar na tela. A antecedência e o limiar mínimo da pausa são parâmetros de configuração, como os próprios intervalos, e podem ser ajustados sem atualizar este documento.

Quando some, o que vier primeiro:

- chega a próxima mensagem do sistema;
- o servidor avisa o fim, o que só acontece quando o processamento de uma mensagem do usuário termina sem enviar nada (erro no meio ou caminho que não responde);
- 25 segundos sem nenhum sinal, como rede de segurança contra aviso perdido ou canal caído (mesmo limite do indicador nativo do WhatsApp).

Não existe aviso periódico para manter o indicador aceso em preparos longos: passado o limite, ele some e a mensagem aparece quando chegar. Mensagem perdida no canal em tempo real continua coberta pela reconexão com recuperação de mensagens, sem consulta periódica extra.
