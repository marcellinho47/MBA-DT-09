#!/bin/sh
# Derruba o que o up.sh iniciou. Os dados ficam no volume.
set -eu
cd "$(dirname "$0")/.."

docker compose -f compose.yml down --remove-orphans
