#!/bin/zsh
cd "${0:A:h}"
if [[ -f .commerce.env ]]; then
  docker compose -f compose.yaml -f compose.commerce.yaml stop
else
  docker compose stop
fi
