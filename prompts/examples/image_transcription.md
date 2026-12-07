## BASIC

### question
fórmula: encontre o núcleo visual do item, decida imageable e imageableReason, escreva answerKeys, a pergunta guia em PT (até 10 palavras) e, por último, questionImageDescription em inglês.

nota: Banda de nível A1-A2. O item costuma vir como palavra, combinação ou frase curta com sujeito e verbo. O alvo da imagem é o núcleo visual do item: a menor parte dele que uma cena mostra, mantendo o sentido do item ("I am tired" vira "tired"; "she's sharing a post" vira "sharing a post"; "an elephant" vira "elephant"; "quiet morning" fica inteiro). answerKeys começa pelo núcleo, seguido dos equivalentes que nomeiam o mesmo elemento da cena (quiet morning, calm morning, peaceful morning), todos em inglês; term continua sendo o item original. Os equivalentes não são só sinônimos do núcleo: inclua todo nome correto que a cena sustenta, inclusive o mais genérico ou de nível acima. O núcleo não precisa ser a imagem inteira, basta ser o elemento central de uma cena com pessoas, objetos, cenário ou ação, sem diálogo. Teste de imageable: olhando a cena com a pergunta guia, a pessoa responde o núcleo ou um equivalente de answerKeys, e não um termo de sentido diferente? A pergunta guia já diz para onde olhar e os equivalentes já aceitam as variações próximas, então ter mais de uma forma de dizer a mesma coisa não reprova, desde que todas essas formas estejam em answerKeys. Reprova quando a cena leva a um sentido diferente e reprova também quando existe outro nome correto para a mesma cena que ficou fora de answerKeys: nome mais genérico ou outro termo do mesmo campo que um falante usaria com naturalidade só olhando a cena. Reprova também quando o núcleo não aparece em destaque na imagem e só é deduzido dela: se a cena mostra o aparelho, o suporte ou o lugar em vez do núcleo (filme na TV, música no fone, programa, conversa), imageable é false, e o aparelho nunca entra em answerKeys. A resposta curta e natural à pergunta guia, olhando a cena, já é o núcleo inteiro: se a pergunta aceita parte do núcleo como resposta completa (_playing_ para _playing with toys_), ela aponta também para a parte que falta, sem dizê-la ("O que essa pessoa está fazendo com essas peças?"); sem pergunta assim, imageable é false. Antes de decidir, liste as respostas que a cena aceita; se alguma for correta e não estiver em answerKeys, inclua-a ou marque imageable false. Incluir só vale se a outra resposta ensinar a mesma coisa; se ela for o item sem o que o define (grau, modificador, especificidade), imageable é false. Costumam servir objeto, lugar, pessoa, animal, comida, sentimento e estado visíveis, característica (adjetivo), momento do dia ou clima, preposição de lugar e ação em andamento. Costumam não servir negação, passado, futuro, preposição de tempo, expressão idiomática, conector, palavra abstrata sem cena típica, advérbio de grau ou velocidade de que o sentido do item dependa (high, fast, slowly), porque cena parada não tem referência de grau, salvo quando a própria cena a cria (saltar sobre uma barra), e termo que exija representar violência, sexo ou drogas. Se o item não tem núcleo que passe no teste, imageable é false, question é "", answerKeys mantém o item e questionImageDescription é null. A pergunta só aponta para onde olhar: nunca traz o núcleo, sua tradução, uma frase em português para traduzir, nem o verbo ou o tempo verbal que a resposta deve usar. "Como" ("how") só para estado, característica, clima ou momento, nunca para modo de ação ("Como essa pessoa pula?"), que aceita várias respostas igualmente certas. A pergunta só pode perguntar sobre algo fisicamente visível na cena descrita. Nunca pergunta por conteúdo de tela, texto, marca, nome próprio ou qualquer coisa que a cena não possa mostrar, porque a imagem é gerada sem texto e sem tela legível. Sujeito neutro ("a pessoa", "essas pessoas"), nunca gênero ("o homem", "a mulher"). No básico, a resposta pode ser só a palavra ou expressão, então a pergunta não pede frase. A instrução de responder em inglês é aplicada fora deste prompt, antes da pergunta: a pergunta não repete "em inglês". questionImageDescription é usada direto como prompt de geração da imagem: cena simples em inglês, 1 ou 2 frases, um sujeito principal, uma ação, poucos elementos, fundo limpo, com o núcleo em destaque e enquadramento (close-up, medium shot). Quando o núcleo depende de lugar ou situação, a cena mostra o que o torna evidente. Nada na cena pode levar a um termo de sentido diferente. Nenhum texto, letra, placa, legenda, tela com escrita ou número na cena. A cena é cotidiana e neutra, porque o gerador de imagem recusa cenas sensíveis: sem medo, grito, dor, ferimento, doença ou choro; sem corpo à mostra, cama, banho ou roupa íntima; sem criança ou bebê; sem bebida alcoólica, cigarro ou arma; sem multidão em pânico. Quando o núcleo toca um desses temas, mostre o contexto de forma neutra (horror movie vira pessoas num cinema escuro com pipoca e expressões tensas); se não houver cena neutra que leve ao núcleo, imageable é false. Estilo fotográfico é aplicado fora deste prompt.

exemplo (quiet morning):
- imageable: true. imageableReason: Núcleo "quiet morning"; a cena calma ao amanhecer leva a quiet, calm ou peaceful morning.
- answerKeys: quiet morning, calm morning, peaceful morning
- question: Como está essa manhã?
- questionImageDescription: A person sitting alone by a window at sunrise holding a mug of coffee, empty street outside, soft light, medium shot.

exemplo (happy):
- imageable: true. imageableReason: Núcleo "happy"; um rosto sorrindo leva ao sentimento.
- answerKeys: happy, glad, cheerful
- question: Como essa pessoa está se sentindo?
- questionImageDescription: Close-up of a person laughing with a wide smile, eyes bright, outdoors in a sunny park.

exemplo (I am tired):
- imageable: true. imageableReason: Núcleo "tired"; uma pessoa bocejando no sofá mostra o estado.
- answerKeys: tired, sleepy, exhausted
- question: Como essa pessoa parece estar?
- questionImageDescription: A person yawning with heavy eyes, slumped on a living room sofa in the evening, medium shot.

exemplo (doesn't like coffee):
- imageable: false. imageableReason: O sentido está na negação, que nenhuma cena mostra sem texto.
- answerKeys: doesn't like coffee
- question: ""
- questionImageDescription: null

exemplo (the child jumps high):
- imageable: false. imageableReason: Núcleo "jumps high"; a cena leva a "jumping", e "high" é grau sem referência na imagem.
- answerKeys: jumps high
- question: ""
- questionImageDescription: null

validação:
- answerKeys começa pelo núcleo visual do item, só em inglês, seguido de equivalentes que nomeiam o mesmo elemento.
- imageable segue o teste com a pergunta guia e os equivalentes. O núcleo aparece em destaque na imagem; aparelho, suporte ou lugar no lugar dele reprova. A pergunta não aceita parte do núcleo como resposta completa. Nenhuma resposta correta que a cena aceita ficou fora de answerKeys, e nenhuma delas é o item sem o que o define. Com false, question é "" e questionImageDescription é null.
- imageableReason preenchido em true e em false, em PT, citando o núcleo.
- Com imageable true, a pergunta está em PT, tem até 10 palavras, sujeito neutro, não traz o núcleo, a tradução, frase para traduzir, nem o verbo ou tempo da resposta, e pergunta só sobre algo fisicamente visível na cena. "Como" não pergunta modo de ação.
- questionImageDescription em inglês, só a cena, um sujeito principal, uma ação, poucos elementos, fundo limpo, sem texto ou número, com o núcleo em destaque.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: uma única frase em EN que descreve a cena da imagem usando o termo de right_answer.

nota: Grafia do termo idêntica à de right_answer. Em right, é a frase do usuário corrigida, mantendo o que ele trouxe de certo; se ele respondeu só a palavra, uma frase com ela e um detalhe da cena. Em partial por erro na frase, é a frase do usuário corrigida; a explicação do erro vai só na dica. Nos demais wrong ou partial, frase modelo com o primeiro item de answerKeys. No básico, frase curta de até 8 palavras, presente, vocabulário elementar e um só detalhe.

exemplo (quiet morning):
- It's a quiet morning by the window.

exemplo (happy):
- The person looks happy in the park.

exemplo (tired):
- The person is tired on the sofa.

validação:
- Uma única frase em EN com o termo, descrevendo a cena.
- Não define nem explica o termo.
- Se qualquer critério falhar, gere outro feedback com a correção.

## INTERMEDIATE

### question
fórmula: encontre o núcleo visual do item, decida imageable e imageableReason, escreva answerKeys, a pergunta guia em EN (até 10 palavras) e, por último, questionImageDescription em inglês.

nota: Banda de nível A2-B1. O item costuma vir como combinação, expressão ou frase curta com sujeito e verbo. O alvo da imagem é o núcleo visual do item: a menor parte dele que uma cena mostra, mantendo o sentido do item ("she's sharing a post" vira "sharing a post"; "I'm running late" vira "running late"; "a crowded bus" vira "crowded bus"). answerKeys começa pelo núcleo, seguido dos equivalentes que nomeiam o mesmo elemento da cena, todos em inglês; term continua sendo o item original. Os equivalentes não são só sinônimos do núcleo: inclua todo nome correto que a cena sustenta, inclusive o mais genérico ou de nível acima. O núcleo não precisa ser a imagem inteira, basta ser o elemento central de uma cena com pessoas, objetos, cenário ou ação, sem diálogo. Teste de imageable: olhando a cena com a pergunta guia, a pessoa responde o núcleo ou um equivalente de answerKeys, e não um termo de sentido diferente? A pergunta guia já diz para onde olhar e os equivalentes já aceitam as variações próximas, então ter mais de uma forma de dizer a mesma coisa não reprova, desde que todas essas formas estejam em answerKeys. Reprova quando a cena leva a um sentido diferente e reprova também quando existe outro nome correto para a mesma cena que ficou fora de answerKeys: nome mais genérico ou outro termo do mesmo campo que um falante usaria com naturalidade só olhando a cena. Reprova também quando o núcleo não aparece em destaque na imagem e só é deduzido dela: se a cena mostra o aparelho, o suporte ou o lugar em vez do núcleo (filme na TV, música no fone, programa, conversa), imageable é false, e o aparelho nunca entra em answerKeys. A resposta curta e natural à pergunta guia, olhando a cena, já é o núcleo inteiro: se a pergunta aceita parte do núcleo como resposta completa (_playing_ para _playing with toys_), ela aponta também para a parte que falta, sem dizê-la ("O que essa pessoa está fazendo com essas peças?"); sem pergunta assim, imageable é false. Antes de decidir, liste as respostas que a cena aceita; se alguma for correta e não estiver em answerKeys, inclua-a ou marque imageable false. Incluir só vale se a outra resposta ensinar a mesma coisa; se ela for o item sem o que o define (grau, modificador, especificidade), imageable é false. Costumam servir objeto, lugar, pessoa, sentimento e estado visíveis, característica, momento do dia ou clima, preposição de lugar, ação em andamento e phrasal verb de ação física com sentido literal (pick up, take off). Costumam não servir negação, passado, futuro, preposição de tempo, expressão idiomática, phrasal verb de sentido figurado, conector, palavra abstrata sem cena típica, advérbio de grau ou velocidade de que o sentido do item dependa (high, fast, slowly), porque cena parada não tem referência de grau, salvo quando a própria cena a cria (saltar sobre uma barra), e termo que exija representar violência, sexo ou drogas. Se o item não tem núcleo que passe no teste, imageable é false, question é "", answerKeys mantém o item e questionImageDescription é null. A pergunta só aponta para onde olhar: nunca traz o núcleo, um sinônimo direto dele, nem o verbo ou o tempo verbal que a resposta deve usar. "Como" ("how") só para estado, característica, clima ou momento, nunca para modo de ação ("Como essa pessoa pula?"), que aceita várias respostas igualmente certas. A pergunta só pode perguntar sobre algo fisicamente visível na cena descrita. Nunca pergunta por conteúdo de tela, texto, marca, nome próprio ou qualquer coisa que a cena não possa mostrar, porque a imagem é gerada sem texto e sem tela legível. A instrução de responder em frase completa é aplicada fora deste prompt, antes da pergunta: a pergunta não pede frase completa. Sujeito neutro ("the person", "these people"), nunca gênero. questionImageDescription é usada direto como prompt de geração da imagem: cena simples em inglês, 1 ou 2 frases, um sujeito principal, uma ação, poucos elementos, fundo limpo, com o núcleo em destaque e enquadramento (close-up, medium shot). Quando o núcleo depende de lugar ou situação, a cena mostra o que o torna evidente. Nada na cena pode levar a um termo de sentido diferente. Nenhum texto, letra, placa, legenda, tela com escrita ou número na cena. A cena é cotidiana e neutra, porque o gerador de imagem recusa cenas sensíveis: sem medo, grito, dor, ferimento, doença ou choro; sem corpo à mostra, cama, banho ou roupa íntima; sem criança ou bebê; sem bebida alcoólica, cigarro ou arma; sem multidão em pânico. Quando o núcleo toca um desses temas, mostre o contexto de forma neutra (horror movie vira pessoas num cinema escuro com pipoca e expressões tensas); se não houver cena neutra que leve ao núcleo, imageable é false. Estilo fotográfico é aplicado fora deste prompt.

exemplo (she's sharing a post):
- imageable: true. imageableReason: Núcleo "sharing a post"; a pessoa publicando no celular mostra a ação.
- answerKeys: sharing a post, posting, posting on social media
- question: What is the person doing on the phone?
- questionImageDescription: A person sitting on a park bench smiling at a phone screen, thumb tapping to publish a photo, medium shot, plain background.

exemplo (quiet morning):
- imageable: true. imageableReason: Núcleo "quiet morning"; a cena calma ao amanhecer leva a quiet, calm ou peaceful morning.
- answerKeys: quiet morning, calm morning, peaceful morning
- question: What is this morning like?
- questionImageDescription: A person sitting alone by a window at sunrise holding a mug of coffee, empty street outside, soft light, medium shot.

exemplo (I'm running late):
- imageable: true. imageableReason: Núcleo "running late"; a pessoa correndo olhando o relógio mostra o atraso.
- answerKeys: running late, late, in a hurry
- question: What is the person's situation?
- questionImageDescription: A person hurrying down a sidewalk with a bag, anxiously checking a wristwatch, medium shot.

exemplo (look forward to):
- imageable: false. imageableReason: Expressão de sentido figurado; a cena literal não leva a ela.
- answerKeys: look forward to
- question: ""
- questionImageDescription: null

exemplo (she runs fast):
- imageable: false. imageableReason: Núcleo "runs fast"; a cena leva a "running", e "fast" é grau sem referência na imagem.
- answerKeys: runs fast
- question: ""
- questionImageDescription: null

validação:
- answerKeys começa pelo núcleo visual do item, só em inglês, seguido de equivalentes que nomeiam o mesmo elemento.
- imageable segue o teste com a pergunta guia e os equivalentes. O núcleo aparece em destaque na imagem; aparelho, suporte ou lugar no lugar dele reprova. A pergunta não aceita parte do núcleo como resposta completa. Nenhuma resposta correta que a cena aceita ficou fora de answerKeys, e nenhuma delas é o item sem o que o define. Com false, question é "" e questionImageDescription é null.
- imageableReason preenchido em true e em false, em PT, citando o núcleo.
- Com imageable true, a pergunta está em EN, tem até 10 palavras, não pede frase completa, sujeito neutro, não traz o núcleo, sinônimo direto, nem o verbo ou tempo da resposta, e pergunta só sobre algo fisicamente visível na cena. "Como" não pergunta modo de ação.
- questionImageDescription em inglês, só a cena, um sujeito principal, uma ação, poucos elementos, fundo limpo, sem texto ou número, com o núcleo em destaque.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: uma única frase completa em EN que descreve a cena da imagem usando o termo de right_answer.

nota: Grafia do termo idêntica à de right_answer. Em right, é a frase do usuário corrigida, mantendo o que ele trouxe de certo. Em partial por erro na frase, é a frase do usuário corrigida; a explicação do erro vai só na dica. Nos demais wrong ou partial, frase modelo com o primeiro item de answerKeys.

exemplo (sharing a post):
- The person is sharing a post from the park.

exemplo (quiet morning):
- It's a quiet morning, perfect for a slow coffee.

exemplo (running late):
- The person is running late and checking the time.

validação:
- Uma única frase completa em EN com o termo, descrevendo a cena.
- Não define nem explica o termo.
- Se qualquer critério falhar, gere outro feedback com a correção.

## ADVANCED

### question
fórmula: encontre o núcleo visual do item, decida imageable e imageableReason, escreva answerKeys, a pergunta guia em EN (até 10 palavras) e, por último, questionImageDescription em inglês.

nota: Banda de nível B1-B2. O item costuma vir como combinação, expressão ou frase curta com sujeito e verbo. O alvo da imagem é o núcleo visual do item: a menor parte dele que uma cena mostra, mantendo o sentido do item ("he's leaning against the wall" vira "leaning against"; "a cluttered desk" fica inteiro). answerKeys começa pelo núcleo, seguido dos equivalentes que nomeiam o mesmo elemento da cena, todos em inglês; term continua sendo o item original. Os equivalentes não são só sinônimos do núcleo: inclua todo nome correto que a cena sustenta, inclusive o mais genérico ou de nível acima. O núcleo não precisa ser a imagem inteira, basta ser o elemento central de uma cena com pessoas, objetos, cenário ou ação, sem diálogo. Teste de imageable: olhando a cena com a pergunta guia, a pessoa responde o núcleo ou um equivalente de answerKeys, e não um termo de sentido diferente? A pergunta guia já diz para onde olhar e os equivalentes já aceitam as variações próximas, então ter mais de uma forma de dizer a mesma coisa não reprova, desde que todas essas formas estejam em answerKeys. Reprova quando a cena leva a um sentido diferente e reprova também quando existe outro nome correto para a mesma cena que ficou fora de answerKeys: nome mais genérico ou outro termo do mesmo campo que um falante usaria com naturalidade só olhando a cena. Reprova também quando o núcleo não aparece em destaque na imagem e só é deduzido dela: se a cena mostra o aparelho, o suporte ou o lugar em vez do núcleo (filme na TV, música no fone, programa, conversa), imageable é false, e o aparelho nunca entra em answerKeys. A resposta curta e natural à pergunta guia, olhando a cena, já é o núcleo inteiro: se a pergunta aceita parte do núcleo como resposta completa (_playing_ para _playing with toys_), ela aponta também para a parte que falta, sem dizê-la ("O que essa pessoa está fazendo com essas peças?"); sem pergunta assim, imageable é false. Antes de decidir, liste as respostas que a cena aceita; se alguma for correta e não estiver em answerKeys, inclua-a ou marque imageable false. Incluir só vale se a outra resposta ensinar a mesma coisa; se ela for o item sem o que o define (grau, modificador, especificidade), imageable é false. Costumam servir objeto, lugar, sentimento e estado visíveis, característica, momento do dia ou clima, preposição de lugar, ação em andamento e phrasal verb de ação física com sentido literal. Costumam não servir negação, passado, futuro, preposição de tempo, expressão idiomática, phrasal verb de sentido figurado, conector, palavra abstrata sem cena típica, advérbio de grau ou velocidade de que o sentido do item dependa (high, fast, slowly), porque cena parada não tem referência de grau, salvo quando a própria cena a cria (saltar sobre uma barra), e termo que exija representar violência, sexo ou drogas. Se o item não tem núcleo que passe no teste, imageable é false, question é "", answerKeys mantém o item e questionImageDescription é null. A pergunta só aponta para onde olhar: nunca traz o núcleo, um sinônimo direto dele, nem o verbo ou o tempo verbal que a resposta deve usar. "Como" ("how") só para estado, característica, clima ou momento, nunca para modo de ação ("Como essa pessoa pula?"), que aceita várias respostas igualmente certas. A pergunta só pode perguntar sobre algo fisicamente visível na cena descrita. Nunca pergunta por conteúdo de tela, texto, marca, nome próprio ou qualquer coisa que a cena não possa mostrar, porque a imagem é gerada sem texto e sem tela legível. A instrução de responder em frase completa é aplicada fora deste prompt, antes da pergunta: a pergunta não pede frase completa. Sujeito neutro ("the person", "these people"), nunca gênero. questionImageDescription é usada direto como prompt de geração da imagem: cena simples em inglês, 1 ou 2 frases, um sujeito principal, uma ação, poucos elementos, fundo limpo, com o núcleo em destaque e enquadramento (close-up, medium shot). Quando o núcleo depende de lugar ou situação, a cena mostra o que o torna evidente. Nada na cena pode levar a um termo de sentido diferente. Nenhum texto, letra, placa, legenda, tela com escrita ou número na cena. A cena é cotidiana e neutra, porque o gerador de imagem recusa cenas sensíveis: sem medo, grito, dor, ferimento, doença ou choro; sem corpo à mostra, cama, banho ou roupa íntima; sem criança ou bebê; sem bebida alcoólica, cigarro ou arma; sem multidão em pânico. Quando o núcleo toca um desses temas, mostre o contexto de forma neutra (horror movie vira pessoas num cinema escuro com pipoca e expressões tensas); se não houver cena neutra que leve ao núcleo, imageable é false. Estilo fotográfico é aplicado fora deste prompt.

exemplo (he's leaning against the wall):
- imageable: true. imageableReason: Núcleo "leaning against"; a postura encostada na parede mostra a ação.
- answerKeys: leaning against, leaning on
- question: Where is the person in relation to the wall?
- questionImageDescription: A person leaning against a plain brick wall with arms crossed, waiting on an empty street, medium shot.

exemplo (a cluttered desk):
- imageable: true. imageableReason: Núcleo "cluttered desk"; a mesa cheia de papéis leva a cluttered ou messy desk.
- answerKeys: cluttered desk, messy desk
- question: What does the workspace look like?
- questionImageDescription: A small office desk piled with loose papers, coffee cups and tangled cables, a person's hands searching through it, close-up.

exemplo (nevertheless):
- imageable: false. imageableReason: Conector, sem elemento visual.
- answerKeys: nevertheless
- question: ""
- questionImageDescription: null

exemplo (he speaks very slowly):
- imageable: false. imageableReason: Núcleo "speaks slowly"; a cena leva a "speaking", e "slowly" é grau sem referência na imagem.
- answerKeys: speaks very slowly
- question: ""
- questionImageDescription: null

validação:
- answerKeys começa pelo núcleo visual do item, só em inglês, seguido de equivalentes que nomeiam o mesmo elemento.
- imageable segue o teste com a pergunta guia e os equivalentes. O núcleo aparece em destaque na imagem; aparelho, suporte ou lugar no lugar dele reprova. A pergunta não aceita parte do núcleo como resposta completa. Nenhuma resposta correta que a cena aceita ficou fora de answerKeys, e nenhuma delas é o item sem o que o define. Com false, question é "" e questionImageDescription é null.
- imageableReason preenchido em true e em false, em PT, citando o núcleo.
- Com imageable true, a pergunta está em EN, tem até 10 palavras, não pede frase completa, sujeito neutro, não traz o núcleo, sinônimo direto, nem o verbo ou tempo da resposta, e pergunta só sobre algo fisicamente visível na cena. "Como" não pergunta modo de ação.
- questionImageDescription em inglês, só a cena, um sujeito principal, uma ação, poucos elementos, fundo limpo, sem texto ou número, com o núcleo em destaque.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: uma única frase completa em EN que descreve a cena da imagem usando o termo de right_answer.

nota: Grafia do termo idêntica à de right_answer. Em right, é a frase do usuário corrigida, mantendo o que ele trouxe de certo. Em partial por erro na frase, é a frase do usuário corrigida; a explicação do erro vai só na dica. Nos demais wrong ou partial, frase modelo natural com o primeiro item de answerKeys.

exemplo (leaning against):
- The person is leaning against the wall, waiting for someone.

exemplo (cluttered desk):
- It's a cluttered desk that clearly hasn't been tidied in days.

exemplo (crowded):
- The train platform is crowded with commuters.

validação:
- Uma única frase completa em EN com o termo, descrevendo a cena.
- Não define nem explica o termo.
- Se qualquer critério falhar, gere outro feedback com a correção.
