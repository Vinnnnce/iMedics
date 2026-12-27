# Fees, payments and notifications

## Fees

| Who | Where | Rule |
|---|---|---|
| Doctor | `/doctor/fees`, `PUT /api/doctors/me/fees` | Standard fee (0 = free) plus an optional lower follow-up fee valid for N days (1 to 90). Patients cannot book a doctor who has not set a standard fee. |
| Facility (lab, diagnostic centre, hospital) | `/lab/services`, `/api/facility/services` | Priced services with type, description, availability text and turnaround; plus address, city, state and opening hours. Must be verified. Removing a booked service hides it instead. |

**Follow-up rate.** A booking is charged the follow-up fee when the patient has a *completed standard* consultation with that doctor within the doctor's window before the new appointment. Follow-ups do not start a new window. Without a follow-up fee, the standard fee applies. The booking panel shows the price (and why a reduced rate applies, or that one is available) before the patient commits.

**The server owns the price.** `GET /api/doctors/[id]/pricing` is only a preview. `POST /api/appointments` recomputes it and freezes it on the appointment (`fee_kind`, `fee_amount`, `fee_currency`); later fee changes never alter existing bookings. Facility bookings freeze the service name, price and currency the same way.

## Payments

- Provider: **Paystack** (`NGN, GHS, KES, ZAR, USD`) through the `PaymentProvider` interface in `lib/payments/provider.ts`. Methods offered per currency are in `lib/payments/config.ts` (card; bank transfer and USSD for NGN; mobile money for GHS and KES). Add Flutterwave or another gateway by implementing the interface.
- **Flow.** Patient picks a time and a method → booking is created with a pending payment (slot held 30 minutes) → patient is sent to the gateway → return to `/payments/callback` (verified server-side) and/or the webhook confirms → the doctor or facility is notified of the (now paid) booking.
- **States:** `PENDING`, `SUCCESSFUL`, `FAILED`, `REFUND_PENDING`, `REFUNDED`, `CANCELLED`. Transitions are claimed with conditional updates, so webhooks and verification can arrive in any order, twice, or together without double effects. Gateway amount and currency must match the stored payment or it is rejected and logged.
- **Retries** use a fresh gateway reference each time; every earlier reference still resolves to the same payment, so money is never "lost" if an old checkout is completed.
- **Expiry.** Unpaid and failed bookings are cancelled when the hold passes (lazily on booking/availability, and by the cron job). A payment that arrives after release is refunded automatically.
- **Refund policy** (`isRefundEligible`): the provider cancelling always refunds; a patient gets a full refund if the provider has not confirmed yet, or if they cancel at least 24 hours before. Refunds are requested from the gateway and completed by webhook; failed requests are retried by the cron job.
- **Receipts and records.** `/payments` lists everything paid or received; `/payments/[id]` is the printable receipt (`RCT-YYYYMM-XXXXXXXX`). `payment_events` is an append-only trail.
- **Development.** With no `PAYSTACK_SECRET_KEY` a test checkout page stands in for the gateway. It is refused in production.

## Notifications

| Event | Recipient | Channels |
|---|---|---|
| Booking requested (paid or free), confirmed, cancelled, rescheduled; reminders 24h and 1h before | the other party / both | in-app, email, push |
| New message (bursts coalesced into one) | the other participant | in-app, email, push |
| Payment successful, failed, refund started, refunded | payer | in-app, email, push |
| Service booking requested / updated | facility / patient | in-app, email, push |
| New approved summary available | patient | in-app, email, push |

- **Privacy and email details.** In-app and push event text remains generic and contains no appointment amounts or patient names. When `EMAIL_INCLUDE_NOTIFICATION_DETAILS=true`, notification emails may additionally include the recipient's name and authorised operational details: appointment or booking times, doctor or facility name, mode, current status, fees, payment references, subscription information, and credential type and expiry where available. Dates use West Africa Time (WAT). Clinical notes, appointment reasons, test names and results are not selected for these email details. Patient names are not included in another recipient's booking email. Generic messages still require the recipient to sign in for more information.
- **Preferences.** Profile page → Notifications: per category (appointments, messages, payments, results, prescriptions) switch pop-ups, email and push. Push is enabled per browser.
- **Delivery.** In-app notifications are always stored; email (Resend HTTP API) and push (Web Push/VAPID) run after the response is returned and never fail the request. Pop-ups appear while the app is open (30-second polling).
- **Reschedule.** `POST /api/appointments/[id]/reschedule`: doctors move an appointment and the patient is notified; a patient moving a confirmed appointment sends it back to the doctor for re-confirmation.

### Email deployment and troubleshooting

- Configure `RESEND_API_KEY` and `EMAIL_FROM` in the deployment environment, then redeploy. `EMAIL_FROM` supplies the exact domain verified in Resend, e.g. `Medic1905 <support@medic1905.com>`. The application uses that domain with purpose-specific senders: `notification@` for general updates, `support@` for support, `security@` for account security, `billing@` for payments and `facilities@` for facility administration. New queued notifications preserve their sender category; older queued notifications use their existing notification type. Sending does not create inboxes: provision or forward these addresses if replies should reach your team. Set `NEXT_PUBLIC_APP_URL` to the actual public HTTPS application URL; use `https://medic1905.com` only once the application is deployed there. Localhost links are not usable by remote recipients.
- Set `EMAIL_INCLUDE_NOTIFICATION_DETAILS=true` in the relevant environment to enable detailed notification emails; it defaults to off. This sends personal and health-related operational metadata to Resend and recipient inboxes. Before enabling it for real users, review the applicable privacy notices, consent or other lawful basis, processor terms and security requirements. Existing email-channel preferences still apply; they do not capture separate consent for detailed content. The outbox stores identifiers rather than these extra details. At delivery, the application checks that the active recipient's address is still their verified primary Clerk email and that they are a party to the booking or payment. Unverified or mismatched addresses receive only generic content; Clerk lookup failures prevent that email attempt and are retried by the outbox. Data can change before delivery, so details reflect the current record and status is labelled as current. Direct invitation, support and Clerk emails have their own content and configuration.
- The admin-only `GET /api/admin/notification-health` reports whether the key and sender are present and counts pending and exhausted outbox jobs. Presence does not prove that the key, sender domain, or delivery works; pending counts include push as well as email.
- Check server logs for `Notification email delivery blocked`, `Notification email delivery failed`, or `Email delivery failed`. They report a safe reason and, for provider rejections, an HTTP status without logging recipient addresses, credentials, or provider response bodies. Check Resend's dashboard for delivery and bounce details when a request reaches Resend.
- `CRON_SECRET` is a private shared password, not a scheduler. `vercel.json` schedules `GET /api/cron/workspace` daily at 08:00 UTC; Vercel sends the deployment's `CRON_SECRET` as a bearer token, and the route rejects requests without a matching token. Set the secret in the deployment environment and never share it publicly. This job retries queued notifications and also processes workspace follow-ups and critical-result checks; daily execution is not a clinical notification SLA. Other hosts must schedule the route with `Authorization: Bearer <CRON_SECRET>`. Jobs that exhausted their five attempts require operator investigation and recovery, rather than automatically restarting when configuration changes.
- Appointment reminders use the separate `GET /api/cron/appointment-reminders` endpoint, which is not scheduled in `vercel.json`. Schedule it separately (the route suggests approximately every 15 minutes) with the same bearer authentication. Verify that your hosting plan supports the required frequency.
- Sign-up verification, password reset and other authentication messages are managed by Clerk, not the application's Resend integration. Configure and test Clerk's email delivery separately. Resend sending configuration does not create an inbound mailbox.
- `lib/notifications/templates.ts` is a template catalog, not evidence that every listed workflow sends email. Existing notification event producers use `events.ts` and the shared renderer; staff invitations and support acknowledgements have separate sending paths. Marketing, digest and other catalog-only templates do not send unless a corresponding workflow is implemented.

## Tests

Unit tests run with `npm test`. `src/lib/payments/flow.int.test.ts` exercises fees, payments, refunds, expiry, reminders and notification preferences against a real database; set `TEST_DATABASE_URL` to a disposable, migrated database to run it.
