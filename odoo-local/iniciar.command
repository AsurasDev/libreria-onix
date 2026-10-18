#!/bin/zsh
cd "${0:A:h}"
docker compose up -d
echo 'Odoo: http://127.0.0.1:8069'
