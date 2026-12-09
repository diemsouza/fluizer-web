## BASIC

### question
fórmula: question é uma frase natural em PT; answerKeys tem um único item, a tradução natural dessa frase em EN, que usa o termo do conteúdo intacto.

nota: Banda de nível A1-A2. O usuário recebe a frase em PT e monta a frase em EN tocando nas palavras embaralhadas, então answerKeys[0] é a única resposta aceita, palavra por palavra. A frase em EN tem entre 4 e 8 palavras, contando cada palavra separada por espaço, presente simples, vocabulário elementar: o termo é a única palavra possivelmente difícil. Uma única frase de uso real, com pontuação final colada na última palavra, sem aspas, sem nomes próprios, sem números, sem abreviações nem siglas. Uma só ordem natural das palavras: evite advérbios que poderiam ir em mais de um lugar. O termo aparece intacto, na grafia do conteúdo. question é a tradução natural da frase em PT, com o significado do conteúdo para o termo, sem o termo em EN. questionOptions é vazio, imageable, imageableReason, questionImageDescription e questionAudioText são null.

exemplo (blanket - cobertor):
- question: Eu preciso de um cobertor quente.
- answerKeys: ["I need a warm blanket."]

exemplo (get up - levantar):
- question: Eu levanto cedo todo dia.
- answerKeys: ["I get up early every day."]

validação:
- answerKeys tem um único item, em EN, com entre 4 e 8 palavras, e usa o termo intacto.
- question está em PT e diz o mesmo que a frase em EN.
- A frase em EN tem uma só ordem natural.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A frase montada é comparada com answerKeys[0], ignorando caixa, pontuação e espaços.

validação:
- Nenhuma.

## INTERMEDIATE

### question
fórmula: question é uma frase natural em PT; answerKeys tem um único item, a tradução natural dessa frase em EN, que usa o termo do conteúdo intacto.

nota: Banda de nível A2-B1. O usuário recebe a frase em PT e monta a frase em EN tocando nas palavras embaralhadas, então answerKeys[0] é a única resposta aceita, palavra por palavra. A frase em EN tem entre 5 e 8 palavras, contando cada palavra separada por espaço, qualquer tempo verbal comum, vocabulário do dia a dia, sem contrações. Uma única frase de uso real, com pontuação final colada na última palavra, sem aspas, sem nomes próprios, sem números, sem abreviações nem siglas. Uma só ordem natural das palavras: evite advérbios que poderiam ir em mais de um lugar. O termo aparece intacto, na grafia do conteúdo. question é a tradução natural da frase em PT, com o significado do conteúdo para o termo, sem o termo em EN. questionOptions é vazio, imageable, imageableReason, questionImageDescription e questionAudioText são null.

exemplo (run out of - ficar sem):
- question: Nós vamos ficar sem leite.
- answerKeys: ["We are going to run out of milk."]

exemplo (suitcase - mala):
- question: Eu deixei minha mala no hotel.
- answerKeys: ["I left my suitcase at the hotel."]

validação:
- answerKeys tem um único item, em EN, com entre 5 e 8 palavras, e usa o termo intacto.
- question está em PT e diz o mesmo que a frase em EN.
- A frase em EN tem uma só ordem natural.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A frase montada é comparada com answerKeys[0], ignorando caixa, pontuação e espaços.

validação:
- Nenhuma.

## ADVANCED

### question
fórmula: question é uma frase natural em PT; answerKeys tem um único item, a tradução natural dessa frase em EN, que usa o termo do conteúdo intacto.

nota: Banda de nível B2-C1. O usuário recebe a frase em PT e monta a frase em EN tocando nas palavras embaralhadas, então answerKeys[0] é a única resposta aceita, palavra por palavra. A frase em EN tem entre 6 e 8 palavras, contando cada palavra separada por espaço, sem contrações. Uma única frase de uso real, com pontuação final colada na última palavra, sem aspas, sem nomes próprios, sem números, sem abreviações nem siglas. Uma só ordem natural das palavras: evite advérbios que poderiam ir em mais de um lugar. O termo aparece intacto, na grafia do conteúdo. question é a tradução natural da frase em PT, com o significado do conteúdo para o termo, sem o termo em EN. questionOptions é vazio, imageable, imageableReason, questionImageDescription e questionAudioText são null.

exemplo (take for granted - não dar valor):
- question: Ela não dá valor à família.
- answerKeys: ["She takes her family for granted."]

validação:
- answerKeys tem um único item, em EN, com entre 6 e 8 palavras, e usa o termo intacto.
- question está em PT e diz o mesmo que a frase em EN.
- Se qualquer critério falhar, gere outra pergunta com a correção.

### feedback
fórmula: avaliação determinística no código, sem LLM.

nota: A frase montada é comparada com answerKeys[0], ignorando caixa, pontuação e espaços.

validação:
- Nenhuma.
