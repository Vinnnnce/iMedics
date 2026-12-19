#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${RESTORE_DATABASE_URL:?Provide an isolated *_restore_test database URL}"
: "${BACKUP_FILE:?Provide the custom pg_dump archive to restore}"

if [[ "$RESTORE_DATABASE_URL" == *"production"* || "$RESTORE_DATABASE_URL" == *"neondb"* ]]; then
  echo "Refusing to restore into a database name that appears production or shared." >&2
  exit 78
fi

psql --dbname="$RESTORE_DATABASE_URL" --set=ON_ERROR_STOP=1 --command='SELECT 1;' >/dev/null
pg_restore --dbname="$RESTORE_DATABASE_URL" --no-owner --no-acl --clean --if-exists "$BACKUP_FILE"
psql --dbname="$RESTORE_DATABASE_URL" --set=ON_ERROR_STOP=1 --command='SELECT count(*) FROM patients;' >/dev/null

echo "Restore listing and isolated database checks completed: $BACKUP_FILE"
