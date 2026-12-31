# Telemedicine: full test and launch checklist

Use made-up people and anonymised or sample files only.

## Before testing
- [ ] Staging database (not production); `npx prisma migrate deploy`, then `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` shows nothing.
- [ ] Twilio upgraded (recording is not available on trial). `.env.example` lists every setting.
- [ ] `GEMINI_API_KEY`, `AI_PROVIDER=gemini`; Super Admin has enabled AI.
- [ ] GitHub secrets `APP_URL`, `CRON_SECRET`.
- [ ] Accounts: one super admin, one verified doctor, two patients.

## Test run (phone on mobile data for the patient, desktop for the doctor)
| # | Step | Expected | Pass |
|---|---|---|---|
| 1 | Open sign-up | Only patient and doctor can register; others say COMING SOON | |
| 2 | Visit `/hospitals` and `/pharmacies` | COMING SOON | |
| 3 | Book a video appointment and pay | Emergency warning shown; doctor can confirm | |
| 4 | Wait for reminders | Email/push; SMS or WhatsApp if opted in; no medical details | |
| 5 | Join from 10 minutes before | Both connect with audio; video turns on and off | |
| 6 | Switch the phone to airplane mode briefly | "Reconnecting", then connected | |
| 7 | As the second patient, open the first patient's call link | Cannot join | |
| 8 | Doctor invites a guest; patient approves | Guest gets one link and a code; link works once | |
| 9 | Patient allows recording and AI; doctor starts recording | Banner and spoken notice on every device | |
| 10 | Patient withdraws | Recording stops; audio deleted | |
| 11 | Record again, leave, create transcript, draft and sign note | Audio gone from Twilio and S3 after signing | |
| 12 | Doctor orders a test; patient downloads the request form | No clinical indication on the patient copy | |
| 13 | Patient uploads a report with AI allowed; doctor reads and verifies | Values match the original; request shows completed | |
| 14 | Upload a DICOM scan and view it | Images display; other patient cannot open it | |
| 15 | Doctor writes a prescription and a referral | Patient sees both | |
| 16 | Book and pay, doctor never joins | Listed on `/admin/calls` after the window closes | |

## Before real patients
- [ ] Legal review: Nigeria Data Protection Act, transfer of data abroad, telemedicine practice rules.
- [ ] Agreements and data terms with Twilio, Google (paid tier) and AWS.
- [ ] Written refund and no-show policy, matching what administrators actually do.
- [ ] AWS hardening (`docs/AWS_STORAGE.md`) and `MALWARE_SCAN_URL`.
- [ ] Watch CSP reports during testing, then set `CSP_MODE=enforce`.
- [ ] Row-level security on staging and a restore drill (see the existing runbooks in `docs/`).
- [ ] Pilot with a few verified doctors.

## Known limitations
- Viewer cannot show compressed or colour DICOM.
- Only lab reports are read by AI.
- Transcription runs inside the request; long calls may time out. No live captions.
- Chat opens beside the call in a new tab.
- Automated browser tests are not included.
