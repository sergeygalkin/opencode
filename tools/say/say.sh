#!/bin/sh
# Озвучивает текст через динамик колонки Capsula-mini.
#
# Цепочка: текст -> piper (HTTP /synthesize) -> WAV -> SSH -> paplay.
# Текст можно передать аргументом или через stdin.
#
# Переменные окружения:
#   PIPER_URL             адрес piper (по умолчанию
#                         http://127.0.0.1:8763/synthesize)
#   CAPSULA_IP            адрес колонки (обязателен)
#   CAPSULA_PORT          порт SSH (по умолчанию 2222)
#   CAPSULA_USER          пользователь SSH (по умолчанию capsula)
#   CAPSULA_SSH_PASSWORD  пароль SSH (по умолчанию mini); если задан,
#                         используется sshpass, иначе ssh с ключом
#
# Пример:
#   tools/say/say.sh "Привет, это проверка."

set -eu

PIPER_URL="${PIPER_URL:-http://127.0.0.1:8763/synthesize}"
CAPSULA_IP="${CAPSULA_IP:-}"
CAPSULA_PORT="${CAPSULA_PORT:-2222}"
CAPSULA_USER="${CAPSULA_USER:-capsula}"
CAPSULA_SSH_PASSWORD="${CAPSULA_SSH_PASSWORD:-mini}"

if [ -z "$CAPSULA_IP" ]; then
    echo "Не задан CAPSULA_IP — адрес колонки. Укажите его в окружении." >&2
    exit 2
fi

if [ "$#" -gt 1 ]; then
    echo "Использование: $0 \"текст\" (или текст через stdin)." >&2
    exit 2
fi

if [ "$#" -eq 1 ]; then
    TEXT="$1"
else
    TEXT=$(cat)
fi

if [ -z "$TEXT" ]; then
    echo "Пустой текст, нечего озвучивать." >&2
    exit 2
fi

WAV="${TMPDIR:-/tmp}/capsula_say_$$.wav"
trap 'rm -f "$WAV"' EXIT INT TERM

# JSON-строка: экранируем обратный слэш и двойные кавычки.
ESCAPED=$(printf '%s' "$TEXT" | sed 's/\\/\\\\/g; s/"/\\"/g')

curl -fsS -X POST -H 'Content-Type: application/json' \
    -d "{\"text\":\"$ESCAPED\"}" \
    -o "$WAV" "$PIPER_URL"

if [ -n "$CAPSULA_SSH_PASSWORD" ] && command -v sshpass >/dev/null 2>&1; then
    sshpass -p "$CAPSULA_SSH_PASSWORD" \
        ssh -p "$CAPSULA_PORT" \
        -o StrictHostKeyChecking=accept-new \
        -o ConnectTimeout=5 \
        "$CAPSULA_USER@$CAPSULA_IP" \
        'cat > /tmp/capsula_say.wav && paplay /tmp/capsula_say.wav' \
        < "$WAV"
else
    ssh -p "$CAPSULA_PORT" \
        -o StrictHostKeyChecking=accept-new \
        -o ConnectTimeout=5 \
        -o BatchMode=yes \
        "$CAPSULA_USER@$CAPSULA_IP" \
        'cat > /tmp/capsula_say.wav && paplay /tmp/capsula_say.wav' \
        < "$WAV"
fi

rm -f "$WAV"
trap - EXIT INT TERM
