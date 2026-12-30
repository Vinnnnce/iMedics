# Medic1905 Telemedicine update (Phases 0 to 3)

Only new and changed files, in their original paths. No files were deleted.

## Apply
1. Commit or branch your project first. This overwrites 33 files; if you changed any since your upload, merge them by hand.
2. Unzip over the project root.
3. `npm install`
4. `npx prisma migrate deploy` (try on staging first; 3 new migrations)
5. `npx prisma generate && npm run build`

## Settings (all described in `.env.example`)
- Calls: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `NEXT_PUBLIC_APP_URL`
- Reminders and guests: `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_SMS_FROM`, WhatsApp values
- Transcription: `GEMINI_API_KEY`, `GEMINI_MODEL`; a Super Admin must enable AI
- Storage: see `docs/AWS_STORAGE.md`
- GitHub secrets for scheduled jobs: `APP_URL`, `CRON_SECRET`
- Facility features are now COMING SOON unless `NEXT_PUBLIC_FEATURE_FACILITY_SERVICES=true`

## First real test (use dummy data only)
1. Book and confirm a video appointment; join from two phones on mobile data.
2. As patient, allow recording and AI notes. As doctor, start and stop recording. Check the banner.
3. Leave the call, then "Create transcript". This is the untested `.mka` audio step.
4. Sign the note and confirm the audio is gone from Twilio and S3.

## Known issues
- `organization.int.test.ts` has one failure that also occurs on the original code (a facility STAFF restriction is not enforced).
- Transcription runs inside the request; long calls may time out.
- Outside lab results are not linked back to their order.
