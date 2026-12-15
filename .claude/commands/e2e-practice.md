---
description: Roda o teste end to end da prática com o subagente e gera relatório em docs/agent-runs/
argument-hint: [conta|login|atividade|rodada|revisao|dump]
---

Acione o subagente `e2e-practice-tester` (Agent tool, `subagent_type: "e2e-practice-tester"`) para executar o roteiro de teste end to end da prática.

Pré-requisitos, confira antes de acionar e avise o usuário sem acionar se faltar algo:
- o dev server está respondendo em `http://localhost:3000` (ou na URL que o usuário informar);

Parte do roteiro a executar: `$ARGUMENTS`

| Argumento | Passos do roteiro |
| --- | --- |
| vazio | 1 a 10, roteiro completo |
| `conta` | 1, 2, 10 |
| `login` | 1 a 3, 10 |
| `atividade` | 1 a 4, 10 |
| `rodada` | 1 a 5, 8, 10 |
| `revisao` | 1 a 8, 10 (a revisão depende da primeira rodada) |
| `dump` | 8, 10, sobre a conta de teste cujo `roundId` ou `userId` o usuário informar junto |

Argumento fora da tabela: não acione, liste as opções ao usuário.

Passe ao subagente a `BASE_URL`, a parte escolhida e a instrução de seguir o roteiro, as regras de navegador, os critérios e o formato de relatório da sua própria definição. Não repita nem resuma o roteiro no prompt.

Quando ele terminar, informe ao usuário o caminho do relatório, a quantidade de casos marcados e de suspeitos, e qualquer bloqueio. Não corrija nada do que ele encontrou e não avalie o relatório.
