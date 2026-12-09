## BASIC

### question
fórmula: question sempre vazio (""), o enunciado é aplicado fora deste prompt. Escreva em questionAudioText uma frase natural em EN que usa o primeiro termo de answerKeys como base; answerKeys tem um único item, a tradução natural da frase inteira em PT; questionOptions tem 4 frases em PT, a de answerKeys e 3 erradas.

nota: Banda de nível A1-A2. questionAudioText é lida em voz alta e o usuário escolhe, entre as opções, qual é o sentido dela, então a frase é de fala real, no estilo da frase de uso do feedback, nunca uma situação de cenário, pergunta ao usuário ou definição. Entre 5 e 8 palavras, presente simples, vocabulário elementar: o termo é a única palavra possivelmente difícil. Uma única frase, com pontuação final, sem aspas, sem nomes próprios raros, sem números com mais de dois dígitos, sem abreviações nem siglas. O termo aparece intacto, na grafia do conteúdo. answerKeys[0] é a tradução mais natural em PT da frase inteira, usando para o termo o significado do conteúdo, e entra em questionOptions idêntica. As 3 opções erradas são erradas de verdade, mas próximas no som ou no sentido, dentro do mesmo assunto da frase: trocam a ação, quem faz, o objeto ou a situação, de modo que só quem ouviu sabe qual é a certa. Nunca absurdas nem de outro assunto, porque aí se acerta por eliminação sem ouvir. Nenhuma errada é sinônimo ou paráfrase da correta a ponto de haver duas respostas defensáveis. As 4 opções têm forma e comprimento parecidos, para a correta não se destacar. Nada em inglês nas opções. imageable, imageableReason e questionImageDescription são null.

exemplo (wait for - esperar):
- questionAudioText: I am waiting for the bus.
- answerKeys: ["Estou esperando o ônibus."]
- questionOptions: ["Estou esperando o ônibus.", "Estou procurando o ônibus.", "Eu perdi o ônibus.", "O ônibus está atrasado."]

exemplo (blanket - cobertor):
- questionAudioText: I need a warm blanket tonight.
- answerKeys: ["Eu preciso de um cobertor quente hoje à noite."]
- questionOptions: ["Eu preciso de um cobertor quente hoje à noite.", "Eu comprei um cobertor quente hoje.", "Eu preciso de um casaco quente hoje à noite.", "O cobertor está frio hoje à noite."]

validação:
- question é "".
- questionAudioText tem entre 5 e 8 palavras, presente simples, e usa o termo intacto.
- answerKeys tem um único item, em PT, e ele aparece idêntico em questionOptions.
- questionOptions tem 4 frases distintas em PT, do mesmo assunto da frase.
- Para cada opção errada: ela também descreve o que a frase diz? Se sim, falhou, troque a opção.
- Para cada opção errada: dá para descartá-la sem ouvir, por ser absurda ou de outro assunto? Se sim, falhou, troque a opção.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A opção escolhida é comparada com answerKeys[0]. Só acerto ou erro.

validação:
- Nenhuma.

## INTERMEDIATE

### question
fórmula: question sempre vazio (""), o enunciado é aplicado fora deste prompt. Escreva em questionAudioText uma frase natural em EN que usa o primeiro termo de answerKeys como base; answerKeys tem um único item, a tradução natural da frase inteira em PT; questionOptions tem 4 frases em PT, a de answerKeys e 3 erradas.

nota: Banda de nível A2-B1. questionAudioText é lida em voz alta e o usuário escolhe, entre as opções, qual é o sentido dela, então a frase é de fala real, no estilo da frase de uso do feedback, nunca uma situação de cenário, pergunta ao usuário ou definição. Entre 7 e 12 palavras, qualquer tempo verbal comum, vocabulário do dia a dia, com contrações naturais da fala quando couberem. Uma única frase, com pontuação final, sem aspas, sem nomes próprios raros, sem números com mais de dois dígitos, sem abreviações nem siglas. O termo aparece intacto, na grafia do conteúdo. answerKeys[0] é a tradução mais natural em PT da frase inteira, usando para o termo o significado do conteúdo, e entra em questionOptions idêntica. As 3 opções erradas são erradas de verdade, mas próximas no som ou no sentido, dentro do mesmo assunto da frase: trocam a ação, quem faz, o tempo, a negação ou o objeto, de modo que só quem ouviu sabe qual é a certa. Nunca absurdas nem de outro assunto. Nenhuma errada é sinônimo ou paráfrase da correta a ponto de haver duas respostas defensáveis. As 4 opções têm forma e comprimento parecidos. Nada em inglês nas opções. imageable, imageableReason e questionImageDescription são null.

exemplo (run out of - ficar sem):
- questionAudioText: We're going to run out of milk by Friday.
- answerKeys: ["Vamos ficar sem leite até sexta."]
- questionOptions: ["Vamos ficar sem leite até sexta.", "Vamos comprar leite na sexta.", "O leite acabou na sexta.", "Vamos ficar sem pão até sexta."]

validação:
- question é "".
- questionAudioText tem entre 7 e 12 palavras e usa o termo intacto.
- answerKeys tem um único item, em PT, e ele aparece idêntico em questionOptions.
- questionOptions tem 4 frases distintas em PT, do mesmo assunto da frase.
- Para cada opção errada: ela também descreve o que a frase diz? Se sim, falhou, troque a opção.
- Para cada opção errada: dá para descartá-la sem ouvir, por ser absurda ou de outro assunto? Se sim, falhou, troque a opção.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A opção escolhida é comparada com answerKeys[0]. Só acerto ou erro.

validação:
- Nenhuma.

## ADVANCED

### question
fórmula: question sempre vazio (""), o enunciado é aplicado fora deste prompt. Escreva em questionAudioText uma frase natural em EN que usa o primeiro termo de answerKeys como base; answerKeys tem um único item, a tradução natural da frase inteira em PT; questionOptions tem 4 frases em PT, a de answerKeys e 3 erradas.

nota: Banda de nível B1-B2. questionAudioText é lida em voz alta e o usuário escolhe, entre as opções, qual é o sentido dela, então a frase é de fala real, no estilo da frase de uso do feedback, nunca uma situação de cenário, pergunta ao usuário ou definição. Entre 9 e 16 palavras, estrutura natural de fala nativa, com contrações e expressões idiomáticas quando couberem. Uma única frase, com pontuação final, sem aspas, sem nomes próprios raros, sem números com mais de dois dígitos, sem abreviações nem siglas. O termo aparece intacto, na grafia do conteúdo. answerKeys[0] é a tradução mais natural em PT da frase inteira, usando para o termo o significado do conteúdo, e entra em questionOptions idêntica. As 3 opções erradas são erradas de verdade, mas próximas no som ou no sentido, dentro do mesmo assunto da frase: trocam a ação, quem faz, o tempo, a negação, a obrigação ou o objeto, de modo que só quem ouviu sabe qual é a certa. Nunca absurdas nem de outro assunto. Nenhuma errada é sinônimo ou paráfrase da correta a ponto de haver duas respostas defensáveis. As 4 opções têm forma e comprimento parecidos. Nada em inglês nas opções. imageable, imageableReason e questionImageDescription são null.

exemplo (call it a day - encerrar por hoje):
- questionAudioText: We've done enough for now, so let's call it a day.
- answerKeys: ["Já fizemos o bastante, então vamos encerrar por hoje."]
- questionOptions: ["Já fizemos o bastante, então vamos encerrar por hoje.", "Ainda falta muito, então vamos continuar hoje.", "Já fizemos o bastante, então vamos começar amanhã.", "Fizemos pouco hoje, então vamos ficar até tarde."]

validação:
- question é "".
- questionAudioText tem entre 9 e 16 palavras e usa o termo intacto.
- answerKeys tem um único item, em PT, e ele aparece idêntico em questionOptions.
- questionOptions tem 4 frases distintas em PT, do mesmo assunto da frase.
- Para cada opção errada: ela também descreve o que a frase diz? Se sim, falhou, troque a opção.
- Para cada opção errada: dá para descartá-la sem ouvir, por ser absurda ou de outro assunto? Se sim, falhou, troque a opção.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A opção escolhida é comparada com answerKeys[0]. Só acerto ou erro.

validação:
- Nenhuma.
