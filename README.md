# fluizer-web

## Prisma

O Prisma Client e gerado em `prisma/client/` (gitignored). Todos os tipos e enums
do Prisma sao importados exclusivamente de `src/lib/prisma.ts`.

## reset database

rm -rf prisma/schema/migrations
npx prisma@7.0.0 migrate reset
npx prisma@7.0.0 migrate dev --name init
npx prisma@7.0.0 migrate dev --name name --create-only
npx prisma@7.0.0 db seed (never used)

## update database

npx prisma@7.0.0 migrate dev --name [update-name]

## deploy database

npx prisma@7.0.0 generate
npx prisma@7.0.0 migrate deploy

## Upstash localhost

```bash
npx @upstash/qstash-cli@latest dev -port=8081
```

Set local .env QSTASH_URL=https://127.0.0.1:8081

## Webhooks Stripe em localhost

1. Instalar e logar no Stripe CLI

```bash
# macOS
brew install stripe/stripe-cli/stripe
stripe login
```

2. Escutar e encaminhar para seu Next.js (App Router)

```bash
# obter secret de teste
stripe listen -f http://192.168.15.102:3000/api/webhooks/stripe --print-secret

# executar listening dos eventos
stripe listen --forward-to http://localhost:3000/api/webhooks/stripe --events checkout.session.completed,invoice.paid,invoice.payment_failed,customer.subscription.updated,customer.subscription.deleted
```

Guarde o Webhook Signing Secret que aparece (whsec\_...) → ponha em .env.local:

```ini
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_SECRET_KEY=sk_test_xxx
```


# Terminal: Next.js rodando

npm run dev

## Supabase (Realtime local)

Usado só para Realtime (eventos que refletem em tempo real no client, ex: pagamento confirmado). Schema continua sendo gerenciado 100% pelo Prisma, Supabase CLI não mexe nisso.

### Instalar CLI

```bash
npm install -D supabase
npx supabase --version
```

### Iniciar no projeto (uma vez)

```bash
npx supabase init
```

Caso queira, edite `supabase/config.toml`, ajuste `project_id` para `"fluizer"`.

### Subir (só o necessário)

Se for a primeira vez, como o migration do supabase vai referenciar tabelas do prisma que ainda nao foram criados, é preciso renomear a pasta de migrations pra _migrations, rodar o comando abaixo, e depois se aplicar o migration do prisma, voltar para o nome original migrations e aplicar migrations como os passos abaixo.

```bash
npx supabase start -x storage -x imgproxy -x edge-runtime 
```

Copie a `DB URL` impressa no final para `DATABASE_URL` no `.env` (porta `54322`, não `5432`).

### Studio (opcional)

http://localhost:54323

### Habilitar Realtime numa tabela

Nunca via Prisma migration, sempre em `supabase/migrations/`, script separado do schema de aplicação:

```bash
npx supabase migration new enable_realtime_message
```

Edit supabase/migrations/<timestamp>_enable_realtime_message.sql

```bash
# local, sempre
npx supabase migration up

# produção, sempre (depois do link feito uma vez)
npx supabase link --project-ref <ref>
npx supabase db push
```

### Parar

```bash
npx supabase stop
```

## Testes antes do push

O `git push` roda `npm test` (só os testes unitários) pelo hook `.husky/pre-push`. Se algum falhar, o push é bloqueado. O hook é ativado sozinho no `npm install`.

O teste usa os arquivos como estão na pasta, incluindo o que ainda não foi commitado.

Para pular numa emergência: `git push --no-verify`.

## Agente de teste end to end

O agente `e2e-practice-tester` usa o app pelo navegador como um usuário: cria conta, faz login, cria atividade, responde, revisa e escreve um relatório. Só observa e relata, nunca corrige código. Roda apenas quando pedido.

### Preparar (uma vez)

1. `jq` instalado (`brew install jq`). A guarda do agente usa.
2. No `.env`, a faixa de telefones falsos, só dígitos, com código do país e um DDD que não existe:

```ini
AUTH_FAKE_PHONE_PREFIX=5590
```

3. `DATABASE_URL` apontando para o banco local. Com outro host, ou em produção, as rotas `/api/dev/*` respondem 404.
4. Abrir o Claude Code na raiz do projeto e aprovar o servidor MCP `playwright` (vem do `.mcp.json`). Confira com `/mcp`. Se ele foi aprovado com a sessão já aberta, reinicie a sessão, senão o agente fica sem navegador.

### Executar

1. Suba o banco local e o app (`npm run dev`) em `http://localhost:3000`.
2. No Claude Code, rode o comando com a parte desejada:

| Comando | O que executa |
| --- | --- |
| `/e2e-practice` | Roteiro completo |
| `/e2e-practice conta` | Cria a conta de teste, com plano Pro e limite do dia zerado |
| `/e2e-practice login` | Conta e login |
| `/e2e-practice atividade` | Até a primeira pergunta da atividade |
| `/e2e-practice rodada` | Até o fim da primeira rodada |
| `/e2e-practice revisao` | Primeira rodada, liberação da revisão e revisão |
| `/e2e-practice dump <roundId ou userId>` | Só os dados de uma conta de teste que já existe |

Para outra porta, informe a URL junto do pedido. A rodada usa LLM de verdade, então tem custo.

### Resultado

Um arquivo por rodada em `docs/agent-runs/AAAA-MM-DD_HH-mm-ss_e2e.md`, com capturas só dos casos marcados:
- **Casos marcados:** quebram uma regra objetiva do Product-Rules, com evidência.
- **Casos suspeitos:** dependem de julgamento humano.
- **Etapas:** o que rodou, o que não rodou e os bloqueios.

### Se algo falhar

| Sintoma | Causa provável |
| --- | --- |
| Rota `/api/dev/*` responde 404 | `NODE_ENV` de produção, banco que não é local ou conta fora da faixa falsa |
| `POST /api/dev/account` responde 500 | `AUTH_FAKE_PHONE_PREFIX` ausente |
| Login recusa o código `123456` | Prefixo ausente, com caractere que não é dígito ou diferente do usado ao criar a conta |
| Relatório diz que o Playwright não existe | MCP não aprovado, ou aprovado sem reiniciar a sessão |
| "e2e-guard" bloqueou um comando | Proteção esperada: o agente só usa `curl` em `/api/dev/*`, `date` e escrita em `docs/agent-runs/` |

Roteiro e critérios: `.claude/agents/e2e-practice-tester.md`. Comando: `.claude/commands/e2e-practice.md`. Guarda: `.claude/hooks/e2e-guard.sh`.

## Nota da pergunta: pesos e recálculo

Regra em `docs/Product-Rules.md`, Seção 6.3. Os pesos têm padrão no código e podem ser trocados por ambiente. Aceita só os campos que mudam; valor inválido volta ao padrão, com aviso no log:

```ini
QUESTION_SCORE_WEIGHTS={"right":5,"partial":2,"wrong":0,"voiceAnswer":1,"revision":1,"revisionMax":3,"listening":1,"passiveCap":4}
```

Mudar um peso não refaz notas já gravadas. Depois do deploy:

1. Se os pesos não forem os padrão, ajuste os valores em `weights` no `scripts/recalculate-question-scores.sql`.
2. Rode o script no banco. Ele termina em `ROLLBACK`, então nada é gravado.
3. Confira os dois SELECT, troque `ROLLBACK` por `COMMIT` e rode de novo.
