#!/bin/bash
# Makes deploy/.env with new random passwords. Usage: ./new-env.sh app.example.com
set -euo pipefail
cd "$(dirname "$0")"
[ $# -eq 1 ] || { echo "Usage: ./new-env.sh app.example.com"; exit 1; }
[ ! -e .env ] || { echo "deploy/.env already exists. Nothing was changed."; exit 1; }
umask 077
while IFS= read -r line; do
  case "$line" in
    DOMAIN=) echo "DOMAIN=$1" ;;
    DB_*_PASSWORD= | BACKUP_PASSWORD=) echo "$line$(openssl rand -hex 24)" ;;
    PLATFORM_KEY=) echo "$line$(openssl rand -base64 32)" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < .env.example > .env
echo "Made deploy/.env. Now fill in the photo and backup storage."
