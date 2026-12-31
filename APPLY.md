# Medic1905 Telemedicine release (Phases 0 to 6)

All new (96) and changed (50) files since your original upload. No files were deleted. This replaces every earlier export.

## Apply
1. Commit or branch first. If you edited any of these files since your upload (including during testing), merge by hand.
2. Unzip over the project root, then `npm install`.
3. On **staging**: `npx prisma migrate status`, then `npx prisma migrate deploy`. There are 5 new migrations; ones you already applied are skipped.
4. `npx prisma generate && npm run build`
5. Check settings against `.env.example`.

## Test
Follow `docs/TELEMEDICINE_LAUNCH.md`. Storage setup is in `docs/AWS_STORAGE.md`.

## Correction
An earlier note said a facility STAFF restriction was not enforced. That was wrong: a disabled feature deliberately
stays readable and blocks changes. The test was out of date and has been fixed.
