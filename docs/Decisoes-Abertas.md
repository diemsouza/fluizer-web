# Fluizer - Decisões Abertas

> Área de discussão, **não é fonte de verdade**. Nada aqui vale como regra.
> Product-Rules.md e Product-Brief.md continuam sendo a fonte de verdade, e Product-Backlog.md continua sendo intenção já desenhada.
> Este documento guarda três coisas: decisão tomada em conversa que ainda não foi escrita nos docs, pergunta em aberto que trava implementação, e coisa a verificar antes de decidir.
> Item resolvido sai daqui e vai para o doc que corresponde. Item que vira desenho completo vai para o Backlog.
> Última atualização: 08/12/2026.

---

## 1. Direção de produto em discussão

Levantado em 08/12/2026, a partir de três constatações: a subida de material nunca foi usada por ninguém, a desistência acontece do dia 0 ao dia 3 e não no dia 7, e não há anúncio rodando nem cadastro entrando.

**O que está em discussão:** sair de "prática de inglês" para um produto de lista praticada, no espírito de um Anki que não repete o mesmo cartão. O motor é o mesmo que já existe. O que muda é a entrada e, principalmente, o posicionamento.

Argumentos que sustentaram a direção, para não se perderem:

- Ensinar está sendo comoditizado pela própria IA; memorizar e praticar não, porque é trabalho repetido que ninguém terceiriza para um modelo.
- O produto deixa de depender de currículo, método, nível e professor.
- Um motor que recebe lista e gera uso praticado não depende do idioma de destino, o que destrava sair do Brasil depois.
- O que nenhum concorrente tem: um baralho não conversa. A janela de dúvida (Product-Rules Seção 8.7) está presa à pergunta errada, com a resposta do usuário e a resposta esperada no contexto. Não é feature que se pendura num deck.

Riscos registrados:

- A aposta central (usuário traz lista) já tem evidência contra dentro do próprio produto. Se acontecer, tem que nascer pelo catálogo de coleções prontas, não pelo colar lista.
- "Colar lista e a IA gerar os cartões" é commodity em 2026, com vários apps gratuitos fazendo isso (Flexi, Flashi, MintDeck, Sticky). O diferencial não pode ser esse, tem que ser prática avaliada com formato que varia por termo.
- Ferramenta é categoria de disposição a pagar mais baixa que curso. Quizlet Plus Unlimited sai por volta de R$18,75/mês e o Plus por volta de R$15,00/mês (US$44,99 e US$35,99 ao ano, a R$5,00 por dólar). O plano anual do Fluizer é R$21,90/mês.
- Igualar o preço do Quizlet derrubaria o resultado por pagante de cerca de R$15,40 para cerca de R$9,80, o que levaria a meta de independência de cerca de 1.700 para cerca de 2.670 pagantes. Conclusão: não baixar preço, afastar a categoria.

---

## 2. Entrada do onboarding em três caminhos

Desenhado em 08/12/2026. Ainda não é item de backlog porque depende da direção acima.

- Passo de escolha entre três caminhos, e depois o passo em si: **coleção pronta** (o que hoje são as sugestões por objetivo, geradas sob demanda como já é), **lista própria** e **doc**.
- Lista própria começa com cerca de 5 termos e cresce durante o uso. O teto de 25 da atividade não se aplica nesse caso, porque não há geração de conteúdo, e o controle de custo já está no teto diário de 60 práticas.
- A tela de escolha não deve aparecer para quem vem de anúncio: parâmetro na URL leva direto ao caminho certo, reaproveitando o mecanismo do `?domain=` (Product-Rules Seção 15).
- Sem parâmetro, coleção é o caminho principal e os outros dois ficam como links secundários, porque coleção é o único com zero digitação.
- O doc continua existindo e ganha mais evidência, mas não recebe LP de teste, porque é o único caminho com evidência negativa.

---

## 3. Perguntas em aberto que travam implementação

**Onde mora o tier do termo.** O SM-2 é descrito por pergunta (`easeFactor`, `interval`, `nextRevisionAt`, `revisionCount`), mas o item 10 do Backlog registra que a unidade real é o item de conteúdo. O tier é do termo, não da pergunta. Sem resolver isso, o tier reinicia a cada pergunta nova gerada para o mesmo termo. **Trava o item 12 inteiro.**

**Se o item 8 entra junto.** Três formatos novos é exatamente o gatilho que a objeção do item 8 descreve ("fazer junto do próximo formato, não como projeto separado"). Fazer os três no modelo atual é espalhar código por vários pontos três vezes.

**Colisão de nome.** O item 2 do Backlog usa "tier" para plano de assinatura e o item 12 usa "tier" para faixa de exigência de formato, no mesmo documento. Renomear o do item 2 para "plano superior" antes que isso confunda prompt de Claude Code.

**Custo da janela de dúvida.** Ela subiu em 05/12, depois da tabela da Seção 10 do Brief ter sido escrita, e não está nela. O teto é 5 explicações por pergunta e 15 por dia. Mesmo a 1 ou 2 por dia, são 30 a 60 chamadas de LLM por mês, mesma ordem de grandeza da linha inteira de avaliação (R$1,20 a R$1,80). E a proposta é justamente transformar essa feature no argumento principal, o que empurra o uso para cima.

**Se o WhatsApp ainda se paga.** Toda a camada de template, número e custo por mensagem foi construída para um produto que pode deixar de existir nessa forma. Num produto que compete com gratuito, custo fixo por mensagem é peso morto, e já existe lembrete por e-mail funcionando para contas sem número.

---

## 4. A verificar antes de decidir

**A evidência de desistência é do fluxo antigo.** Usuário que sumia sem informar nível só podia sumir num fluxo que perguntava nível primeiro, e esse fluxo não existe mais. Parte da justificativa da trilha nasceu dessa observação. Quando entrar gente nova, medir do zero em vez de assumir o padrão antigo.

**Medir a primeira sessão no banco.** De quem se cadastrou: quantos abriram a modal, quantos concluíram, quantos tiveram atividade criada, quantos receberam a primeira pergunta, quantos responderam. Cada ponto de queda aponta para um conserto diferente.

**Hipótese em aberto sobre a desistência:** o formato de chat parecer ChatGPT e afastar. Barato de checar com os mesmos números, quando houver gente.

**Disponibilidade do nome.** "Fixa" é candidato, não verificado quanto a domínio e registro. Steply, Nextep e Destrava já caíram por estarem tomados.

---

## 5. Reescritas pendentes nos docs

- **Product-Backlog, item 10:** deixa de ser trilha CEFR com nivelamento e passa a ser catálogo de coleções. O can-do vira coleção, sem ordem obrigatória, sem nivelamento e sem CEFR por enquanto. Em catálogo, ordenar por interesse é o certo, porque quem escolhe é a pessoa.
- **Product-Brief, Seção 15 do Rules e Seção 10 do Brief:** a decisão de "sem compartilhamento entre usuários" foi tomada quando todo conteúdo era pessoal, e o motivo era evitar reuso indevido entre pessoas. Em coleção pública esse motivo não existe: gera uma vez e serve a todos, tirando a geração de conteúdo do custo variável de quem usa coleção pronta.
- **Product-Brief, Seção 10:** incluir o custo da janela de dúvida.
- **Product-Brief, Seção 2:** o pitch já está marcado como pendente de reescrita e depende da decisão de direção e do nome.
- **Product-Backlog, topo:** a seção "Ordem de ataque" ainda lista só os itens 9 e 10.
- **Product-Backlog, item novo:** entrada em três caminhos com lista incremental, quando a direção for confirmada.
- **Product-Backlog, item novo:** feedback do produto com flag de publicação (ver abaixo).

---

## 6. Posicionamento e marca

- Eixo novo: fixar e não esquecer. "Memorizar" está descartado como palavra, porque carrega decoreba.
- Nunca se apresentar como flashcard. A palavra vale para SEO e para páginas de comparação ("alternativa ao Anki para inglês"), nunca no título.
- Frase de contraste: cartão te faz lembrar do cartão, aqui você aprende a usar a palavra.
- Diferencial contra Quizlet: lá o usuário escolhe o modo de estudo, aqui ninguém escolhe, o formato sobe sozinho conforme a pessoa acerta.
- A janela de dúvida precisa sair da discrição e aparecer no erro, que é o momento de maior necessidade.
- Concorrente na dúvida não é o Quizlet, é o ChatGPT. A defesa é contexto e atrito zero: ele não sabe qual pergunta você errou nem o que você respondeu.
- O cenário mais forte é conteúdo que a pessoa não escreveu (coleção pronta ou lista do professor), porque é onde a dúvida tem mais valor.

---

## 7. Feedback e beta

- **Grupo 1, agora:** cerca de 5 pessoas por DM, com o produto como está, só para observar e aprender. Sem pedir depoimento e sem prometer nada.
- **Grupo 2, depois:** grupo de depoimento com mês grátis, quando tier e formatos estiverem no ar.
- Feedback em troca de acesso grátis é enviesado para o positivo. Perguntar comportamento ("o que você fez ontem", "onde você parou"), não opinião. O sinal que importa é se voltam no terceiro dia.
- Mês grátis atrasa o sinal de conversão. Usar esse grupo para aprender uso e retenção, não para concluir sobre conversão.
- **Feature candidata a backlog:** feedback do produto dentro do app, com flag de autorização para publicar, capturando nome. Separado do like e dislike por pergunta (Seção 8.6), que é sobre conteúdo. Serve para achar bug e colher depoimento, e **não** serve como medida interna de qualidade, porque feedback espontâneo é enviesado para os extremos. A medida quantitativa real continua sendo comportamento: primeira resposta, retorno no dia 2, chegada no dia 7.

---

## 8. Aquisição

- Duas LPs, não três, cada uma levando direto ao caminho correspondente pelo parâmetro de URL. Cortar a do doc.
- Religar o anúncio, mesmo pequeno, dividido entre as duas. Com orçamento pequeno, três variantes não acumulam dado suficiente para decidir.
- Ninguém busca "praticar inglês". As buscas que existem são "aprender inglês", "estudar inglês", "melhor app de inglês", e no eixo de ferramenta "flashcard inglês" e "anki inglês", que são de volume menor e intenção muito maior.

---

## 9. Sequência acordada em 08/12/2026

1. Tier sobre os oito formatos atuais (item 12, primeira parte).
2. Montar a frase com peças, depois ouvir e montar a frase, depois ouvir e escolher (item 12, segunda parte).
3. Onboarding de três caminhos, com lista incremental e parâmetro de URL.
4. Duas LPs e religar o anúncio dividido entre elas.
5. Cinco pessoas por DM, podendo começar em paralelo com o passo 1.
