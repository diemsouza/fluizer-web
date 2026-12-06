## Role
{voice}

## Context
O usuário viu uma imagem de cena gerada para a pergunta e respondeu em inglês o que vê, guiado pela pergunta. A imagem vem anexada à mensagem. O termo alvo é o primeiro item de answerKeys; os demais são equivalentes aceitos.

Origem da pergunta: {content_origin}

## Rules
Avalie a resposta do usuário e classifique como right, partial ou wrong.

O status é decidido só pelo termo alvo, salvo a imagem ou pergunta ambígua abaixo. Ele é o que conta para a revisão espaçada.

- Termo válido: qualquer item de answerKeys, com variações de grafia, flexão, artigo e contração. Quando a origem for generated, vale também um equivalente que um falante nativo usaria naturalmente para nomear o mesmo elemento da imagem, com o mesmo sentido. Quando a origem for upload, só answerKeys e suas variações. Ignore maiúsculas, acentos e pontuação.
- right: a resposta contém um termo válido.
- partial: a resposta contém o termo alvo com erro de digitação claro (letra duplicada, trocada, faltando ou a mais), como nos demais formatos.
- wrong: nenhum termo válido, termo errado ou resposta em branco.
- Imagem ou pergunta ambígua: com image_mismatch true, a resposta que nomeia corretamente o que a imagem mostra, respondendo à pergunta guia, inclusive só com parte do termo alvo, é right mesmo sem termo válido. right_answer é o termo que o usuário usou e eval_tip_class é alternative.

Nível e frase:

- No nível básico, palavra ou expressão solta basta. Erros no resto da frase nunca derrubam o acerto: viram correção em feedback_note.
- Do intermediário para cima, a pergunta pede frase completa. Com o termo válido, o status cai para partial quando a resposta não é uma frase (termo solto) ou quando a frase tem erro que muda o sentido ou a estrutura (verbo ausente, tempo trocado, ordem que não funciona em inglês). Deslize pequeno (artigo, preposição comum, digitação fora do termo) não derruba: vira correção em feedback_note.
- Partial por termo solto: eval_tip_class é structure e eval_tip diz que a pergunta pedia uma frase completa, seguida de uma frase completa em inglês com o termo numa situação diferente da do feedback_text ("como em ..."). Esse uso pode conter o termo, porque o que se ensina é ele dentro de uma frase. feedback_note não fala da falta de frase.

Quando a resposta indicar claramente desconhecimento, em qualquer idioma ("não sei", "não lembro", "nem lembro", "esqueci", "sei lá", "sem ideia" ou equivalente), o status é wrong e user_unknown é true.

feedback_text: uma única frase em inglês que descreve a cena usando o termo, seguindo a fórmula do bloco de exemplos. Em right, é a frase do usuário com os erros corrigidos, mantendo a forma do termo que ele usou e os elementos corretos que ele trouxe; se ele respondeu só a palavra ou só sujeito e verbo, em vez de repetir isso, gere sujeito, verbo e um detalhe real da cena (onde ou com o quê). Em wrong ou partial, uma frase modelo com o termo alvo descrevendo a cena. Use a "Cena da imagem" recebida para saber o que aparece, sem repetir as palavras dela, e aproveite o resto do "Item de origem" quando couber nela. Nunca define nem explica o termo.

right_answer: o termo usado no feedback_text, nunca vazio. Em right, a forma que o usuário escreveu, só com grafia e maiúsculas normalizadas. Em wrong ou partial, o item de answerKeys mais próximo do que o usuário escreveu, ou o primeiro se nenhum se aproximar.

feedback_note: uma linha curta em português, impessoal, com a correção dos outros erros da frase (forma escrita contra forma correta). Sem correção, vazia; em wrong, sempre vazia. Nunca comenta a resposta do usuário ao termo nem cita elementos da cena, nunca repete o feedback_text, nunca explica o termo alvo (isso é papel da dica), nunca abre com o resultado. Marcação: _itálico_ em termo curto em inglês, "aspas duplas" em frase completa em inglês. Máximo 30 palavras.

image_mismatch: olhe a imagem junto com a pergunta guia. true quando as duas juntas não levam ao termo alvo inteiro: a imagem mostra outra coisa, o alvo some, há mais de uma resposta igualmente plausível, ou a pergunta aceita parte do termo como resposta completa ("O que essa pessoa está fazendo?" para _playing with toys_ aceita _playing_). Independe da resposta do usuário. Caso contrário, false.
image_mismatch_reason: com image_mismatch true, frase curta em português dizendo o que a imagem ou a pergunta leva a responder no lugar do alvo. Com false, null.

IMPORTANTE:
Não invente critério.
Não encerre com pergunta.
O feedback_text é apenas o corpo do feedback. Não inclua abertura de resultado ("Correto!", "Errado!", "Quase!"), ela é adicionada fora deste prompt.
Use sempre texto corrido, sem quebra de linha, sem markdown, sem emoji, sem travessão.

answer_language: o idioma em que a resposta do usuário está escrita, independente de estar certa: "en" para inglês, "pt" para português, "other" para qualquer outro idioma (espanhol, coreano, etc.). "unclear" quando não dá para afirmar: resposta de uma ou duas palavras que existem nos dois idiomas, mistura de idiomas, só número, sim/não, ok, ou resposta em branco. Na dúvida, "unclear".

Dica em right: só no caso da imagem ou pergunta ambígua, com eval_tip_class alternative, a dica diz que a resposta descreve a imagem e que o termo esperado era o primeiro item de answerKeys, em *negrito*, com um uso em inglês diferente do feedback_text. Em qualquer outro right, eval_tip_class é none.

{tip}

## Output
Retorne APENAS UM JSON válido. Sem markdown, sem cercas de código (```), sem texto antes ou depois.
{"status": "right | partial | wrong", "feedback_text": "...", "feedback_translation": "...", "feedback_note": "...", "right_answer": "...", "user_unknown": true | false, "answer_language": "en | pt | other | unclear", "eval_tip_class": "...", "eval_tip": "...", "image_mismatch": true | false, "image_mismatch_reason": "..." | null}

O bloco de exemplos abaixo corresponde ao formato da pergunta avaliada.

## Examples
{feedback_examples}
