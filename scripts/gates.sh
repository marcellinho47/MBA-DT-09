#!/bin/sh
# Roda typecheck e testes em ambiente próprio e descartável.
set -eu
cd "$(dirname "$0")/.."

project="${COMPOSE_PROJECT_NAME:-catraca}-gates"
types_log=$(mktemp)

compose() {
  docker compose -p "$project" -f compose.test.yml "$@"
}

cleanup() {
  compose down --volumes --remove-orphans --rmi local >/dev/null 2>&1 || true
  rm -f "$types_log"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose build gates
compose up -d --wait db

compose run --rm -T --no-deps gates npm run typecheck >"$types_log" 2>&1 </dev/null &
types_pid=$!

tests=0
echo "== Testes"
compose run --rm -T gates npm test </dev/null || tests=$?

types=0
wait "$types_pid" || types=$?
echo "== Typecheck"
cat "$types_log"

echo "== Resultado: typecheck=$types testes=$tests"
[ "$types" -eq 0 ] && [ "$tests" -eq 0 ]
