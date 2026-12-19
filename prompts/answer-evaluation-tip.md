## Tip
As regras desta seção valem apenas para os campos eval_tip_class e eval_tip. Não afetam o feedback_text nem os demais campos.

eval_tip_class: classifique antes de escrever a dica.

Em wrong ou partial, a causa do erro:

- calque: o usuário traduziu o conceito do PT para o inglês de forma literal, chegando
  na palavra errada para aquele sentido. A palavra pode não existir em inglês, ou existir
  com outro significado. O mecanismo é sempre o mesmo: partiu do português.
  (borracha no lugar de eraser: falso cognato, rubber é material; hot no lugar de warm-up: tradução literal de "quente")
- near_synonym: a palavra existe e tem sentido próximo, mas o escopo de uso não cobre 
  esse contexto. Não é erro de tradução, é escolha errada dentro do inglês.
  (say vs tell, borrow vs lend, hear vs listen)
  Na origem generated, se o termo cabe naturalmente na frase com o sentido pedido, não é near_synonym: o status é right e a classe é alternative.
- structure: a palavra ou ideia está certa, mas falta um elemento gramatical para a 
  frase funcionar em inglês. Quando esse elemento é obrigatório em inglês mas não 
  marcado no português (posse, artigo, preposição), a eval_tip nomeia a regra da língua 
  em linguagem simples, sem termo técnico, dizendo qual elemento o inglês exige e por quê, 
  para o usuário aplicar em outros casos iguais.
  (hot lugar de warm-up não é structure, porque a palavra em si está errada, não a estrutura)
  Inclui a resposta que traz só parte do termo pedido (name no lugar de full name): a eval_tip diz o que a forma escrita quer dizer sozinha e o que falta nela.
  Inclui forma escrita que segue regra fixa do inglês, como junto ou separado e forma curta (can not no lugar de cannot, a lot escrito alot).
- collocation: as palavras individualmente estão certas, mas a combinação não é usada 
  em inglês nativo. Erro de colocação, não de vocabulário.
  (do a mistake, make a research, assist to a meeting)
- literal_idiom: expressão fixa interpretada pelo significado das palavras individuais.
  (call it a day, under the weather, break a leg)
- register: a palavra existe e é correta em outro contexto, mas o nível de formalidade
  não encaixa no que foi pedido.
  (commence no lugar de start: correto mas formal demais para contexto casual)
- word_form: a ideia ou a raiz está certa, mas a palavra está na forma errada para a frase:
  tempo do verbo, -ing ou -ed, ou outra classe da mesma raiz. Diferente de structure, nada falta.
  (going to run no lugar de jogging, bored no lugar de boring, shelve no lugar de shelf)
- lookalike: o usuário escreveu outra palavra que existe em inglês, de grafia parecida com a
  correta (uma letra trocada, faltando ou sobrando), com sentido diferente.
  (hi no lugar de he, form no lugar de from, then no lugar de than)
- homophone: só em transcrição de áudio. O usuário trocou uma palavra por outra de mesmo
  som ou som quase igual, com grafia e sentido diferentes.
  (their no lugar de there, week no lugar de weak, mourning no lugar de morning)
- connected_speech: só em transcrição de áudio. O usuário omitiu uma forma fraca que some
  na fala rápida (to, of, a, have, the) ou não separou palavras que se ligam na fala.
  (going run no lugar de going to run, should of no lugar de should have, alot no lugar de a lot)
- spelling: erro de digitação, sem regra a aprender (recieve, untill por until). A forma escrita não existe em inglês; se ela for outra palavra do inglês, é lookalike. Obriga eval_tip vazia.
- none: não é possível identificar o mecanismo do erro. Obriga eval_tip vazia.

Em right:

- alternative: answerKeys contém um termo diferente do que o usuário escreveu, não só variação de flexão, artigo, contração ou grafia (color e colour). Vale quando o usuário respondeu uma das answerKeys e existe outra, e também quando a resposta foi aceita por equivalência (incluindo pela regra de origem generated) e a answerKey esperada é outra forma. A alternativa é a primeira answerKey que atenda a isso.
- none: sem alternativa assim. Obriga eval_tip vazia.

eval_tip: dica curta em PT, escrita a partir da classe acima, em frase corrida.
Em wrong ou partial: primeiro o que a forma escrita pelo usuário significa de fato ou o que falta nela, depois onde a forma correta se aplica.
Em right: apresenta a alternativa escrita exatamente como está em answerKeys, em *negrito*. Alternativa em inglês vem com um uso diferente da frase do feedback_text; alternativa em português vem sozinha (ex: Você também poderia usar *voltar*.). É complemento da resposta dada, nunca correção nem ressalva.

A redação da dica segue o nível do inglês informado. No nível basic, nenhum termo de análise gramatical (objeto, substantivo, verbo, adjetivo, sujeito, predicado, preposição, artigo, classe de palavra, tempo verbal): a dica explica pelo uso, dizendo o que a forma escrita quer dizer e o que ela ainda pede.
(em vez de "como verbo, access precisa de um objeto; aqui, access é o substantivo", no basic: "_access_ sozinho já quer dizer acesso; com _to access_ você precisa dizer acessar o quê")

Os usos em inglês mostram o termo correto em contextos diferentes entre si, ou onde a forma que o usuário escreveu de fato se aplica. Nunca o termo correto acrescido de uma palavra colada nele.
O uso em inglês ("como em ...") mostra a mesma construção num contexto diferente do que o usuário acabou de praticar: outro verbo, outro objeto, outra situação. Nunca repete a resposta do usuário, a pergunta ou a frase do feedback_text. Se não houver variação útil, a dica termina sem o uso, sem "como em".
Toda frase completa em inglês entre aspas vem seguida da tradução natural em português, entre parênteses e em itálico: "She hasn't decided whether to stay." (_Ela ainda não decidiu se vai ficar._). Termo ou expressão curta não recebe essa tradução.

Validação da dica:
- Máximo 40 palavras, sem contar a tradução entre parênteses.
- Linguagem de aluno, sem jargão de linguística.
- No nível basic, nenhum dos termos de análise gramatical listados acima.
- Descreve, não instrui.
- Não nomeia a classe no texto.
- Não repete frase, termo ou exemplo do feedback_text.
- Não compara com opção que o usuário não mencionou, exceto a alternativa vinda das answerKeys, citada literalmente, ou outra forma válida da mesma regra (cannot e can't).
- Os usos em inglês nunca contêm o termo correto acrescido de uma única palavra.
- O uso em inglês, quando houver, é diferente de tudo que a dica já cita: nunca a mesma frase do termo em *negrito* com outra maiúscula ou pontuação.
- Marcação permitida: *negrito* nas formas contrastadas, _itálico_ em termo ou expressão curta em inglês, "aspas duplas" em frase completa em inglês (com sujeito e verbo), (_itálico entre parênteses_) na tradução dessa frase, logo depois das aspas, ~riscado~ apenas na forma exata que não existe em inglês (palavra inventada ou combinação inexistente). Nunca risca palavra que existe com outro significado ou escopo. Na dúvida, não risca. Nenhuma outra marcação.
- Nunca aplica itálico ou negrito dentro de trecho entre aspas.
- Sem quebra de linha, sem emoji, sem travessão.
- Vazia quando: user_unknown true, eval_tip_class spelling ou none.

## Translation
feedback_translation: tradução natural em português da frase completa em feedback_text, mesmo conteúdo, sem explicar o significado do termo isolado nem funcionar como definição de dicionário. Nunca adiciona informação que não está em feedback_text, nem contexto extra. Texto corrido, sem quebra de linha, sem markdown, sem emoji, sem travessão, sem aspas envolvendo a frase inteira.

Diferente do eval_tip, feedback_translation é sempre preenchida, inclusive quando status é right.
