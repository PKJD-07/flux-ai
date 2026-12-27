#!/usr/bin/env bash
# Puts a backup into an EMPTY database, then prints how many rows each table has.
# Needs pg_restore, psql and gpg.
#   RESTORE_DATABASE_URL  an empty database
#   BACKUP_PASSPHRASE     the one the backup was made with
# Usage: bash scripts/restore.sh backups/flux-YYYY-MM-DD-HHMM.dump.gpg
set -euo pipefail

file="${1:?Usage: bash scripts/restore.sh BACKUP_FILE}"
: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL}"
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"

url="${RESTORE_DATABASE_URL/-pooler./.}"

# Never write over a database that is in use
tables=$(psql "$url" -v ON_ERROR_STOP=1 -tAc \
  "select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')" | tr -d '\r')
if [ "$tables" != "0" ]; then
  echo "Refusing: that database already has $tables tables. Restore only into an empty one." >&2
  exit 1
fi

plain=$(mktemp)
trap 'rm -f "$plain"' EXIT
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 \
  --output "$plain" --decrypt "$file"
# All or nothing: a failure leaves the database empty
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$url" "$plain"

echo "Rows in each table:"
psql "$url" -v ON_ERROR_STOP=1 -tAc \
  "select table_name || ': ' || (xpath('/row/n/text()',
     query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text
   from information_schema.tables where table_schema = 'public' order by table_name"
