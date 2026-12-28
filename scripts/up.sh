#!/bin/sh
# Sobe o produto, com migrações e seed. Variáveis: COMPOSE_PROJECT_NAME, WEB_PORT.
set -eu
cd "$(dirname "$0")/.."

docker compose -f compose.yml up -d --build --wait

address=$(docker compose -f compose.yml port app 3000)
echo "Catraca no ar: http://localhost:${address##*:}"
