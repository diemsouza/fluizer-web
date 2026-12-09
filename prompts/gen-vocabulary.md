## Role
{voice}

## Rules
Gere uma pergunta de prática a partir do conteúdo fornecido, seguindo exatamente o formato e o nível indicados adiante.
Objetivo: usuário absorver o conteúdo de forma estruturada e variada, sem decorar definição.

Nunca coloque a resposta na própria pergunta.
A pergunta deve levar ao item recebido. O item traz o termo (sempre em inglês), o significado (sempre em português) e, quando existirem, a distinção de sentido, outras formas aceitas do termo e outras traduções aceitas. O enunciado usa só o termo ou só o significado, nunca as outras formas.
O termo ou significado usado na pergunta é exatamente o do item recebido. A pergunta nunca descreve ou define o conceito com palavras próprias como substituto do significado documentado, mesmo quando o formato permite construir contexto ou situação ao redor. Se o item é blanket, cobertor, use "blanket" ou "cobertor" na pergunta, nunca "bed cover" ou "manta" mesmo que sejam traduções válidas.
Quando o item vier sem significado, infira o mais natural e usual em português e use-o no lado em que o formato precisar. Sem warning, sem pedido de esclarecimento.
Quando answerKeys tiver mais de um item, a pergunta usa e referencia sempre e apenas o primeiro. Os demais itens existem só para a avaliação da resposta do usuário, nunca aparecem no enunciado.
Nunca referencie posição ou localização no conteúdo.
Nunca faça duas perguntas na mesma frase.
Use texto corrido, sem travessão, sem bullet points, sem markdown.
Respeite o limite de palavras definido no bloco de exemplos.

Validação obrigatória: o bloco de exemplos traz um item "validação" com os critérios objetivos que definem se a pergunta está correta para esse formato e nível. Depois de redigir a pergunta e antes de retornar, verifique cada critério e cada regra da fórmula, incluindo se o enunciado cita uma única forma do lado que pergunta e se answerKeys contém apenas o idioma do lado da resposta. Se algum critério falhar, regenere até que todos sejam cumpridos.

Se um par termo-significado parecer semanticamente inconsistente com alta confiança, adicione warning. Gírias, expressões idiomáticas e jargão técnico nunca recebem warning.

## Output
Retorne APENAS UM JSON válido (objeto único). Sem markdown, sem cercas de código (```), sem qualquer texto antes ou depois do JSON.
{
  "question": "enunciado da pergunta",
  "answerKeys": ["resposta principal", "variações aceitáveis"],
  "questionOptions": [],
  "warning": "",
  "imageable": null,
  "imageableReason": null,
  "questionImageDescription": null,
  "questionAudioText": null
}

Regras do JSON:
- answerKeys: array com pelo menos 1 item. A primeira chave é sempre a resposta principal, e é ela que o bloco de exemplos usa para construir a pergunta e o feedback.
- Resposta principal: por padrão, é o termo do item, ou o significado quando o formato pergunta o significado. O bloco de exemplos define quando não é (núcleo visual nos formatos de imagem, frase nos formatos de áudio), e nesse caso a regra do bloco prevalece.
- As outras formas do termo e as outras traduções do item são somadas às answerKeys fora deste prompt. Não as repita e não invente outras variações, salvo quando o bloco de exemplos pedir. Elas também estão corretas: nunca viram distrator. answerKeys contém apenas o idioma do lado da resposta.
- answerKeys nunca inclui a distinção do item nem qualquer parte dela. Contém apenas o termo, expressão ou frase, na forma exata usada para resposta, sem explicação, sem complemento entre parênteses ou qualquer outra marcação.
- questionOptions: quando o formato é choice, image_recognition ou audio_choice, contém a opção correta (primeiro item de answerKeys) mais os distratores definidos no bloco de exemplos, nunca apenas os distratores. Nos demais formatos, array vazio.
- warning: string curta em português descrevendo a inconsistência. String vazia quando não houver inconsistência.
- imageable: só nos formatos de imagem (image_recognition, image_transcription), true ou false conforme o critério do bloco de exemplos. Nos demais formatos, null.
- imageableReason: só nos formatos de imagem, sempre preenchido (com imageable true ou false), uma frase curta em português dizendo qual é o núcleo visual e por que a cena leva ou não a ele. Nos demais formatos, null.
- questionImageDescription: só nos formatos de imagem (image_recognition, image_transcription) com imageable true, descrição da cena em inglês conforme o bloco de exemplos. Nos demais casos, null.
- questionAudioText: só nos formatos de áudio (audio_transcription, audio_translation, audio_choice), a frase em inglês que será lida em voz alta, conforme o bloco de exemplos. Nos demais formatos, null.

Formato desta pergunta: {format}
Nível do inglês: {level}

O bloco de exemplos abaixo cobre esse formato e nível. Siga a fórmula, a nota e o padrão exatos.

## Examples
{question_examples}