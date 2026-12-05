# Fluizer - Product Brief

> Documento vivo - base de decisão para produto e negócio.
> Versão 15 - Agosto 2026
> Regras de negócio e produto em Product-Rules.md

---

## 1. O que é

**Um agente de prática de inglês que mantém seu estudo ativo o dia inteiro, no seu ritmo.**

Você conta o que quer praticar, ou envia o material da sua aula - texto, imagem ou PDF - e recebe perguntas sobre aquilo ao longo do dia, na superfície de prática própria (`/app`). WhatsApp avisa quando há pergunta pendente e serve de canal de login automático, mas a prática em si acontece no app. Responde de cabeça, sem consultar. O sistema avalia, dá feedback e registra o que você acertou e errou.

Aula tem 30 minutos. Sua prática tem o dia inteiro.

### Para quem é

Para quem estuda inglês e perde o conteúdo no resto da rotina. Aluno de escola de idiomas, professor particular, autodidata - qualquer pessoa que aprende em sessão e esquece no espaço entre uma aula e outra.

### O que resolve

Vocabulário novo não fixa sem repetição contextual. Você estuda 30 minutos, depois é português o dia inteiro. Flashcard exige disciplina e sessão dedicada. Tutor de IA conversa sobre cenários genéricos, não sobre o material da sua aula.

Fluizer mantém sua prática ativa no canal onde você já vive, com o material que você já está estudando, ou com um tema à sua escolha quando não há material formal em mãos.

---

## 2. Pitch

**Tagline:**
> Sua aula de inglês tem 30 minutos. Sua prática tem o dia inteiro.

**Subtítulo:**
> Mande o material da sua aula. Pratique o vocabulário o dia todo, no seu ritmo.

**Diferencial em uma frase:**
> Seu estudo não termina quando você fecha o caderno.

**Para o professor:**
> Seu aluno estuda 1h por semana com você. Os outros 6 dias e 23 horas, ele esquece. Com o Fluizer, ele pratica todo dia em cima do material que você passou.

---

## 3. O problema

Aluno tem aula de inglês, aprende vocabulário novo, volta pra rotina em português. Na aula seguinte, esqueceu metade. O gargalo não é falta de conteúdo - é falta de prática entre as aulas.

As ferramentas existentes não resolvem isso:

- **Flashcard (Anki, Quizlet)** - exige montar deck, abrir app, manter disciplina. Maioria desiste.
- **Tutor de IA (Parlai, Zaplingo, ChatClass)** - conversa sobre cenários pré-definidos, não sobre o material do aluno.
- **Curso online** - mais conteúdo, não mais prática do que já foi visto.

A interseção "prática contextual contínua, ancorada no material do aluno, dentro do canal onde ele já vive" não existe. Esse é o produto.

---

## 4. Como funciona

1. Usuário conta o que quer praticar, ou envia o material da aula - texto, imagem ou PDF.
2. Sistema extrai o vocabulário do material (ou gera o conteúdo a partir do tema informado), detecta o nível e gera perguntas de prática.
3. O usuário pratica no app, no próprio ritmo. Uma vez por dia, no horário que escolheu, o WhatsApp lembra que a prática está disponível (e quantas revisões estão pendentes, se houver). Quem fica parado recebe um último aviso em 7 e em 14 dias, e depois disso nada automático.
4. Sistema avalia a resposta, dá feedback natural e registra acerto/erro.
5. Perguntas que travaram voltam com prioridade, calculadas por repetição espaçada.
6. Ao trocar de atividade, o usuário recebe um resumo da atividade anterior: tempo, perguntas respondidas, acertos e erros.
7. Domingo, o usuário recebe a evolução da semana - % de acerto, vocabulário que travou, evolução vs semana anterior.

### Nível e idioma das perguntas

O nível fica no perfil do usuário, escolhido na própria modal de nova atividade (Básico quando ainda não há nenhum), e tem prioridade sobre o nível do material.

- Básico: pergunta em português, termo em inglês
- Intermediário: misto PT/EN natural
- Avançado: majoritariamente em inglês

### Formatos de pergunta

Todo material vira uma lista de vocabulário estruturada: cada item tem o termo em inglês, o significado em português, as outras formas e traduções que valem como a mesma resposta e, quando o termo é ambíguo, uma pista de sentido. As respostas aceitas são definidas uma vez, no conteúdo, para o mesmo item não ser avaliado de jeitos diferentes em rodadas diferentes; cada item vira no máximo uma pergunta na rodada, sem repetição. A prática varia automaticamente entre 8 formatos: gap fill, recall, recall invertido, múltipla escolha, reconhecimento por imagem, transcrição de imagem, transcrição de áudio e tradução de áudio (escuta ativa). O formato cenário está desativado no sorteio desde 03/12/2026, remoção definitiva no item 11 do Product-Backlog.md.

### Repetição espaçada

O sistema usa SM-2 adaptado para priorizar revisões. Após a primeira exposição completa, perguntas que travaram voltam primeiro. Perguntas dominadas ganham espaço crescente entre revisões, até o teto de 3 dias - ajustado ao ciclo real de troca de material do produto.

A sessão intensiva acelera a exposição sem interferir no algoritmo. O SM-2 opera sobre revisões de dias distintos, não sobre repetições do mesmo dia. Quem pratica mais rápido chega mais cedo na revisão espaçada.

### Modo sessão (praticar)

Usuário pode iniciar sessão ativa - perguntas chegam uma após a outra. Depois de cada feedback, o usuário toca em Continuar para receber a próxima, no próprio ritmo, sem pressão para seguir sem absorver o feedback. Sessão dura 15 minutos de inatividade. Com a cadência automática de perguntas pausada, é hoje o único canal de entrega de pergunta.

Ao lado do Continuar, like e dislike avaliam a última pergunta respondida. O dislike por um problema na pergunta faz ela voltar nova na próxima revisão, sobre o mesmo conteúdo, sem perder o progresso do termo. O dislike por fácil ou difícil demais só registra a opinião.

Antes de seguir, o usuário pode tirar dúvida sobre a pergunta que acabou de responder, digitando ou pelo botão "Tirar dúvida". A explicação vem no próprio chat, presa ao feedback, sem virar nova tentativa avaliada. É a diferença mais sentida contra uma IA genérica, onde perguntar de volta é natural, e fica restrita àquela pergunta, com teto de explicações por pergunta e por dia.

### Nova atividade por tema

Toda atividade nasce numa modal única, aberta pelo botão "+ Nova atividade", pelo comando `nova atividade` ou pelo botão "Criar atividade" do onboarding. O usuário escreve o que quer praticar (até 200 caracteres) ou toca numa das 20 sugestões de cada um dos 4 objetivos (Dia a Dia e Lazer, Viagens Internacionais, Educação e Intercâmbio, Mercado de Trabalho), ajusta nível e até 3 focos, e continua. A modal modera o pedido, completa o que falta com exemplos clicáveis e só fecha quando dá para gerar a atividade; o chat recebe só o resultado: uma mensagem "Tudo pronto!" com a imagem e a frase daquele objetivo, que mostram o resultado de saber inglês, e o objetivo, assunto e foco aplicados. A mesma mensagem abre o simulador da home, em cada aba de objetivo. "Usar meu material" troca a modal para o envio de até 3 arquivos. O conteúdo é gerado individualmente para aquele usuário, e a atividade segue o mesmo ciclo de sempre a partir daí.

Ponto representa o aspecto da língua a praticar dentro do assunto escolhido, vocabulário geral, um tempo verbal, uma estrutura gramatical, entre outros, e pode combinar até 2 pontos numa mesma geração quando informado por texto livre.

Geração é individual por usuário e por troca de atividade, sem pool compartilhado nem versionamento entre usuários. Essa é uma escolha deliberada: simplifica o desenho e evita reuso indevido de conteúdo entre pessoas diferentes, ao custo de não ter economia de cache no processo de geração.

### Áudio no feedback

Após o feedback em texto de uma resposta, uma fração das interações recebe também uma versão em áudio da frase de exemplo, enviada como mensagem separada, sem a abertura de resultado. É a única camada de listening do produto hoje, prática que era ausente antes dessa camada, que combinava só leitura e escrita.

Na superfície web, o usuário pode revelar a tradução em português da frase de exemplo do áudio, tocando num toggle discreto abaixo do player.

Rollout é parcial por configuração, o que permite validar a percepção de valor do listening antes de decidir expandir a cobertura. Frequência maior de áudio é candidata natural a virar benefício de um tier superior no futuro, uma vez validada a aceitação.

### Resumo de atividade

Ao subir novo material ou concluir o fluxo de nova atividade, o usuário recebe um resumo da atividade anterior: quanto tempo durou, quantas perguntas foram respondidas, acertos e erros, e uma leitura direta do resultado. Fecha o ciclo anterior e contextualiza o novo. O resumo vem acompanhado de um gráfico (pentágono de 5 eixos comparando com a atividade anterior); na conclusão da primeira rodada, um mostrador de score. Gráficos são renderizados por template, sem custo de IA por envio.

### Onboarding

```
Olá 👋 Boas-vindas ao Fluizer.

Pratique inglês no seu ritmo, sobre o que fizer sentido pra você.

Só me conta o que quer praticar, ou envie um arquivo de texto, imagem ou PDF
com conteúdo em inglês: página de livro, post nas redes sociais ou material
de aula.

Ao longo do dia, chegam perguntas sobre o que você escolher praticar, aqui
mesmo.

Você tem 7 dias pra praticar sem custo. Use ajuda pra ver os comandos
disponíveis.
```

A sequência termina com a mensagem "Crie sua primeira atividade para começar a praticar sobre o que você quiser." e o botão "Criar atividade", que abre a modal de nova atividade.

---

## 5. Posicionamento

**Não substituímos aula. Complementamos.**

Concorrentes (Parlai, Zaplingo, ChatClass) competem com o professor - o aluno escolhe entre fazer aula ou usar tutor de IA. Eles brigam por tempo e orçamento.

Nós somos a prática entre as aulas. Aluno de Wizard, Cultura Inglesa, professor particular, autodidata - todos cabem. Professor não nos vê como ameaça; nos vê como ferramenta que melhora o resultado do aluno dele.

O founder é usuário ativo do próprio produto - estuda inglês com o Fluizer todo dia. Esse é o case real.

---

## 6. Mercado

WhatsApp no Brasil: 147 milhões de usuários ativos, 97% acessam diariamente.

Estudantes de inglês no Brasil: ~30 milhões ativos em algum nível. Disposição a pagar R$20/mês por produtividade no aprendizado é alta - o BeConfident cobra R$59,90/mês com 100k+ usuários.

Meta conservadora: 10k–50k pagantes em 24 meses focado exclusivamente em inglês.

### Expansão futura

A arquitetura suporta outros idiomas e matérias sem reescrever. Expansão só após validação e churn controlado - mesma máquina, nova campanha.

---

## 7. Concorrência

### Diretos (AI tutor no WhatsApp)

| Concorrente | Modelo | Diferença |
| ----------- | ------ | --------- |
| **Parlai** | Cenários pré-definidos, role-play | Inventam o tema; nós usamos o material do aluno |
| **Zaplingo** | Conversa de inglês, áudio | Substituto de aula; nós complementamos |
| **ChatClass** | Aulas estruturadas no WhatsApp | Curso completo; nós somos prática contextual |
| **BeConfident** | Curso completo com IA, R$59,90/mês | Substitui professor; nós complementamos qualquer fonte |

Todos competem com aula. Nós complementamos aula. Eixo diferente - e o aluno do BeConfident é exatamente nosso cliente.

### Riscos competitivos

- **Concorrente incorporar "manda seu material"** - mitigação: profundidade do histórico de acerto/erro acumulado e repetição espaçada personalizada por usuário.
- **Meta mudar política/preço de API** - mitigação: arquitetura multicanal, Telegram como segundo adaptador.
- **Grandes players** - mitigação: voo baixo. Nicho brasileiro fica na zona cega por 12–18 meses.

---

## 8. Planos e preço

Dois planos: **Trial** e **Pro**. Sem tier gratuito permanente.

### Trial - 7 dias, experiência completa

Experiência idêntica ao Pro por 7 dias. Após expirar: conta trancada até converter.

Não é teaser - é o produto inteiro por tempo limitado. Quem sente o valor no dia 1 paga. Quem não sente, não pagaria em nenhum preço.

**Trial estendido como ferramenta de campanha:**
- Padrão: 7 dias
- Campanha sazonal: 30 dias
- Beta testers / cortesia permanente: sem expiração (planExpiresAt = 2099-12-31)

### Pro - Mensal R$29,90 ou Anual R$262,80 (R$21,90/mês)

- Troca de atividade diária com até 3 materiais cada
- Prática diária com repetição espaçada
- Resumo de ciclo ao trocar de atividade
- Evolução semanal
- Texto, imagem, PDF
- Histórico permanente

Assinatura recorrente no cartão via Stripe Checkout, com renovação automática e cobrança imediata ao assinar (o trial de 7 dias continua sem cartão). O anual é o padrão na página de preço (economia de R$96 no ano). A cobrança recorrente tira do usuário a decisão de recomprar todo mês, que derrubava a retenção por esquecimento no modelo avulso anterior.

- Confirmação pelo chat só na primeira cobrança; renovações atualizam o acesso em silêncio.
- Falha de cartão é tratada pelas novas tentativas da Stripe, sem bloqueio imediato.
- Cancelamento pelo próprio usuário em "Assinatura", no menu da conta, com acesso até o fim do período pago. Cancelamento imediato (com reembolso) devolve só o que restava do trial.
- Cortesia e pagamento por fora (Pix via `suporte`) são registrados direto no usuário, sem assinatura no cartão.
- Reembolso integral em até 7 dias após cada pagamento.

---

## 9. Stack técnica

| Camada | Tecnologia |
| ------ | ---------- |
| Backend + API | Next.js (App Router, API Routes) |
| Banco de dados | Supabase (PostgreSQL) |
| Deploy | Vercel |
| Mensageria | Meta Cloud API (WhatsApp Business) |
| Transcrição de áudio | OpenAI Whisper |
| OCR / Vision | GPT-4o-mini Vision |
| Extração de conteúdo do material (doc-extraction) | GPT-4.1-mini |
| Geração de conteúdo por tema (nova atividade) | Claude Haiku 4.5 |
| Geração de perguntas | GPT-4.1-mini (testando GPT-4.1 e Claude Haiku 4.5) |
| Avaliação de respostas + feedback | GPT-4.1-mini (testando GPT-4.1 e Claude Haiku 4.5) |
| Texto-para-voz (áudio de feedback e áudio da pergunta de escuta) | OpenAI (`gpt-4o-mini-tts`, principal) e Google Cloud TTS (fallback), alternável por configuração |
| Geração de imagem (reconhecimento e transcrição de imagem) | OpenAI `gpt-image-2.5-flare`, qualidade baixa, rollout parcial habilitado por configuração |
| Charts de resumo (pentágono, gauge) | SVG por template rasterizado com `@resvg/resvg-js` (nativo, sem headless browser), fontes Inter e IBM Plex Mono embutidas no bundle |
| Armazenamento de mídia | Supabase Storage, bucket separado por ambiente, cobre áudio gerado (feedback), áudio de resposta do usuário, a imagem original enviada para OCR, os charts de resumo, as imagens geradas para as perguntas de imagem e o áudio das perguntas de escuta |
| Evolução semanal | Modelo médio em batch |
| Jobs agendados | Vercel Cron |
| Autenticação | Sessão própria em cookie assinado; login por código no WhatsApp e login com Google (OAuth, só e-mail verificado) |
| Pagamento | Stripe Checkout e Portal do Cliente (cartão), assinatura recorrente mensal ou anual com renovação automática; Pix manual via `suporte` como alternativa, registrado direto no usuário |
| Número virtual | BRDID - (11) 5306-9000 |

Arquitetura multicanal: cada canal de envio (hoje WhatsApp e a superfície web `/app`) implementa sua própria interface de envio e decide sozinho se suporta camadas extras de apresentação (botão interativo, template, áudio) além do texto puro, que é sempre a representação canônica salva no histórico. O indicador de "digitando" segue o mesmo princípio: o servidor avisa quando está preparando uma resposta e cada canal mostra do seu jeito (evento em tempo real na web, indicador nativo no WhatsApp), em vez de o cliente adivinhar pelo histórico. Um canal novo pode nascer só com suporte a texto. Detalhe do contrato em `docs/Product-Rules.md`, Seção 19.

---

## 10. Custos operacionais

Custo variável por usuário Pro ativo:

| Item | Custo/mês |
| ---- | --------- |
| WhatsApp API | R$0,80–1,20 |
| Whisper (áudios) | R$0,80–1,20 |
| Vision (imagens e PDFs) | R$0,30–0,60 |
| Extração de tópicos + geração de perguntas | R$0,40–0,70 |
| Avaliação + feedback | R$1,20–1,80 |
| Evolução semanal (batch) | R$0,30 |
| Infra (diluído) | R$0,50 |
| **Total médio** | **R$4,30–6,30** |

**Margem bruta:** 68–78%.

### Taxas da Stripe

Medidas em produção em outubro de 2026, a partir de cobranças reais:

- **Processamento de cartão:** 3,99% + R$0,39 por cobrança (R$1,26 sobre R$21,90 e R$1,58 sobre R$29,90).
- **Stripe Billing:** 0,7% sobre o volume das assinaturas, cobrado à parte e não descontado em cada pagamento. Confirmar no saldo da Stripe após as primeiras cobranças recorrentes.

| Plano | Valor | Processamento | Billing (0,7%) | Líquido | Taxa total |
| ----- | ----- | ------------- | -------------- | ------- | ---------- |
| Mensal | R$29,90 | R$1,58 | R$0,21 | ~R$28,11 | ~6,0% |
| Anual | R$262,80 | R$10,88 | R$1,84 | ~R$250,08 (~R$20,84/mês) | ~4,8% |

O anual tem taxa proporcional menor porque a parte fixa de R$0,39 incide uma vez por ano, não doze. O imposto do Simples (sobre o valor bruto) e o custo variável da tabela acima ainda saem desse líquido.

Custo de texto-para-voz do feedback (rollout parcial, ver Seção 4) ainda não tem medição real em produção. Estimativa inicial, baseada em preço de mercado dos provedores usados, fica bem abaixo dos demais itens da tabela, na casa de centavos por milhares de gerações, e é reduzida ainda mais pelo reuso do áudio já gerado por pergunta (sem regeneração em revisão espaçada). Revisar quando houver volume real desse fluxo, inclusive para decidir se maior frequência de áudio vira benefício de tier superior.

Custo de geração de imagem dos dois formatos de imagem (reconhecimento e transcrição, rollout parcial compartilhado) ainda não tem medição real em produção. Preço de tabela do modelo em qualidade baixa fica na casa de meio centavo de dólar por imagem, e a imagem é gerada uma única vez por pergunta, reaproveitada em toda reexibição e revisão. Itens sem imagem viável caem para outro formato depois da chamada de geração da pergunta, o que custa uma chamada extra de geração de pergunta nesses casos, sem gerar imagem. A tentativa que falha conta como aparição na rotação, então o formato não é tentado de novo a cada pergunta. Cada geração fica registrada em `llm_logs` e `llm_usage`; revisar quando houver volume real desse fluxo.

Custo do áudio da pergunta de escuta (rollout parcial, fração própria) ainda não tem medição real. É uma geração de texto-para-voz por pergunta, de uma frase curta, reaproveitada em toda reexibição e revisão, e essas perguntas nunca geram áudio de feedback, o que compensa parte do custo. Falha na geração cai para outro formato depois da chamada de geração da pergunta (uma chamada extra de LLM nesses casos).

Geração de conteúdo por tema (nova atividade) ainda não tem custo médio medido em produção, é individual por usuário e por troca de atividade, sem compartilhamento entre usuários. São até três chamadas de LLM por troca: validação do pedido na modal (pulada quando o usuário escolhe uma sugestão pronta sem editar), subtópicos e geração. Vale revisar essa tabela quando houver volume real desse fluxo.

---

## 11. Projeção financeira

**Meta de independência:** R$25.000 líquido/mês.

Projeção deliberadamente conservadora, revisada em outubro de 2026 com os preços e as taxas reais.

### Premissas por pagante

| Premissa | Valor | Por que é conservador |
| -------- | ----- | --------------------- |
| Mix de planos | 60% anual, 40% mensal | O anual é o padrão da página e rende menos por mês |
| Receita bruta média | R$25,10/mês | 0,6 × R$21,90 + 0,4 × R$29,90 |
| Líquido depois da Stripe | R$23,75/mês | Taxas reais da Seção 10, incluindo Billing |
| Custo variável | R$6,30/mês | Teto da faixa da Seção 10, não a média |
| Imposto do Simples | ~8% do bruto (R$2,01/mês) | Acima da alíquota inicial, já prevendo a subida de faixa |
| **Resultado por pagante** | **~R$15,40/mês** | |

O resultado é o líquido da empresa, antes de pró-labore, contador, infraestrutura fixa e anúncios.

### Marcos

| Marco | Pagantes | MRR bruto | Resultado da empresa | O que habilita |
| ----- | -------- | --------- | -------------------- | -------------- |
| Validação | 300 | R$7.530 | ~R$4.600 | Prova produto, mantém emprego |
| Transição | 1.000 | R$25.100 | ~R$15.400 | Reduz dependência do emprego |
| **Independência** | **1.700** | **R$42.670** | **~R$26.200** | **Sai do emprego** |
| Conforto | 3.000 | R$75.300 | ~R$46.300 | Reinveste em time/marketing |

### Conversão e reposição

- Conversão trial → Pro: 5–8% (conservador; a referência anterior era 8–12%).
- Base acumulada para chegar a 1.700 pagantes: ~21.000–34.000 trials, sem contar churn.
- Churn assumido no mensal: ~8% ao mês. Com 40% da base no mensal, manter 1.700 pagantes exige repor ~55 pagantes por mês só para não cair. O anual concentra a perda no mês da renovação.

### Timeline conservadora

Ponto de partida em outubro de 2026: nenhum pagante além do founder.

- Meses 1–3: 0–20 pagantes (primeiros usuários de fora, funil medido, teste pago pequeno)
- Meses 3–6: 50–150 pagantes
- Meses 6–12: 300–600 pagantes (orgânico, professores parceiros e tráfego pago leve)
- Meses 12–24: 1.000–1.700 pagantes (independência no fim da faixa)

---

## 12. Distribuição

### Canal #2: founder como usuário real

Founder estuda inglês com o Fluizer todo dia. Reels mostrando o fluxo real - material enviado, perguntas recebidas, evolução semanal. Storytelling de quem construiu para si mesmo.

Demonstração visual = produto. Não precisa explicar.

### Canal #3: comunidades de estudo de inglês

Grupos de WhatsApp e Facebook de inglês. Como fundador respondendo dúvidas, não como spam.

### Voo baixo

- Sem Product Hunt
- Sem Twitter/X tech brasileiro, HackerNews, Reddit
- Copy pode mencionar "IA" como qualificador funcional, nunca como identidade declarada nem framing de "agente conversacional". Ver Product-Rules Seção 16.
- Linguagem tangível: "pratique o vocabulário da sua aula", "seu inglês o dia inteiro"

---

## 13. Checklist de lançamento

**Já em produção:**
- Stack completa (Next.js + Supabase + Vercel)
- Integração WhatsApp Business API ativa
- Número virtual aprovado e funcionando
- Transcrição de áudio (Whisper)
- OCR e descrição de imagem (Vision)
- Schema atualizado com Question, QuestionFormat, llm_logs
- Motor de prática com loop acerto/erro
- Sessão ativa (praticar). A cadência automática de perguntas existe, mas está pausada desde que a prática migrou para o app
- Sistema de formatos granulares de vocabulário (gap_fill, recall, recall_inverted, scenario (desativado no sorteio desde 03/12/2026, remoção definitiva no item 11 do Product-Backlog.md), choice, image_recognition, image_transcription, audio_transcription, audio_translation). open_text e open_question ficaram legados desde a simplificação de material (ver checklist abaixo)
- Detecção automática de nível do material no upload
- Múltipla escolha (choice) com opções embaralhadas
- Logs de LLM com DISABLE_LLM_LOGS
- Resumo da atividade anterior ao adicionar novo material (com Revisadas)
- Repetição espaçada SM-2 com timing corrigido (easeFactor, interval, nextRevisionAt, revisionCount)
- Texto solto no chat não é mais interpretado como material, apenas arquivo (imagem, PDF, texto)
- Fluxo de nova atividade (nível, objetivo, assunto e ponto, com sugestões de assunto por lista fixa e sugestões de ponto geradas por LLM) com geração de conteúdo individual em duas chamadas de LLM
- Áudio no feedback de resposta (TTS), rollout parcial habilitado por configuração
- Onboarding atualizado para refletir o fluxo de nova atividade como caminho principal
- Criação de atividade numa modal única (tema livre ou sugestão, nível, até 3 focos, ou até 3 arquivos de material), com moderação e validação na própria modal, no lugar das etapas no chat; onboarding sem pergunta de nível, terminando no botão "Criar atividade"
- Site com copy atualizada, refletindo os dois caminhos de entrada (material ou tema) na home, publicado
- Cobrança de acesso Pro por assinatura recorrente no cartão (Stripe), planos Mensal R$29,90 e Anual R$262,80, renovação automática, liberação do plano a cada cobrança confirmada, confirmação pelo chat só na primeira cobrança, página de planos por situação (item "Assinatura" no menu) com acesso ao portal da Stripe (cancelar, trocar cartão, mudar de plano), trava contra assinatura duplicada e recálculo do acesso no cancelamento imediato
- Taxas reais da Stripe medidas em produção e registradas na Seção 10
- Extração de material simplificada para lista única de vocabulário, sem seções tipadas, reduzindo a complexidade do pipeline de geração e de formatos de pergunta
- Conteúdo da atividade como lista estruturada de itens (termo, significado, variantes aceitas e distinção), no lugar de texto por linha: respostas aceitas estáveis entre rodadas, um item por pergunta sem repetir na rodada, e a pergunta gerada de novo após avaliação parte do item original
- OCR de imagem gera conteúdo de prática a partir de descrição da cena quando não há texto legível (antes era descartada), com tratamento dedicado para conteúdo impróprio (bloqueado) e imagem ilegível
- Formatação de gap fill e cenário aplicada em código, independente do modelo reproduzir a formatação certa; cenário com variação de fechamento
- Classificação de dica de erro ou complemento de acerto (evalTip) expandida para 8 ou mais categorias, com contrato de formatação de texto; em acerto, dica de alternativa válida (outra resposta esperada com uso em inglês) nos formatos de resposta digitada, filtrada em código
- Charts visuais nos resumos: pentágono de desempenho na troca de atividade (compara com a atividade anterior) e gauge de score na conclusão da primeira rodada, renderizados por template sem custo de IA
- Home refeita: hero sem menção a canal específico (WhatsApp deixou de ser citado na copy pública, prática é apresentada como algo que acontece no seu ritmo), demo visual por domínio (dia a dia, educação, viagem, trabalho) com roteiro fixo em shell de desktop e iPhone lado a lado substituindo o simulador antigo de botão real, seções de features, como funciona, para quem é e FAQ reescritas
- Login automático via link do WhatsApp (Seção 11.2 do Product-Rules) usando shortlink genérico e reutilizável em vez do token cru na URL
- Lembrete diário e reengajamento unificados num único fluxo por dias desde a última prática (Product-Rules Seção 12): lembrete de 0 a 6 dias (com ou sem revisão pendente), reengajamento em 7 e 14 dias. Templates sem link, com botão de resposta rápida; o toque recebe a resposta universal do WhatsApp com o link de login automático, que abre no navegador nativo em vez do navegador embutido da Meta
- Toast de confirmação de sucesso/erro ao salvar preferências no app (ex: lembrete diário), renderizado acima de modais abertos (Product-Rules Seção 8.4)
- Reconhecimento por imagem (image_recognition): imagem gerada ilustra o termo e o usuário escolhe a opção, com fallback silencioso para outro formato quando o termo não é visualizável, rollout parcial habilitado por configuração
- Transcrição de imagem (image_transcription): cena gerada com o termo como elemento central e o usuário responde em inglês o que vê, guiado por uma pergunta; avaliação com a imagem, certo ou errado só pelo termo ou equivalente, fallback silencioso para outro formato, mesma fração de rollout do reconhecimento por imagem
- Transcrição de áudio (audio_transcription): o usuário ouve uma frase com o termo e escreve o que ouviu, avaliação estrita palavra a palavra, feedback com a frase limpa e a tradução, fallback silencioso para outro formato, rollout parcial com fração própria
- Tradução de áudio (audio_translation): o usuário ouve uma frase com o termo e escreve em português o que ela quer dizer, avaliação semântica (não literal) e feedback com a frase em inglês e a tradução de referência, mesma fração de rollout da transcrição
- Persistência da frase de demonstração e da tradução do feedback por pergunta (`feedback_text`/`feedback_translation`), com toggle "Ver tradução" no player de áudio da superfície web e reaproveitamento do áudio quando a frase não muda entre respostas

- Login por telefone aceita número colado ou preenchido automaticamente em qualquer formato, de qualquer país (Brasil como padrão), com o botão sempre ativo e erro claro abaixo do campo (Product-Rules Seção 11.3)
- Login com Google como primeira opção da tela de login, com o WhatsApp logo abaixo; conta pode existir só com e-mail, sem receber nada pelo WhatsApp até ter número; navegador dentro de apps (Instagram, Facebook, TikTok) reabre o login no navegador do celular, levando a origem da campanha (Product-Rules Seções 11.3 e 11.4)
- Conta do Google cadastra e confirma o número depois do login para receber o lembrete pelo WhatsApp: pedido ao abrir o lembrete e, uma vez, logo após o primeiro feedback de uma atividade nova (Product-Rules Seção 11.3.3)

**Falta:**
- [ ] Evolução semanal com % acerto e vocabulário que travou
- [ ] Gatilhos de upgrade contextuais
- [ ] Pix manual via suporte

**Testes antes do beta:**
- [ ] Fundador usando 7 dias sem bug crítico com material real de inglês
- [ ] 2–3 pessoas próximas testando
- [ ] Custo médio por usuário validado em janela real

**Beta:**
- [ ] 30–50 testers via Instagram e indicação
- [ ] Trial estendido de 30 dias
- [ ] Feedback estruturado a cada 7 dias
- [ ] Métricas D7, D14, D30

---

## 14. Riscos principais

1. **Qualidade conversacional.** Pergunta tem que soar como pessoa, feedback como amigo. É o trabalho central.
2. **Posicionamento do conteúdo gerado.** Geração individual por objetivo, assunto e ponto aproxima o produto do território de concorrentes que apostam em currículo pronto (Parlai, ChatClass), sobretudo se a copy sugerir progressão, módulo ou etapa concluída. Mitigação: nenhuma linguagem de percurso em nenhum ponto do fluxo; upload de material próprio continua sendo o caminho reforçado nas parcerias com professor.
3. **Custo de WhatsApp.** Se janela 24h cair abaixo de 80%, custos disparam. Monitorar semanalmente.
4. **Dependência da Meta.** Mitigado por arquitetura multicanal.
5. **Concorrente no mesmo eixo.** Histórico de acerto/erro acumulado com repetição espaçada personalizada é a defesa - vantagem do incumbente.
6. **Conversão abaixo do projetado.** A projeção já assume 5–8%; abaixo de 5%, a base de trials necessária passa de 34.000 e o prazo da Seção 11 deixa de valer.

---

## 15. Resumo executivo

Um agente de prática de inglês que mantém seu vocabulário ativo o dia inteiro no WhatsApp. Você conta o que quer praticar ou manda o material da aula, recebe perguntas durante o dia, o sistema avalia e registra o que travou. O que travou volta mais cedo. O que você domina ganha espaço. Toda semana você vê sua evolução real.

Entra focado em inglês. Posicionamento de complemento - não compete com professor, trabalha com ele. Canal principal de aquisição é o próprio professor como parceiro.

Founder é usuário ativo do produto. Esse é o case e o conteúdo.

Meta conservadora de 1.700 pagantes em 18–24 meses para ~R$26.000 de resultado mensal da empresa.