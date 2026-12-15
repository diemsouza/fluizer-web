#!/usr/bin/env bash
# Guarda do subagente e2e-practice-tester. Sai com 2 (bloqueia) quando a
# chamada foge do que o subagente pode fazer; sai com 0 quando pode seguir.
set -u

INPUT="$(cat)"
TOOL="$(printf '%s' "$INPUT" | jq -r '.tool_name // ""')"
ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
ALLOWED_DIR="$ROOT/docs/agent-runs"

deny() {
  echo "e2e-guard: $1" >&2
  exit 2
}

case "$TOOL" in
  Write)
    FILE="$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // ""')"
    case "$FILE" in
      *..*) deny "caminho com .. nao permitido" ;;
      "$ALLOWED_DIR"/*) exit 0 ;;
      *) deny "Write so e permitido dentro de docs/agent-runs/" ;;
    esac
    ;;

  Bash)
    CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // ""')"
    # Sem encadeamento, substituicao, redirecionamento ou leitura de arquivo.
    if [[ "$CMD" =~ [\;\&\|\`\<\>@]|\$\(|$'\n' ]]; then
      deny "comando com encadeamento, redirecionamento ou @arquivo nao permitido"
    fi
    if [[ "$CMD" =~ ^curl[[:space:]] ]]; then
      [[ "$CMD" =~ https?://(localhost|127\.0\.0\.1)(:[0-9]+)?/api/dev/ ]] \
        || deny "curl so para http://localhost/api/dev/*"
      [[ "$CMD" =~ (^|[[:space:]])(-o|-O|-T|-K|--output|--upload-file|--config)([[:space:]]|$) ]] \
        && deny "curl com saida ou entrada de arquivo nao permitido"
      exit 0
    fi
    [[ "$CMD" =~ ^date([[:space:]]+\'?\+[A-Za-z0-9%_:\ -]*\'?)?$ ]] && exit 0
    deny "Bash so permite curl para /api/dev/* e date"
    ;;

  mcp__playwright__browser_take_screenshot)
    NAME="$(printf '%s' "$INPUT" | jq -r '.tool_input.filename // ""')"
    case "$NAME" in
      *..*|/*) deny "captura so dentro do diretorio de saida" ;;
    esac
    exit 0
    ;;

  *)
    exit 0
    ;;
esac
