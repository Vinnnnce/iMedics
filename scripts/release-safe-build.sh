#!/usr/bin/env bash
set -euo pipefail
# Approved-release entrypoint for operators who want the database migration and
# the code build in one step.
#
# A source-code push must not silently apply a healthcare migration without an
# authorized operator's restore-tested backup and release approval. The gate
# therefore holds the MIGRATION, not the code build: the application is always
# compiled, so a push can never leave the deployment pipeline broken.
#
# Set MEDIC1905_ORG_RELEASE_APPROVED=1, MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED=1
# and MEDIC1905_ORG_BACKUP_REFERENCE=<backup id> to apply migrations in the same
# run. Set MEDIC1905_REQUIRE_MIGRATION=1 when a missing approval must fail the
# release instead of only being reported.

export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}"

approved=0
if [[ "${MEDIC1905_ORG_RELEASE_APPROVED:-}" == "1" ]] &&
   [[ "${MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED:-}" == "1" ]] &&
   [[ -n "${MEDIC1905_ORG_BACKUP_REFERENCE:-}" ]]; then
  approved=1
fi

echo "Medic1905: generating Prisma client"
npx prisma generate --schema prisma/schema.prisma

echo "Medic1905: building application"
npx next build

if [[ "$approved" == "1" ]]; then
  echo "Medic1905: applying approved database migrations (backup ${MEDIC1905_ORG_BACKUP_REFERENCE})"
  npm run prisma:migrate:deploy
else
  printf '%s\n' \
    'Medic1905: code build complete. Database migration was NOT applied.' \
    'Set MEDIC1905_ORG_RELEASE_APPROVED=1, MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED=1,' \
    'and MEDIC1905_ORG_BACKUP_REFERENCE=<id> to apply migrations in a release run.' >&2
  if [[ "${MEDIC1905_REQUIRE_MIGRATION:-}" == "1" ]]; then
    exit 78
  fi
fi
