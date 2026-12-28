#!/usr/bin/env bash
# Makes an encrypted copy of the database in the backups/ folder.
# Needs pg_dump (the database's PostgreSQL version or newer) and gpg.
#   BACKUP_DATABASE_URL   the database to copy (only read, never changed)
#   BACKUP_PASSPHRASE     needed to open the copy again. Keep it somewhere safe
set -euo pipefail

: "${BACKUP_DATABASE_URL:?Set BACKUP_DATABASE_URL}"
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
if [ "${#BACKUP_PASSPHRASE}" -lt 20 ]; then
  echo "BACKUP_PASSPHRASE must be at least 20 characters." >&2
  exit 1
fi

url="${BACKUP_DATABASE_URL/-pooler./.}" # Neon: dumps go without the connection pooler
dir="${BACKUP_DIR:-backups}"
mkdir -p "$dir"
file="$dir/flux-$(date -u +%Y-%m-%d-%H%M).dump.gpg"

plain=$(mktemp)
trap 'rm -f "$plain"' EXIT # the unencrypted copy never stays behind
pg_dump --format=custom --no-owner --no-privileges --file="$plain" "$url"
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 \
  --symmetric --cipher-algo AES256 --output "$file" "$plain"
echo "Saved $file"
