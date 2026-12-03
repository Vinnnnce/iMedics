#!/usr/bin/env bash
set -euo pipefail
# Vercel build entrypoint.
#
# Compiling the application must never depend on database access or on a
# release-approval flag: a code push that cannot build leaves the deployment
# pipeline broken. Database migrations are a separate, approved operational
# step (see scripts/release-safe-build.sh and docs/DEPLOYMENT.md), never part
# of a Vercel build.
#
# Next.js type-checks the whole application during `next build`; the codebase
# is large enough that the default Node heap is exhausted, so raise it here
# rather than disabling type checking.

export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}"

echo "Medic1905: generating Prisma client"
npx prisma generate --schema prisma/schema.prisma

echo "Medic1905: building Next.js application"
npx next build
