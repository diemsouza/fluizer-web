# Fluizer - Decisões Abertas

> Área de discussão, **não é fonte de verdade**. Nada aqui vale como regra.
> Product-Rules.md e Product-Brief.md continuam sendo a fonte de verdade, e Product-Backlog.md continua sendo intenção já desenhada.
> Este documento guarda três coisas: decisão tomada em conversa que ainda não foi escrita nos docs, pergunta em aberto que trava implementação, e coisa a verificar antes de decidir.
> Item resolvido sai daqui e vai para o doc que corresponde. Item que vira desenho completo vai para o Backlog.
> Última atualização: 10/12/2026.

---

## 1. Decisões tomadas que ainda não estão nos docs

**Não pivota e não renomeia agora.** A direção de "lista praticada no espírito de um Anki" discutida em 08/12 foi descartada em 10/12. A estrutura atual se mantém. O que resolve o mesmo problema sem virar commodity é a sequência assistida por IA (Backlog item 14). A troca de nome segue parada, sem data.

**A trilha curada foi descartada.** Lista ordenada de can-do exigia curadoria, criava teto e empurrava o produto para território de curso. Substituída pelos itens 14 e 15 do Backlog. O antigo item 10 saiu de lá.

**O reposicionamento agora é a jornada individual.** A IA monta o caminho de cada um a partir do que a pessoa acertou e errou, sem currículo, sem método e sem professor. É o argumento de marketing que sai do item 14, e ele ainda não foi escrito no pitch.

**O que guardar da discussão de preço**, porque continua valendo como referência: ferramenta é categoria de disposição a pagar mais baixa que curso, o Quizlet Plus Unlimited sai por volta de R$18,75/mês e o Plus por volta de R$15,00/mês, e o plano anual do Fluizer é R$21,90/mês. Igualar o preço do Quizlet derrubaria o resultado por pagante de cerca de R$15,40 para cerca de R$9,80, o que levaria a meta de independência de cerca de 1.700 para cerca de 2.670 pagantes. Conclusão que segue de pé: não baixar preço, afastar a categoria.

---

## 2. Perguntas em aberto que travam implementação

**Qual escala de nível vale.** O item 15 do Backlog mede por degrau e começa no pré-intermediário, mas o enum `Level` tem só três valores (basic, intermediate, advanced), que são os mesmos que o `tier` usa para teto e piso. Ou o degrau tem mais posições que o enum e existe um mapeamento, ou o degrau se limita a três e perde resolução no meio. Precisa decidir antes de implementar o item 15, e o item 13 já grava nível, então a escolha feita lá manda.

**Onde mora o resumo de aprendizado.** Campo no usuário, tabela própria ou junto da atividade. Decide custo de leitura, de escrita e o que acontece quando ele cresce. Trava o item 14.

**Custo da janela de dúvida.** Ela subiu em 05/12, depois da tabela da Seção 10 do Brief ter sido escrita, e não está nela. O teto é 5 explicações por pergunta e 15 por dia. Mesmo a 1 ou 2 por dia, são 30 a 60 chamadas de LLM por mês, mesma ordem de grandeza da linha inteira de avaliação (R$1,20 a R$1,80).

**Se o WhatsApp ainda se paga.** Toda a camada de template, número e custo por mensagem existe para notificação, e já existe lembrete por e-mail funcionando para contas sem número. Custo fixo por mensagem num produto que ainda não converte é peso morto, e a conta nunca foi fechada.

---

## 3. A verificar antes de decidir

**A evidência de desistência é do fluxo antigo.** Usuário que sumia sem informar nível só podia sumir num fluxo que perguntava nível primeiro, e esse fluxo não existe mais. Com o item 13 a pergunta de nível volta, só que uma vez só, então vale medir se ela derruba cadastro antes de assumir qualquer coisa.

**Medir a primeira sessão no banco.** De quem se cadastrou: quantos abriram a modal, quantos concluíram, quantos tiveram atividade criada, quantos receberam a primeira pergunta, quantos responderam. Cada ponto de queda aponta para um conserto diferente.

**Hipótese em aberto sobre a desistência:** o formato de chat parecer ChatGPT e afastar. Barato de checar com os mesmos números, quando houver gente.

---

## 4. Reescritas pendentes nos docs

- **Product-Rules, Seção 10 e Seção 15:** descrevem o onboarding e o fluxo de nova atividade antes dos itens 13 e 15. Quando eles subirem, a sequência de primeiro contato, a pergunta de objetivo e a pergunta de foco mudam.
- **Product-Brief, Seção 2:** o pitch está pendente de reescrita e agora depende do item 14, não mais da decisão de nome.
- **Product-Brief, Seção 10:** incluir o custo da janela de dúvida e, quando o item 14 subir, o custo da chamada de resumo por atividade.
- **Product-Rules Seção 15 e Product-Brief Seção 10, compartilhamento entre usuários:** a decisão de "sem compartilhamento" foi tomada quando todo conteúdo era pessoal, e o motivo era evitar reuso indevido entre pessoas. Com os cards de situação do item 13, conteúdo gerado a partir da mesma situação e do mesmo nível pode ser reaproveitado, tirando geração do custo variável. Vale revisitar depois que o item 13 estiver rodando, não antes.
- **Product-Backlog, item novo:** feedback do produto dentro do app com flag de publicação (ver seção 6).

---

## 5. Posicionamento e marca

- A janela de dúvida precisa sair da discrição e aparecer no erro, que é o momento de maior necessidade.
- Concorrente na dúvida não é outro app de estudo, é o ChatGPT. A defesa é contexto e atrito zero: ele não sabe qual pergunta você errou nem o que você respondeu.
- Diferencial de formato: o usuário não escolhe modo de estudo, a exigência sobe sozinha conforme ele acerta. Isso já está em produção com o tier.
- Linguagem de percurso é permitida, jargão de curso não. Nada de módulo, aula, lição, unidade, capítulo, nível desbloqueado ou curso, e nada de prometer prazo para chegar a um nível (Product-Rules Seção 16).
- Nunca se apresentar como flashcard. A palavra vale para SEO e para páginas de comparação, nunca no título.

---

## 6. Feedback e beta

- **Grupo 1, agora:** cerca de 5 pessoas por DM, com o produto como está, só para observar e aprender. Sem pedir depoimento e sem prometer nada.
- **Grupo 2, depois:** grupo de depoimento com mês grátis. O tier e os três formatos já estão no ar desde 09/12, então o que falta para abrir esse grupo são os itens 13 e 14.
- Feedback em troca de acesso grátis é enviesado para o positivo. Perguntar comportamento ("o que você fez ontem", "onde você parou"), não opinião. O sinal que importa é se voltam no terceiro dia.
- Mês grátis atrasa o sinal de conversão. Usar esse grupo para aprender uso e retenção, não para concluir sobre conversão.
- **Feature candidata a backlog:** feedback do produto dentro do app, com flag de autorização para publicar, capturando nome. Separado do like e dislike por pergunta (Seção 8.6), que é sobre conteúdo. Serve para achar bug e colher depoimento, e **não** serve como medida interna de qualidade, porque feedback espontâneo é enviesado para os extremos. A medida quantitativa real continua sendo comportamento: primeira resposta, retorno no dia 2, chegada no dia 7.

---

## 7. Aquisição

- LPs por caminho de entrada, cada uma levando direto ao caminho correspondente pelo parâmetro de URL, reaproveitando o mecanismo do `?domain=`. Com os cards de situação do item 13, o parâmetro passa a filtrar a lista em vez de pular uma tela de escolha.
- Religar o anúncio, mesmo pequeno, dividido entre as LPs. Com orçamento pequeno, três variantes não acumulam dado suficiente para decidir, então no máximo duas.
- Ninguém busca "praticar inglês". As buscas que existem são "aprender inglês", "estudar inglês" e "melhor app de inglês", e no eixo de ferramenta "flashcard inglês" e "anki inglês", que são de volume menor e intenção muito maior.

---

## 8. Sequência acordada em 10/12/2026

1. Item 13, criação de atividade por nível com cards de situação.
2. Item 14, sequência assistida por IA, junto do 13 e para produção com ele.
3. Item 15, atividade de nivelamento, depois dos dois no ar.
4. LPs e religar o anúncio.
5. Cinco pessoas por DM, podendo começar em paralelo.

A sequência de 08/12 foi cumprida nos passos 1 e 2 (tier e os três formatos, entregues em 09/12) e no passo 3 (onboarding de três entradas, em produção). O resto foi substituído por esta lista.